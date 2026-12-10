import {createUiLocalizer} from './localize-ui.js?v=ebb2210ca524';
import {validateMqtt} from './mqtt.js?v=ebb2210ca524';

const MAC=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;

/** Ethernet provisioning only. HA credentials are never requested by the browser. */
export function mountEthernetMqtt(root,{localizer=null,allowed=()=>false,changed=()=>{},networkSetup,networkDefaults,discoverCubes,networkHost='',networkPort=2323,expectedMac='',onMqttResult=()=>{}}={}){
  root.innerHTML=`<h3 data-i18n="Connect your Cube over Ethernet">Connect your Cube over Ethernet</h3>
    <p data-i18n="Find your Cube, identify it, then save the MQTT settings. No USB connection is needed.">Find your Cube, identify it, then save the MQTT settings. No USB connection is needed.</p>
    <div class="card"><label for="mqtt-cube" data-i18n="Cube on your local network">Cube on your local network</label><select id="mqtt-cube"></select>
    <button id="mqtt-discover" data-i18n="Search for Cubes">Search for Cubes</button><p id="mqtt-discovery-status" role="status" class="hint"></p>
    <details id="mqtt-manual-address"><summary data-i18n="Enter address manually">Enter address manually</summary>
    <label for="mqtt-host" data-i18n="Cube IPv4 address">Cube IPv4 address</label><input id="mqtt-host" type="text" inputmode="decimal" autocomplete="off" placeholder="192.168.1.20">
    <label for="mqtt-tcp-port" data-i18n="Cube TCP console port">Cube TCP console port</label><input id="mqtt-tcp-port" type="number" min="1" max="65535" value="2323"></details>
    <div class="actions"><button id="mqtt-load" data-i18n="Load settings">Load settings</button></div><p id="mqtt-identity" class="hint" role="status"></p></div>
    <form id="mqtt-form" class="card"><h3 data-i18n="MQTT broker settings">MQTT broker settings</h3>
    <div class="actions"><button type="button" id="mqtt-use-ha" data-i18n="Use Home Assistant MQTT settings">Use Home Assistant MQTT settings</button><button type="button" id="mqtt-manual-settings" data-i18n="Enter settings manually">Enter settings manually</button></div>
    <p id="mqtt-source" class="hint" role="status"></p>
    <label for="mqtt-broker-choice" id="mqtt-broker-choice-label" hidden data-i18n="Broker LAN address">Broker LAN address</label><select id="mqtt-broker-choice" hidden></select>
    <label for="mqtt-broker" data-i18n="Broker IPv4 address">Broker IPv4 address</label><input id="mqtt-broker" type="text" inputmode="decimal" autocomplete="off" required>
    <label for="mqtt-port" data-i18n="MQTT port">MQTT port</label><input id="mqtt-port" type="number" min="1" max="65535" value="1883" required>
    <label for="mqtt-user" data-i18n="MQTT username">MQTT username</label><input id="mqtt-user" type="text" autocomplete="off">
    <label for="mqtt-password" data-i18n="MQTT password">MQTT password</label><input id="mqtt-password" type="password" autocomplete="off">
    <p id="mqtt-credential-help" class="hint" data-i18n="Manual empty username and password fields clear the saved credentials. Home Assistant credentials stay on the server when selected.">Manual empty username and password fields clear the saved credentials. Home Assistant credentials stay on the server when selected.</p>
    <button id="mqtt-save" type="submit" data-i18n="Save MQTT settings to Cube">Save MQTT settings to Cube</button></form>
    <p id="mqtt-status" role="status" class="hint"></p><pre id="mqtt-result" hidden></pre><pre id="log" hidden></pre>`;
  const ui=createUiLocalizer(root,localizer),t=ui.t,$=id=>root.querySelector('#'+id);
  let disposed=false,busy=false,searching=false,defaultsBusy=false,useHa=false,verified='',pinned=expectedMac,revision=0;
  let devices=[];
  const active=()=>!disposed&&allowed();
  const target=()=>[$('mqtt-host').value.trim(),Number($('mqtt-tcp-port').value)];
  const message=(id,text,values)=>ui.text($(id),()=>t(text,values));
  const invalidate=()=>{revision++;verified='';$('mqtt-result').hidden=true;update();};
  $('mqtt-host').value=networkHost;$('mqtt-tcp-port').value=networkPort;
  function update(){
    const disabled=busy||!active();
    for(const id of ['mqtt-host','mqtt-tcp-port','mqtt-cube','mqtt-load','mqtt-broker','mqtt-port','mqtt-manual-settings'])$(id).disabled=disabled;
    $('mqtt-discover').disabled=disabled||searching;
    $('mqtt-use-ha').disabled=disabled||defaultsBusy||!networkDefaults;
    $('mqtt-save').disabled=disabled||defaultsBusy||!verified;
    $('mqtt-manual-settings').disabled=disabled||defaultsBusy;
    for(const id of ['mqtt-user','mqtt-password']){$(id).disabled=disabled||useHa;$(id).hidden=useHa;root.querySelector('label[for='+id+']').hidden=useHa;}
    $('mqtt-credential-help').hidden=useHa;
    $('mqtt-broker').readOnly=useHa;$('mqtt-port').readOnly=useHa;$('mqtt-broker-choice').disabled=disabled;
    changed();
  }
  function choices(){
    const select=$('mqtt-cube'),selected=select.value;select.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=t('Select a Cube…');select.append(placeholder);
    for(const device of devices){const option=document.createElement('option');option.value=device.host+':'+device.port;option.textContent=device.mac+' · '+device.host;option.disabled=!!pinned&&device.mac!==pinned;select.append(option);}
    if([...select.options].some(option=>option.value===selected))select.value=selected;
  }
  async function discover(){
    if(!active()||busy||searching)return;
    if(!discoverCubes){$('mqtt-manual-address').open=true;return;}
    const started=revision;searching=true;update();message('mqtt-discovery-status','Searching the local network…');
    try{
      const result=await discoverCubes(pinned?{expected_mac:pinned}:{});
      if(!active()||started!==revision)return;
      devices=(Array.isArray(result?.devices)?result.devices:[]).filter(d=>MAC.test(d.mac)&&typeof d.host==='string'&&Number.isInteger(d.port)&&(!pinned||pinned===d.mac));choices();
      if(!devices.length){$('mqtt-manual-address').open=true;message('mqtt-discovery-status','No Cube found. Enter its address manually if it is on another network.');}
      else if(devices.length===1){const device=devices[0];$('mqtt-cube').value=device.host+':'+device.port;$('mqtt-host').value=device.host;$('mqtt-tcp-port').value=device.port;const identified=await session('load',null,device.mac);message('mqtt-discovery-status',identified?'A Cube was found and its identity was checked.':'Cube found. Load settings to verify its identity.');}
      else message('mqtt-discovery-status','Several Cubes were found. Choose the one to configure.');
    }catch{if(active()&&started===revision){$('mqtt-manual-address').open=true;message('mqtt-discovery-status','Discovery is unavailable. Enter the Cube address manually.');}}
    finally{searching=false;if(!disposed)update();}
  }
  async function defaults(){
    if(!active()||busy||defaultsBusy||!networkDefaults)return;
    defaultsBusy=true;update();
    try{
      const result=await networkDefaults();if(!active())return;
      const candidates=Array.isArray(result.broker_candidates)?result.broker_candidates:[];
      useHa=true;$('mqtt-user').value='';$('mqtt-password').value='';$('mqtt-broker').value=result.broker||'';$('mqtt-port').value=result.port;
      const select=$('mqtt-broker-choice');select.replaceChildren();
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=t('Select the broker LAN address…');select.append(placeholder);
      for(const address of candidates){const option=document.createElement('option');option.value=address;option.textContent=address;select.append(option);}
      select.value=result.broker||'';select.hidden=$('mqtt-broker-choice-label').hidden=candidates.length<2;
      message('mqtt-source',candidates.length>1?'Choose the broker LAN address. Home Assistant will supply the credentials directly to the Cube.':'Using Home Assistant MQTT settings. Credentials stay on the server.');
    }catch{if(active())message('mqtt-source','Home Assistant MQTT settings could not be used. Enter a reachable plain MQTT broker and credentials manually.');}
    finally{defaultsBusy=false;if(!disposed)update();}
  }
  async function session(action,settings,selectedMac){
    if(!active()||busy||!networkSetup||action==='save'&&!verified)return;
    const [host,port]=target(),stamp=revision,expected=pinned||selectedMac;
    busy=true;update();message('mqtt-status','Connecting to the Cube through Home Assistant…');
    try{
      const request={host,port,action,...(expected?{expected_mac:expected}:{})};
      if(action==='save'){request.expected_mac=verified;request.settings=settings;if(useHa)request.use_ha_mqtt=true;}
      const result=await networkSetup(request);
      if(!active()||stamp!==revision)return;
      if(!MAC.test(result.mac)||(expected&&result.mac!==expected)||(pinned&&result.mac!==pinned))throw Error('Identity mismatch');
      pinned=verified=result.mac;message('mqtt-identity','Identified Cube: {mac}',{mac:pinned});choices();$('mqtt-cube').value=host+':'+port;
      if(action==='load'&&!useHa){$('mqtt-broker').value=result.broker||'';$('mqtt-port').value=result.broker_port??result.port??1883;}
      $('mqtt-result').textContent=result.summary||'';$('mqtt-result').hidden=false;
      message('mqtt-status',action==='save'?'MQTT settings saved on the Cube. Continue to verify its live MQTT connection.':'Cube identified. Review the broker settings before saving.');
      ui.text($('log'),()=>t(action==='save'?'MQTT settings saved; credentials omitted.':'Cube identity checked; no settings changed.'));
      onMqttResult({action,result,transport:'Ethernet'});return true;
    }catch{if(active()&&stamp===revision){verified='';message('mqtt-status','Ethernet setup could not be confirmed. Check the Cube IP, console port and reviewed MAC. A save may have completed; Load settings to inspect it.');}}
    finally{busy=false;if(!disposed)update();}
  }
  $('mqtt-cube').onchange=()=>{
    const device=devices.find(d=>d.host+':'+d.port===$('mqtt-cube').value);if(!device||busy||pinned&&device.mac!==pinned)return;
    $('mqtt-host').value=device.host;$('mqtt-tcp-port').value=device.port;invalidate();void session('load',null,device.mac);
  };
  for(const id of ['mqtt-host','mqtt-tcp-port'])$(id).addEventListener('input',invalidate);
  $('mqtt-discover').onclick=()=>void discover();$('mqtt-load').onclick=()=>void session('load');$('mqtt-use-ha').onclick=()=>void defaults();
  $('mqtt-broker-choice').onchange=()=>{$('mqtt-broker').value=$('mqtt-broker-choice').value;};
  $('mqtt-manual-settings').onclick=()=>{if(!active()||busy)return;useHa=false;$('mqtt-user').value='';$('mqtt-password').value='';$('mqtt-broker-choice').hidden=$('mqtt-broker-choice-label').hidden=true;message('mqtt-source','Enter the Cube broker settings manually.');update();};
  $('mqtt-form').onsubmit=event=>{
    event.preventDefault();if(!active()||busy)return;
    try{const values=validateMqtt({broker:$('mqtt-broker').value,port:$('mqtt-port').value,...(!useHa?{username:$('mqtt-user').value,password:$('mqtt-password').value}:{})});void session('save',useHa?{broker:values.broker,port:values.port}:values);}
    catch{message('mqtt-status','Enter a valid broker IPv4 address, port and credentials.');}
  };
  choices();message('mqtt-source','Choose Home Assistant MQTT settings or enter them manually.');update();queueMicrotask(()=>void discover());
  return {get busy(){return busy;},get connected(){return false;},setLocalizer(value){ui.setLocalizer(value);choices();},dispose(){disposed=true;revision++;$('mqtt-user').value='';$('mqtt-password').value='';ui.dispose();}};
}

// Message IDs selected through message(target, id, values) stay explicit for
// catalog extraction without translating broker settings or device identities.
export const MESSAGES=[
  'Searching the local network…',
  'No Cube found. Enter its address manually if it is on another network.',
  'A Cube was found and its identity was checked.',
  'Cube found. Load settings to verify its identity.',
  'Several Cubes were found. Choose the one to configure.',
  'Discovery is unavailable. Enter the Cube address manually.',
  'Choose the broker LAN address. Home Assistant will supply the credentials directly to the Cube.',
  'Using Home Assistant MQTT settings. Credentials stay on the server.',
  'Home Assistant MQTT settings could not be used. Enter a reachable plain MQTT broker and credentials manually.',
  'Connecting to the Cube through Home Assistant…',
  'Identified Cube: {mac}',
  'MQTT settings saved on the Cube. Continue to verify its live MQTT connection.',
  'Cube identified. Review the broker settings before saving.',
  'MQTT settings saved; credentials omitted.',
  'Cube identity checked; no settings changed.',
  'Ethernet setup could not be confirmed. Check the Cube IP, console port and reviewed MAC. A save may have completed; Load settings to inspect it.',
  'Enter the Cube broker settings manually.',
  'Enter a valid broker IPv4 address, port and credentials.',
  'Choose Home Assistant MQTT settings or enter them manually.'
];
