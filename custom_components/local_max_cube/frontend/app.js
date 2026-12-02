import {createUiLocalizer,translateError,localizedError} from './localize-ui.js?v=c411667d0fb3';
import { SerialTransport, Samba, validateImage, FLASH, APP } from './samba.js?v=c411667d0fb3';
import { loadRelease } from './release.js?v=c411667d0fb3';
import { validateMqtt, configureMqtt, readMqtt } from './mqtt.js?v=c411667d0fb3';

export function mountRecovery(root,{localizer=null,allowed=()=>true,changed=()=>{},firmwareBase='./firmware/',releaseLoader=null,releaseOnly=false,networkSetup=null,networkHost='',networkPort=2323,expectedMac='',beforeMqtt=async()=>{},onMqttResult=()=>{},onImageChange=()=>{},onFlashStart=()=>{},onFlashResult=()=>{}}={}) {
const ui=createUiLocalizer(root,localizer),t=ui.t;
const $ = id => root.querySelector('#'+id);
let disposed=false;
const guarded=port=>{const io=new SerialTransport(port,10000),send=io.send.bind(io);io.send=command=>{if(disposed||!allowed())throw localizedError("Session ended");return send(command);};return io;};
let transport, client, chip, busy = false, stop = false;
let releaseFiles = null, loadingRelease = false;
let mqttBusy = false;
const supported = isSecureContext && !!navigator.serial?.requestPort;
let networkMac=expectedMac||'';
const ethernet=()=>!!networkSetup&&$('mqtt-transport')?.value==='ethernet';
if(networkSetup){
  $('mqtt-form').insertAdjacentHTML('afterbegin',"<label for=\"mqtt-transport\" data-i18n=\"Connection\">Connection</label><select id=\"mqtt-transport\"><option value=\"serial\" data-i18n=\"USB serial\">USB serial</option><option value=\"ethernet\" data-i18n=\"Ethernet\">Ethernet</option></select><div id=\"mqtt-network\" hidden><label for=\"mqtt-host\" data-i18n=\"Cube IPv4 address\">Cube IPv4 address</label><input id=\"mqtt-host\" type=\"text\" inputmode=\"decimal\" placeholder=\"192.168.1.20\" autocomplete=\"off\" spellcheck=\"false\"><label for=\"mqtt-tcp-port\" data-i18n=\"Cube TCP console port\">Cube TCP console port</label><input id=\"mqtt-tcp-port\" type=\"number\" min=\"1\" max=\"65535\" value=\"2323\"><p id=\"mqtt-identity\" class=\"hint\" role=\"status\"></p></div><p id=\"mqtt-connection-help\" class=\"hint\"></p>");
  $('mqtt-host').value=networkHost;$('mqtt-tcp-port').value=networkPort;
  ui.text($('mqtt-form').querySelector('h3'),()=>t("Read or save broker settings"));
  ui.text(root.querySelector('#ha-mqtt > p'),()=>t('Start the Cube firmware with J1 open and connect Ethernet. Choose USB serial from this PC, or Ethernet through Home Assistant. Ethernet setup needs no USB connection.'));
  const hints=$('mqtt-form').querySelectorAll('p.hint');
  for(const hint of hints)if(!['mqtt-identity','mqtt-connection-help'].includes(hint.id))ui.text(hint,()=>hint.hasAttribute('data-mqtt-storage-hint')?t("Saving replaces the Cube’s MQTT settings. Credentials are sent only to the Cube and are excluded from logs. Readback confirms storage, not a live broker connection."):t("Load fills broker/port and reports only whether credentials are set; it cannot return the username or password. Enter credentials before saving. Your password stays in the form until you change it or leave."));
  for(const id of ['mqtt-host','mqtt-tcp-port'])$(id).addEventListener('input',()=>{networkMac=expectedMac||'';$('mqtt-result').hidden=true;update();});
  $('mqtt-transport').addEventListener('change',()=>{$('mqtt-result').hidden=true;update();});
}
if(releaseOnly){
  $('variant').innerHTML="<option value=\"CUBE_BL.bin\" data-i18n=\"Normal\">Normal</option><option value=\"cube_nocredit.bin\" data-i18n=\"No credit\">No credit</option>";
  ui.text(root.querySelector('label[for=variant]'),()=>t('Firmware mode'));
  ui.text($('release-status'),()=>t("Source: official GitHub releases. Both modes install the bootloader and Cube firmware."));
}
const logEntries=[{render:()=>t('Ready. Firmware files stay on this device.')}];
function log(message) {
  const render=typeof message==='function'?message:()=>typeof message==='string'?t(message):translateError(message,t);
  logEntries.push({at:new Date(),render});
  ui.text($('log'),()=>logEntries.map(entry=>(entry.at?entry.at.toLocaleTimeString(localizer?.language||'en')+'  ':'')+entry.render()).join('\n')+'\n');
  $('log').scrollTop = $('log').scrollHeight;
}
function status(message, error = false) {
  ui.text($('status'),()=>typeof message==='function'?message():typeof message==='string'?t(message):translateError(message,t));
  $('status').classList.toggle('error', error);
  log(message);
}
function update() {
  root.classList.toggle('busy', busy); changed(busy);
  $('connect').disabled = !supported || busy || !!client || !$('prepared').checked;
  $('disconnect').disabled = busy || !client;
  const fromRelease = releaseOnly || $('source').value === 'release';
  $('flash').disabled = busy || !chip || !$('consent').checked || !$('prepared').checked || !(fromRelease ? releaseFiles : $('bootloader').files.length);
  for (const id of ['prepared', 'consent', 'bootloader', 'application', 'source', 'variant', 'load-release']) $(id).disabled = busy;
  $('stop').disabled = !busy || !chip || stop || loadingRelease || mqttBusy;
  $('mqtt-save').disabled = !(ethernet()||supported) || busy || !!client || (ethernet()&&!networkMac);
  $('mqtt-load').disabled = !(ethernet()||supported) || busy || !!client;
  if(networkSetup){
    for(const id of ['mqtt-transport','mqtt-host','mqtt-tcp-port'])$(id).disabled=busy||!!client;
    $('mqtt-network').hidden=!ethernet();$('mqtt-host').required=ethernet();
    ui.text($('mqtt-identity'),()=>networkMac?t('Reviewed Cube MAC: {mac}',{mac:networkMac}):t("Load settings first to identify this Cube before saving."));
    ui.text($('mqtt-connection-help'),()=>ethernet()?t("Home Assistant connects to the Cube LAN IP and console port, normally 2323. The Cube MAC is checked before credentials are sent. A submitted save can finish even if you leave this page."):t("Connect the Cube USB data cable to this PC and close serial terminals. Chrome or Edge with Web Serial is required."));
  }
  for (const id of ['mqtt-broker', 'mqtt-port', 'mqtt-user', 'mqtt-password']) $(id).disabled = busy;
  $('release-options').hidden = !fromRelease;
  $('local-options').hidden = fromRelease;
  if(releaseOnly){$('source').hidden=true;root.querySelector('label[for=source]').hidden=true;$('load-release').hidden=true;}
}
async function mqttSession(action, settings) {
  if (busy || client || disposed || !allowed() || !(ethernet()||supported)) return;
  const useEthernet=ethernet();
  if(useEthernet&&action==='save'&&!networkMac)return;
  busy = true; mqttBusy = true; update();
  let serial;
  let saving = false;
  $('mqtt-result').hidden = true;
  ui.text($('mqtt-status'),()=>useEthernet?t("Connecting to the Cube through Home Assistant…"):t("Choose the running Cube firmware’s USB serial port…"));
  try {
    let result;
    if(useEthernet){
      saving=action==='save';
      const request={action,host:$('mqtt-host').value.trim(),port:Number($('mqtt-tcp-port').value)};
      if(networkMac)request.expected_mac=networkMac;
      if(action==='save')request.settings=settings;
      result=await networkSetup(request);
      if(disposed||!allowed())return;
      if(!/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(result.mac)||(networkMac&&result.mac!==networkMac))throw localizedError("Cube identity mismatch");
      networkMac=result.mac;
    }else{
    const port = await navigator.serial.requestPort();
    if(disposed||!allowed())return;
    serial = guarded(port);
    await serial.open();
    await beforeMqtt(serial);
    if(disposed||!allowed())return;
    saving = true;
    ui.text($('mqtt-status'),()=>action === 'save' ? t("Checking firmware support and saving MQTT settings…") : t("Reading MQTT settings with qmshow…"));
    result = action === 'save' ? await configureMqtt(serial, settings) : await readMqtt(serial);
    }
    ui.text($('mqtt-result'),()=>result.summary);
    $('mqtt-result').hidden = false;
    if (action === 'load') {
      $('mqtt-broker').value = result.broker;
      $('mqtt-port').value = result.port;
    }
    ui.text($('mqtt-status'),()=>action === 'save' ?
      t("Saved and verified on the Cube: {broker}:{port}. Check Home Assistant’s MQTT integration for connection and discovery.",{broker:result.broker,port:result.port}) :
      t("Loaded broker and port from qmshow. Username and password fields are unchanged; the Cube reports only whether credentials are set. This shows staged settings, not a broker connection check."));
    log(action === 'save' ? 'MQTT settings saved and verified on the Cube. Credentials omitted.' : 'MQTT settings read with qmshow. Credentials omitted.');
    log(result.summary);
    onMqttResult({action,result,transport:useEthernet?'Ethernet':'USB'});
  } catch (error) {
    // Never render arbitrary serial replies or errors that could echo credentials.
    ui.text($('mqtt-status'),()=>useEthernet?t("Ethernet setup could not be confirmed. Check the Cube IP, console port and reviewed MAC. A save may have completed; Load settings to inspect it."):!saving && error.name === 'NotFoundError' ? t("Port selection cancelled. Settings were not sent.") :
      action === 'save' ? t("MQTT setup could not be confirmed. Check the running firmware’s serial port and MQTT support, then reconnect and retry. A save may have completed; use Load settings to inspect it.") :
        t("Could not load settings. Check the running firmware’s serial port and MQTT support, then reconnect and retry."));
    log(action === 'save' ? 'MQTT setup was not confirmed. Check the setup section; credentials omitted.' : 'MQTT settings could not be loaded. Credentials omitted.');
  } finally { await serial?.close(); settings = null; busy = false; mqttBusy = false; update(); }
}
$('mqtt-form').addEventListener('submit', async event => {
  event.preventDefault();
  let settings;
  try {
    settings = validateMqtt({ broker: $('mqtt-broker').value, port: $('mqtt-port').value, username: $('mqtt-user').value, password: $('mqtt-password').value });
  } catch (error) { ui.text($('mqtt-status'),()=>translateError(error,t)); return; }
  await mqttSession('save', settings);
});
$('mqtt-load').addEventListener('click', () => mqttSession('load'));
async function close() {
  chip = null; client = null;
  const old = transport; transport = null;
  await old?.close();
  ui.text($('device'),()=>t("No Cube connected"));
}
ui.text($('compatibility'),()=>supported ?
  t("Web Serial is available. Connect a Cube in J1 recovery mode to get started.") :
  !isSecureContext ? t("Serve this page over HTTPS or http://localhost. Browser serial access requires a secure context.") :
  t("This browser has no Web Serial support. Open in desktop Chrome / Edge or on ChromeOS. Android and iOS are not supported."));
for (const id of ['prepared', 'consent']) $(id).addEventListener('change', update);
for (const id of ['source', 'variant', 'bootloader', 'application']) $(id).addEventListener('change', () => {
  onImageChange();
  $('consent').checked = false;
  if (id === 'variant') {
    releaseFiles = null;
    ui.text($('release-status'),()=>t("Selection changed. Load the release firmware again."));
  }
  update();
  if(releaseOnly&&id==='variant')void fetchRelease();
});
async function fetchRelease(){
  if(busy||disposed||!allowed())return;
  onImageChange();
  busy = true; loadingRelease = true; releaseFiles = null; $('consent').checked = false; update();
  ui.text($('release-status'),()=>t("Downloading release firmware and checking SHA-256…"));
  try {
    const release = releaseLoader ? await releaseLoader($('variant').value) : await loadRelease($('variant').value,url=>fetch(new URL(url,import.meta.url)),bytes=>crypto.subtle.digest('SHA-256',bytes),{firmwareBase});
    if(disposed||!allowed())return;
    for (const file of release.files) {
      validateImage(new Uint8Array(await file.arrayBuffer()), file.name === 'bootloader_CUBE.bin' ? APP - FLASH : 524288 - (APP - FLASH), file.name);
    }
    releaseFiles = release.files;
    const link = document.createElement('a'); link.href = release.url; link.target = '_blank'; link.rel = 'noopener'; ui.text(link,()=>release.tag);
    const details=document.createElement('span');$('release-status').replaceChildren(link,' ',details);
    ui.text(details,()=>t('Ready: {files} · SHA-256 verified',{files:release.files.map(file=>file.name).join(' + ')}));
    log(()=>t("Loaded GitHub release {tag}: {files}. Release checksums verified.",{tag:release.tag,files:release.files.map(file => file.name).join(', ')}));
  } catch (error) {
    ui.text($('release-status'),()=>translateError(error,t)); log(error);
  } finally { busy = false; loadingRelease = false; update(); }
}
$('load-release').addEventListener('click',fetchRelease);
$('connect').addEventListener('click', async () => {
  busy = true; stop = false; update();
  try {
    // Must remain in the user click handler for the browser port chooser.
    const port = await navigator.serial.requestPort();
    if(disposed||!allowed())return;
    transport = guarded(port);
    await transport.open();
    client = new Samba(transport);
    chip = await client.connect();
    const connectedChip=chip,connectedClient=client;
    ui.text($('device'),()=>t("{name} · {size} KB flash · {clock} MHz",{name:connectedChip.name,size:connectedChip.size / 1024,clock:(connectedClient.mck / 1000000).toFixed(2)}));
    status(()=>t("Connected. Chip ID 0x{chipId}. Choose your images.",{chipId:connectedChip.cidr.toString(16)}));
  } catch (error) {
    await close();
    status(error.name === 'NotFoundError' ? 'Connection cancelled. No port selected.' : error, true);
  } finally { if(disposed)await close();busy = false; update(); }
});
$('disconnect').addEventListener('click', async () => {
  busy = true; update();
  try { await close(); status('Disconnected.'); }
  finally { if(disposed)await close();busy = false; update(); }
});
$('stop').addEventListener('click', () => {
  stop = true; update();
  status('Stopping after the current page finishes verification…');
});
$('flash').addEventListener('click', async () => {
  busy = true; stop = false; $('progress').value = 0; update();
  let wakeLock;
  let writing = false;
  try {
    const fromRelease = releaseOnly || $('source').value === 'release';
    const bootFile = fromRelease ? releaseFiles?.[0] : $('bootloader').files[0];
    const appFile = fromRelease ? releaseFiles?.[1] : $('application').files[0];
    if (!bootFile) throw localizedError("Load release firmware or choose local files first.");
    if (bootFile.name !== 'bootloader_CUBE.bin') throw localizedError("Choose bootloader_CUBE.bin for the bootloader.");
    if (appFile && !/^(?:CUBE(?:x4)?_BL|cube_nocredit)\.bin$/i.test(appFile.name)) throw localizedError("Choose a supported Cube application.");
    const images = [{ file: bootFile, address: FLASH, limit: APP - FLASH }];
    if (appFile) images.push({ file: appFile, address: APP, limit: chip.size - (APP - FLASH) });
    // Load and validate every image before modifying flash.
    for (const image of images) {
      image.data = new Uint8Array(await image.file.arrayBuffer());
      validateImage(image.data, image.limit, image.file.name);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', image.data));
      log(()=>t("{name}: {bytes} bytes → 0x{address}\\nSHA-256 {sha256}",{name:image.file.name,bytes:image.data.length,address:image.address.toString(16),sha256:Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')}));
    }
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    if (stop||disposed||!allowed()) throw localizedError("Stopped before programming.");
    writing = true;
    onFlashStart();
    await client.disableBootFromFlash();
    const total = images.reduce((sum, image) => sum + image.data.length, 0);
    let completed = 0;
    for (const image of images) {
      status(()=>t("Programming and verifying {name}. Keep USB connected.",{name:image.file.name}));
      await client.program(image.data, image.address, done => {
        $('progress').value = (completed + done) / total * 100;
        ui.text($('status'),()=>t("{name}: {percent}% programmed and verified",{name:image.file.name,percent:Math.round(done / image.data.length * 100)}));
      }, () => stop||disposed||!allowed());
      completed += image.data.length;
      log(()=>t("{name}: read-back verification passed.",{name:image.file.name}));
    }
    if (stop) throw localizedError("Stopped. Boot-from-flash remains disabled. Reflash before restarting.");
    await client.bootFromFlash();
    await close();
    $('consent').checked = false;
    status(appFile ? 'Success. Both images verified and boot-from-flash enabled. Unplug USB, then reconnect to start your firmware.' :
      'Success. Bootloader verified and boot-from-flash enabled. Unplug USB; hold the underside button while reconnecting, then copy CUBE_BL.bin to the USB drive.');
    onFlashResult({application:appFile?.name||null});
  } catch (error) {
    status(()=>writing?t('{error} Reconnect in ROM recovery to retry.',{error:translateError(error,t)}):translateError(error,t),true);
    if (writing) await close();
  } finally { await wakeLock?.release().catch(() => {}); busy = false; if(disposed)await close(); update(); }
});
const onDisconnect = event => {
  if (event.target !== transport?.port) return;
  stop = true;
  if (!busy) { void close().then(update); status('Cube unplugged. Reconnect to continue.', true); }
};
navigator.serial?.addEventListener('disconnect',onDisconnect);
const onUnload=event=>{if(busy){event.preventDefault();event.returnValue='';}};
window.addEventListener('beforeunload',onUnload);
$('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([$('log').textContent], { type: 'text/plain' }));
  const link = document.createElement('a'); link.href = url; link.download = 'cube-flash-log.txt'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
ui.refresh();update();
if(releaseOnly)void fetchRelease();
return {get busy(){return busy;},get connected(){return !!transport;},setLocalizer(value){localizer=value;ui.setLocalizer(value);},dispose(){ui.dispose();disposed=true;stop=true;navigator.serial?.removeEventListener('disconnect',onDisconnect);window.removeEventListener('beforeunload',onUnload);$('mqtt-password').value='';$('mqtt-user').value='';if(!busy)void close();}};
}
