import { SerialTransport, Samba, validateImage, FLASH, APP } from './samba.js?v=7a156bd53339';
import { loadRelease } from './release.js?v=7a156bd53339';
import { validateMqtt, configureMqtt, readMqtt } from './mqtt.js?v=7a156bd53339';

export function mountRecovery(root,{allowed=()=>true,changed=()=>{},firmwareBase='./firmware/',releaseLoader=null,releaseOnly=false,networkSetup=null,networkHost='',networkPort=2323,expectedMac='',beforeMqtt=async()=>{},onMqttResult=()=>{},onImageChange=()=>{},onFlashStart=()=>{},onFlashResult=()=>{}}={}) {
const $ = id => root.querySelector('#'+id);
let disposed=false;
const guarded=port=>{const io=new SerialTransport(port,10000),send=io.send.bind(io);io.send=command=>{if(disposed||!allowed())throw Error('Session ended');return send(command);};return io;};
let transport, client, chip, busy = false, stop = false;
let releaseFiles = null, loadingRelease = false;
let mqttBusy = false;
const supported = isSecureContext && !!navigator.serial?.requestPort;
let networkMac=expectedMac||'';
const ethernet=()=>!!networkSetup&&$('mqtt-transport')?.value==='ethernet';
if(networkSetup){
  $('mqtt-form').insertAdjacentHTML('afterbegin','<label for="mqtt-transport">Connection</label><select id="mqtt-transport"><option value="serial">USB serial</option><option value="ethernet">Ethernet</option></select><div id="mqtt-network" hidden><label for="mqtt-host">Cube IPv4 address</label><input id="mqtt-host" type="text" inputmode="decimal" placeholder="192.168.1.20" autocomplete="off" spellcheck="false"><label for="mqtt-tcp-port">Cube TCP console port</label><input id="mqtt-tcp-port" type="number" min="1" max="65535" value="2323"><p id="mqtt-identity" class="hint" role="status"></p></div><p id="mqtt-connection-help" class="hint"></p>');
  $('mqtt-host').value=networkHost;$('mqtt-tcp-port').value=networkPort;
  $('mqtt-form').querySelector('h3').textContent='Read or save broker settings';
  root.querySelector('#ha-mqtt > p').textContent='Start the Cube firmware with J1 open and connect Ethernet. Choose USB serial from this PC, or Ethernet through Home Assistant. Ethernet setup needs no USB connection.';
  const hints=$('mqtt-form').querySelectorAll('p.hint');
  for(const hint of hints)if(!['mqtt-identity','mqtt-connection-help'].includes(hint.id))hint.textContent=hint.textContent.includes('This replaces')?'Saving replaces the Cube’s MQTT settings. Credentials are sent only to the Cube and are excluded from logs. Readback confirms storage, not a live broker connection.':'Load fills broker/port and reports only whether credentials are set; it cannot return the username or password. Enter credentials before saving. Your password stays in the form until you change it or leave.';
  for(const id of ['mqtt-host','mqtt-tcp-port'])$(id).addEventListener('input',()=>{networkMac=expectedMac||'';$('mqtt-result').hidden=true;update();});
  $('mqtt-transport').addEventListener('change',()=>{$('mqtt-result').hidden=true;update();});
}
if(releaseOnly){
  $('variant').innerHTML='<option value="CUBE_BL.bin">Normal</option><option value="cube_nocredit.bin">No credit</option>';
  root.querySelector('label[for=variant]').textContent='Firmware mode';
  $('release-status').textContent='Source: official GitHub releases. Both modes install the bootloader and Cube firmware.';
}
function log(message) {
  $('log').textContent += `${new Date().toLocaleTimeString()}  ${message}\n`;
  $('log').scrollTop = $('log').scrollHeight;
}
function status(message, error = false) {
  $('status').textContent = message;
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
    $('mqtt-identity').textContent=networkMac?'Reviewed Cube MAC: '+networkMac:'Load settings first to identify this Cube before saving.';
    $('mqtt-connection-help').textContent=ethernet()?'Home Assistant connects to the Cube LAN IP and console port, normally 2323. The Cube MAC is checked before credentials are sent. A submitted save can finish even if you leave this page.':'Connect the Cube USB data cable to this PC and close serial terminals. Chrome or Edge with Web Serial is required.';
  }
  for (const id of ['mqtt-broker', 'mqtt-port', 'mqtt-user', 'mqtt-password']) $(id).disabled = busy;
  $('release-options').hidden = !fromRelease;
  $('local-options').hidden = fromRelease;
  if(releaseOnly){$('source').hidden=true;root.querySelector('label[for=source]').hidden=true;$('load-release').textContent='Download from GitHub';}
}
async function mqttSession(action, settings) {
  if (busy || client || disposed || !allowed() || !(ethernet()||supported)) return;
  const useEthernet=ethernet();
  if(useEthernet&&action==='save'&&!networkMac)return;
  busy = true; mqttBusy = true; update();
  let serial;
  let saving = false;
  $('mqtt-result').hidden = true;
  $('mqtt-status').textContent = useEthernet?'Connecting to the Cube through Home Assistant…':'Choose the running Cube firmware’s USB serial port…';
  try {
    let result;
    if(useEthernet){
      saving=action==='save';
      const request={action,host:$('mqtt-host').value.trim(),port:Number($('mqtt-tcp-port').value)};
      if(networkMac)request.expected_mac=networkMac;
      if(action==='save')request.settings=settings;
      result=await networkSetup(request);
      if(disposed||!allowed())return;
      if(!/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(result.mac)||(networkMac&&result.mac!==networkMac))throw Error('Cube identity mismatch');
      networkMac=result.mac;
    }else{
    const port = await navigator.serial.requestPort();
    if(disposed||!allowed())return;
    serial = guarded(port);
    await serial.open();
    await beforeMqtt(serial);
    if(disposed||!allowed())return;
    saving = true;
    $('mqtt-status').textContent = action === 'save' ? 'Checking firmware support and saving MQTT settings…' : 'Reading MQTT settings with qmshow…';
    result = action === 'save' ? await configureMqtt(serial, settings) : await readMqtt(serial);
    }
    $('mqtt-result').textContent = result.summary;
    $('mqtt-result').hidden = false;
    if (action === 'load') {
      $('mqtt-broker').value = result.broker;
      $('mqtt-port').value = result.port;
    }
    $('mqtt-status').textContent = action === 'save' ?
      `Saved and verified on the Cube: ${result.broker}:${result.port}. Check Home Assistant’s MQTT integration for connection and discovery.` :
      'Loaded broker and port from qmshow. Username and password fields are unchanged; the Cube reports only whether credentials are set. This shows staged settings, not a broker connection check.';
    log(action === 'save' ? 'MQTT settings saved and verified on the Cube. Credentials omitted.' : 'MQTT settings read with qmshow. Credentials omitted.');
    log(result.summary);
    onMqttResult({action,result,transport:useEthernet?'Ethernet':'USB'});
  } catch (error) {
    // Never render arbitrary serial replies or errors that could echo credentials.
    $('mqtt-status').textContent = useEthernet?'Ethernet setup could not be confirmed. Check the Cube IP, console port and reviewed MAC. A save may have completed; Load settings to inspect it.':!saving && error.name === 'NotFoundError' ? 'Port selection cancelled. Settings were not sent.' :
      action === 'save' ? 'MQTT setup could not be confirmed. Check the running firmware’s serial port and MQTT support, then reconnect and retry. A save may have completed; use Load settings to inspect it.' :
        'Could not load settings. Check the running firmware’s serial port and MQTT support, then reconnect and retry.';
    log(action === 'save' ? 'MQTT setup was not confirmed. Check the setup section; credentials omitted.' : 'MQTT settings could not be loaded. Credentials omitted.');
  } finally { await serial?.close(); settings = null; busy = false; mqttBusy = false; update(); }
}
$('mqtt-form').addEventListener('submit', async event => {
  event.preventDefault();
  let settings;
  try {
    settings = validateMqtt({ broker: $('mqtt-broker').value, port: $('mqtt-port').value, username: $('mqtt-user').value, password: $('mqtt-password').value });
  } catch (error) { $('mqtt-status').textContent = error.message; return; }
  await mqttSession('save', settings);
});
$('mqtt-load').addEventListener('click', () => mqttSession('load'));
async function close() {
  chip = null; client = null;
  const old = transport; transport = null;
  await old?.close();
  $('device').textContent = 'No Cube connected';
}
$('compatibility').textContent = supported ?
  'Web Serial is available. Connect a Cube in J1 recovery mode to get started.' :
  !isSecureContext ? 'Serve this page over HTTPS or http://localhost. Browser serial access requires a secure context.' :
  'This browser has no Web Serial support. Open in desktop Chrome / Edge or on ChromeOS. Android and iOS are not supported.';
for (const id of ['prepared', 'consent']) $(id).addEventListener('change', update);
for (const id of ['source', 'variant', 'bootloader', 'application']) $(id).addEventListener('change', () => {
  onImageChange();
  $('consent').checked = false;
  if (id === 'variant') {
    releaseFiles = null;
    $('release-status').textContent = 'Selection changed. Load the release firmware again.';
  }
  update();
});
$('load-release').addEventListener('click', async () => {
  onImageChange();
  busy = true; loadingRelease = true; releaseFiles = null; $('consent').checked = false; update();
  $('release-status').textContent = 'Downloading release firmware and checking SHA-256…';
  try {
    const release = releaseLoader ? await releaseLoader($('variant').value) : await loadRelease($('variant').value,url=>fetch(new URL(url,import.meta.url)),bytes=>crypto.subtle.digest('SHA-256',bytes),{firmwareBase});
    if(disposed||!allowed())return;
    for (const file of release.files) {
      validateImage(new Uint8Array(await file.arrayBuffer()), file.name === 'bootloader_CUBE.bin' ? APP - FLASH : 524288 - (APP - FLASH), file.name);
    }
    releaseFiles = release.files;
    const link = document.createElement('a'); link.href = release.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = release.tag;
    $('release-status').replaceChildren('Ready: ', link, ` · ${release.files.map(file => file.name).join(' + ')} · SHA-256 verified`);
    log(`Loaded GitHub release ${release.tag}: ${release.files.map(file => file.name).join(', ')}. Release checksums verified.`);
  } catch (error) {
    $('release-status').textContent = error.message; log(error.message);
  } finally { busy = false; loadingRelease = false; update(); }
});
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
    $('device').textContent = `${chip.name} · ${chip.size / 1024} KB flash · ${(client.mck / 1000000).toFixed(2)} MHz`;
    status(`Connected. Chip ID 0x${chip.cidr.toString(16)}. Choose your images.`);
  } catch (error) {
    await close();
    status(error.name === 'NotFoundError' ? 'Connection cancelled. No port selected.' : error.message, true);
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
    if (!bootFile) throw new Error('Load release firmware or choose local files first.');
    if (bootFile.name !== 'bootloader_CUBE.bin') throw new Error('Choose bootloader_CUBE.bin for the bootloader.');
    if (appFile && !/^(?:CUBE(?:x4)?_BL|cube_nocredit)\.bin$/i.test(appFile.name)) throw new Error('Choose a supported Cube application.');
    const images = [{ file: bootFile, address: FLASH, limit: APP - FLASH }];
    if (appFile) images.push({ file: appFile, address: APP, limit: chip.size - (APP - FLASH) });
    // Load and validate every image before modifying flash.
    for (const image of images) {
      image.data = new Uint8Array(await image.file.arrayBuffer());
      validateImage(image.data, image.limit, image.file.name);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', image.data));
      log(`${image.file.name}: ${image.data.length} bytes → 0x${image.address.toString(16)}\nSHA-256 ${Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')}`);
    }
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    if (stop||disposed||!allowed()) throw new Error('Stopped before programming.');
    writing = true;
    onFlashStart();
    await client.disableBootFromFlash();
    const total = images.reduce((sum, image) => sum + image.data.length, 0);
    let completed = 0;
    for (const image of images) {
      status(`Programming and verifying ${image.file.name}. Keep USB connected.`);
      await client.program(image.data, image.address, done => {
        $('progress').value = (completed + done) / total * 100;
        $('status').textContent = `${image.file.name}: ${Math.round(done / image.data.length * 100)}% programmed and verified`;
      }, () => stop||disposed||!allowed());
      completed += image.data.length;
      log(`${image.file.name}: read-back verification passed.`);
    }
    if (stop) throw new Error('Stopped. Boot-from-flash remains disabled. Reflash before restarting.');
    await client.bootFromFlash();
    await close();
    $('consent').checked = false;
    status(appFile ? 'Success. Both images verified and boot-from-flash enabled. Unplug USB, then reconnect to start your firmware.' :
      'Success. Bootloader verified and boot-from-flash enabled. Unplug USB; hold the underside button while reconnecting, then copy CUBE_BL.bin to the USB drive.');
    onFlashResult({application:appFile?.name||null});
  } catch (error) {
    status(`${error.message}${writing ? ' Reconnect in ROM recovery to retry.' : ''}`, true);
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
update();
return {get busy(){return busy;},get connected(){return !!transport;},dispose(){disposed=true;stop=true;navigator.serial?.removeEventListener('disconnect',onDisconnect);window.removeEventListener('beforeunload',onUnload);$('mqtt-password').value='';$('mqtt-user').value='';if(!busy)void close();}};
}
