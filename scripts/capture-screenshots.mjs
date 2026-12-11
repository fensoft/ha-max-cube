/* Capture synthetic local fixtures, never a live Home Assistant installation.
 * Start `python scripts/serve-tests.py` before running this dependency-free tool. */
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const browser=process.env.BROWSER_PATH||['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync);
if(!browser)throw Error('Set BROWSER_PATH to a Chromium browser executable.');
const profile=await mkdtemp(join(tmpdir(),'max-screenshots-'));
const child=spawn(browser,['--headless','--lang=en-US','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore',windowsHide:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try{
  let target;
  for(let i=0;i<100;i++){try{const port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();break;}catch{await delay(100);}}
  if(!target)throw Error('Browser did not start.');
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let sequence=0;const pending=new Map();
  socket.onmessage=event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(request){pending.delete(message.id);message.error?request.reject(Error(message.error.message)):request.resolve(message.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  await send('Page.enable');
  await send('Emulation.setLocaleOverride',{locale:'en_US'});
  await send('Emulation.setTimezoneOverride',{timezoneId:'Europe/Paris'});
  await mkdir(join(root,'docs/images'),{recursive:true});
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  const scenarios=[
    {name:'native-rooms',view:'rooms',height:700},
    {name:'native-rooms-mobile',view:'rooms',width:390,height:700},
    {name:'native-devices',view:'devices',height:1100},
    {name:'native-cube',view:'cube',height:1450},
    {name:'native-heating',view:'heating',height:1000},
    {name:'native-thermal',view:'thermal',height:1000},
    {name:'native-backups',view:'backups',height:1050},
    {name:'configuration-restore-preview',view:'backups',restorePreview:true,height:1200},
    {name:'native-diagnostics',view:'diagnostics',height:1050},
    {name:'device-control',view:'devices',tab:'control',height:980},
    {name:'device-schedule',view:'devices',tab:'schedule',height:1360},
    {name:'device-settings',view:'devices',tab:'settings',height:1720},
    {name:'device-partners',view:'devices',tab:'links',height:850},
    {name:'mqtt-setup',view:'cube',wizard:true,height:1700},
    {name:'native-mobile',view:'devices',width:430,height:1000},
    {name:'native-heating-mobile',view:'heating',width:430,height:1250},
  ];
  const requested=new Set(process.argv.slice(2));
  for(const scene of scenarios.filter(scene=>!requested.size||requested.has(scene.name))){
    const width=scene.width||1100,height=scene.height;
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:`http://127.0.0.1:8127/tests/native-panel-preview.html?sample=1&view=${scene.view}${scene.tab?'&controls=1':''}`});
    let ready=false;
    for(let i=0;i<100;i++){
      ready=await evaluate(`Boolean(document.querySelector('local-max-cube-panel')?._card?._model?.devices?.length)`);
      if(ready)break;await delay(100);
    }
    if(!ready)throw Error('Preview did not render: '+scene.name);
    await evaluate(`window.previewCard=document.querySelector('local-max-cube-panel')._card; if(previewCard._devicePanel){previewCard._devicePanel.order=['office','living'];previewCard._devicePanel.render();}`);
    if(scene.tab){
      await evaluate(`previewCard._devicePanel.open('A10001','${scene.tab}')`);
      if(scene.tab==='schedule')await evaluate(`(()=>{const s=previewCard._devicePanel.schedule;s.day='monday';s.edit=true;const slots=s.reported('A10001','monday').map(slot=>({...slot}));slots[0].temp=17.5;s.stage('A10001','monday',slots);s.render();})()`);
    }
    if(scene.wizard){
      await evaluate(`previewCard._firmwarePanel.shadowRoot.querySelector('[data-install]').click()`);
      await evaluate(`(async()=>{const d=previewCard._firmwarePanel.wizard.dialog;const route=d.querySelector('[value=mqtt]');route.checked=true;route.dispatchEvent(new Event('change'));d.querySelector('[data-next]').click();for(let i=0;i<100&&d.querySelector('#mqtt-save').disabled;i++)await new Promise(r=>setTimeout(r,10));d.querySelector('#mqtt-user').value='cube-demo';})()`);
    }
    if(scene.restorePreview){
      await evaluate(`(async()=>{const tools=previewCard._cubeTools;await tools.listBackups();await tools.loadSaved();await tools.preview();if(!tools._preview?.token)throw Error('Synthetic restore preview missing');})()`);
    }
    if(!scene.tab&&!scene.wizard&&!scene.width){const fit=await evaluate(`Math.ceil(previewCard.getBoundingClientRect().bottom+24)`);await send('Emulation.setDeviceMetricsOverride',{width,height:Math.max(650,Math.min(1900,fit)),deviceScaleFactor:1,mobile:false});}
    await delay(250);
    const inspected=await evaluate(`(()=>{
      let text='';const visit=root=>{const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:node=>['SCRIPT','STYLE'].includes(node.parentElement?.tagName)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});while(walk.nextNode())text+=walk.currentNode.textContent;for(const el of root.querySelectorAll('*'))if(el.shadowRoot)visit(el.shadowRoot);};visit(document.body);
      const p=previewCard._devicePanel;const d=p?.host?.shadowRoot.querySelector('.drawer');
      const bounds=(d||previewCard._firmwarePanel?.wizard?.dialog)?.getBoundingClientRect();
      return {text,overflow:d?d.scrollWidth>d.clientWidth+1:document.documentElement.scrollWidth>innerWidth+1,clip:bounds?{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height,scale:1}:null};
    })()`);
    for(const secret of ['00:00:00:00:00:01','1810B9','NKF0015744','Bureau radiator','08289D','088052','08804E','10.68.69.','ha.fensoft.info'])if(inspected.text.includes(secret))throw Error('Unsanitized sample: '+secret);
    if(inspected.overflow)throw Error('Horizontal overflow: '+scene.name);
    const screenshot=await send('Page.captureScreenshot',{format:'png',...(inspected.clip?{clip:inspected.clip}:{})});
    const path=join(root,'docs/images',scene.name+'.png');
    await writeFile(path,Buffer.from(screenshot.data,'base64'));
    console.log(relative(root,path));
  }
}finally{
  socket?.close();child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));
  const withinTemp=relative(resolve(tmpdir()),resolve(profile));
  if(!withinTemp||withinTemp.startsWith('..')||isAbsolute(withinTemp))throw Error('Refusing to remove a profile outside the temporary directory.');
  await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100}).catch(()=>{});
}
