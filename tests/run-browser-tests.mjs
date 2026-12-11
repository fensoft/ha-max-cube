// Dependency-free Chromium runner for the existing browser regression pages.
// Serve the plugin source locally first. Override BROWSER_PATH for Chrome/Chromium.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative,isAbsolute} from 'node:path';
const browser=process.env.BROWSER_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync);
if(!browser)throw Error('Set BROWSER_PATH to a Chromium browser executable.');
const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:8127';
const pages=process.argv.slice(2);if(!pages.length)pages.push('cube-tools-tests.html','dashboard-tests.html','group-controls-tests.html','schedule-tests.html','device-panel-tests.html','name-import-tests.html','settings-import-tests.html','backup-settings-ui-tests.html','hacs-flasher-tests.html','native-panel-tests.html','diagnostics-tests.html','update-tests.html','stability-tests.html','firmware-wizard-tests.html','firmware-wizard-rom-tests.html','mqtt-network-tests.html','mqtt-provisioning-tests.html','firmware-update-tests.html','device-schedule-localize-tests.html','firmware-localize-browser-tests.html','import-localize-tests.html','panel-localize-tests.html','catalog-localize-tests.html','firmware-ethernet-wizard-tests.html');
if(!pages.includes('five-language-tests.html')&&!process.argv.slice(2).length)pages.push('five-language-tests.html');
if(!process.argv.slice(2).length)pages.push('rooms-panel-tests.html','thermal-mobile-tests.html','thermal-band-tabs-tests.html','thermal-network-tests.html','thermal-simple-tests.html','thermal-synthesis-tests.html','configuration-backup-guide-tests.html','decision-rules-tests.html','demand-mobile-tests.html','compact-demand-tests.html');
const profile=await mkdtemp(join(tmpdir(),'max-dashboard-tests-'));
const child=spawn(browser,['--headless','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore',windowsHide:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try {
  let target;
  for(let i=0;i<100;i++) {try{const port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];target=await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();break;}catch{await delay(100);}}
  if(!target)throw Error('Browser did not start.');
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let sequence=0;const pending=new Map();
  socket.onmessage=event=>{const message=JSON.parse(event.data);const request=pending.get(message.id);if(request){pending.delete(message.id);message.error?request.reject(Error(message.error.message)):request.resolve(message.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  await send('Page.enable');
  for(const page of pages) {
    await send('Page.navigate',{url:`${base}/tests/${page}`});
    let result;
    for(let i=0;i<400;i++) {await delay(50);const r=await send('Runtime.evaluate',{expression:'JSON.stringify(window.testResult || null)',returnByValue:true});result=JSON.parse(r.result.value||'null');if(result)break;}
    const text=await send('Runtime.evaluate',{expression:'document.querySelector("#results")?.textContent',returnByValue:true});
    console.log(page,JSON.stringify(result),text.result.value);
    if(!result || result.failed)process.exitCode=1;
  }
} finally {
  socket?.close();child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));
  const withinTemp=relative(resolve(tmpdir()),resolve(profile));
  if(!withinTemp || withinTemp.startsWith('..') || isAbsolute(withinTemp))throw Error('Refusing to remove a profile outside the temporary directory.');
  await delay(100);await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100}).catch(()=>{});
}
