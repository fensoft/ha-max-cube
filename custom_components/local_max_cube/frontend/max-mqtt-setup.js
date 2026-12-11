import {createUiLocalizer} from './localize-ui.js?v=25c0988f1954';
import {validateMqtt} from './mqtt.js?v=25c0988f1954';

const MAC=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;

/** Ethernet provisioning only. Only administrator-entered Cube credentials are provisioned. */
export function mountEthernetMqtt(root,{localizer=null,allowed=()=>false,changed=()=>{},networkSetup,discoverCubes,networkHost='',networkPort=2323,expectedMac='',onMqttResult=()=>{}}={}){
  root.innerHTML=`<h3 data-i18n="Connect your Cube over Ethernet">Connect your Cube over Ethernet</h3>
    <p data-i18n="Find your Cube, identify it, then save the MQTT settings. No USB connection is needed.">Find your Cube, identify it, then save the MQTT settings. No USB connection is needed.</p>
    <div class="card"><label for="mqtt-cube" data-i18n="Cube on your local network">Cube on your local network</label><select id="mqtt-cube"></select>
    <button id="mqtt-discover" data-i18n="Search for Cubes">Search for Cubes</button><p id="mqtt-discovery-status" role="status" class="hint"></p>
    <details id="mqtt-manual-address"><summary data-i18n="Enter address manually">Enter address manually</summary>
    <label for="mqtt-host" data-i18n="Cube IPv4 address">Cube IPv4 address</label><input id="mqtt-host" type="text" inputmode="decimal" autocomplete="off" placeholder="192.168.1.20">
    <label for="mqtt-tcp-port" data-i18n="Cube TCP console port">Cube TCP console port</label><input id="mqtt-tcp-port" type="number" min="1" max="65535" value="2323"></details>
    <div class="actions"><button id="mqtt-load" data-i18n="Load settings">Load settings</button></div><p id="mqtt-identity" class="hint" role="status"></p></div>
    <form id="mqtt-form" class="card"><h3 data-i18n="MQTT broker settings">MQTT broker settings</h3>
    <p><a href="https://fensoft.github.io/ha-max-cube/#connect-your-cube" target="_blank" rel="noopener noreferrer" data-manual-section="connect-your-cube" data-i18n="Prepare your MQTT broker">Prepare your MQTT broker</a></p>
    <p class="hint" data-i18n="For the official Mosquitto app, create a dedicated MQTT user under Settings → People → Users. Use its username and password here.">For the official Mosquitto app, create a dedicated MQTT user under Settings → People → Users. Use its username and password here.</p>
    <label for="mqtt-broker" data-i18n="Broker IPv4 address">Broker IPv4 address</label><input id="mqtt-broker" type="text" inputmode="decimal" autocomplete="off" required>
    <label for="mqtt-port" data-i18n="MQTT port">MQTT port</label><input id="mqtt-port" type="number" min="1" max="65535" value="1883" required>
    <label for="mqtt-user" data-i18n="MQTT username">MQTT username</label><input id="mqtt-user" type="text" autocomplete="off">
    <label for="mqtt-password" data-i18n="MQTT password">MQTT password</label><input id="mqtt-password" type="password" autocomplete="off">
    <p id="mqtt-credential-help" class="hint" data-i18n="Empty username and password fields clear the saved credentials.">Empty username and password fields clear the saved credentials.</p>
    <p class="hint" data-i18n="Load fills broker/port and reports only whether credentials are set; it cannot return the username or password. Enter credentials before saving. Your password stays in the form until you change it or leave.">Load fills broker/port and reports only whether credentials are set; it cannot return the username or password. Enter credentials before saving. Your password stays in the form until you change it or leave.</p>
    <button id="mqtt-save" type="submit" data-i18n="Save MQTT settings to Cube">Save MQTT settings to Cube</button></form>
    <p id="mqtt-status" role="status" class="hint"></p><pre id="mqtt-result" hidden></pre><pre id="log" hidden></pre>`;
  const ui=createUiLocalizer(root,localizer),t=ui.t,$=id=>root.querySelector('#'+id);
  let disposed=false,busy=false,searching=false,verified='',pinned=expectedMac,revision=0;
  let devices=[];
  const active=()=>!disposed&&allowed();
  const target=()=>[$('mqtt-host').value.trim(),Number($('mqtt-tcp-port').value)];
  const message=(id,text,values)=>ui.text($(id),()=>t(text,values));
  const invalidate=()=>{revision++;verified='';$('mqtt-result').hidden=true;update();};
  $('mqtt-host').value=networkHost;$('mqtt-tcp-port').value=networkPort;
  function update(){
    const disabled=busy||!active();
    for(const id of ['mqtt-host','mqtt-tcp-port','mqtt-cube','mqtt-load','mqtt-broker','mqtt-port'])$(id).disabled=disabled;
    $('mqtt-discover').disabled=disabled||searching;
    $('mqtt-save').disabled=disabled||!verified;
    for(const id of ['mqtt-user','mqtt-password'])$(id).disabled=disabled;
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
  async function session(action,settings,selectedMac){
    if(!active()||busy||!networkSetup||action==='save'&&!verified)return;
    const [host,port]=target(),stamp=revision,expected=pinned||selectedMac;
    busy=true;update();message('mqtt-status','Connecting to the Cube through Home Assistant…');
    try{
      const request={host,port,action,...(expected?{expected_mac:expected}:{})};
      if(action==='save'){request.expected_mac=verified;request.settings=settings;}
      const result=await networkSetup(request);
      if(!active()||stamp!==revision)return;
      if(!MAC.test(result.mac)||(expected&&result.mac!==expected)||(pinned&&result.mac!==pinned))throw Error('Identity mismatch');
      pinned=verified=result.mac;message('mqtt-identity','Identified Cube: {mac}',{mac:pinned});choices();$('mqtt-cube').value=host+':'+port;
      if(action==='load'){$('mqtt-broker').value=result.broker||'';$('mqtt-port').value=result.broker_port??result.port??1883;}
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
  $('mqtt-discover').onclick=()=>void discover();$('mqtt-load').onclick=()=>void session('load');
  $('mqtt-form').onsubmit=event=>{
    event.preventDefault();if(!active()||busy)return;
    try{const values=validateMqtt({broker:$('mqtt-broker').value,port:$('mqtt-port').value,username:$('mqtt-user').value,password:$('mqtt-password').value});void session('save',values);}
    catch{message('mqtt-status','Enter a valid broker IPv4 address, port and credentials.');}
  };
  choices();update();queueMicrotask(()=>void discover());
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
  'Connecting to the Cube through Home Assistant…',
  'Identified Cube: {mac}',
  'MQTT settings saved on the Cube. Continue to verify its live MQTT connection.',
  'Cube identified. Review the broker settings before saving.',
  'MQTT settings saved; credentials omitted.',
  'Cube identity checked; no settings changed.',
  'Ethernet setup could not be confirmed. Check the Cube IP, console port and reviewed MAC. A save may have completed; Load settings to inspect it.',
  'Enter a valid broker IPv4 address, port and credentials.',
];
