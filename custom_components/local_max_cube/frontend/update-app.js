import {SerialTransport} from './samba.js?v=7a156bd53339';
import {loadRelease} from './release.js?v=7a156bd53339';
import {probeUpdateCube,enterUpdateBootloader,validateApplication} from './update.js?v=7a156bd53339';
export function mountUpdate(root,{expected='',allowed=()=>true,changed=()=>{},firmwareBase='./firmware/',releaseLoader=null,onCubeResult=()=>{},onUpdateRequest=()=>{},onImageChange=()=>{}}={}) {
const $=id=>root.querySelector('#'+id);
const guarded=port=>{const io=new SerialTransport(port,3000),send=io.send.bind(io);io.send=command=>{if(disposed||!allowed())throw Error('Session ended');return send(command);};return io;};
const validContext=!expected||/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(expected);
const supported=isSecureContext&&!!navigator.serial?.requestPort;
let io,cube,image,busy=false,downloaded=false,entered=false,disposed=false;
let reviewedMac=expected;
$('expected').textContent=expected&&validContext?'Cube selected in Home Assistant: '+expected:'';
$('compatibility').textContent=!validContext?'Invalid Cube address. Refresh the dashboard.':supported?'USB access is available. This assistant preserves device pairings.':'Open Home Assistant over HTTPS in desktop Chrome or Edge to use Web Serial.';
function update(){
  changed(busy);
  $('probe').disabled=!supported||!validContext||busy||!!io||entered;
  $('disconnect').disabled=busy||!io;
  $('application').disabled=busy||entered;$('release').disabled=busy||entered;
  if($('firmware-mode'))$('firmware-mode').disabled=busy||entered;
  $('download-app').disabled=busy||!image;
  $('confirm').disabled=busy||entered||!cube||!downloaded;
  $('enter').disabled=!validContext||busy||entered||!cube||!image||!downloaded||!$('confirm').checked;
}
async function stage(file){
  onImageChange();
  const bytes=new Uint8Array(await file.arrayBuffer());validateApplication(bytes,file.name==='cube_nocredit.bin'?'CUBE_BL.bin':file.name);
  image=bytes;downloaded=false;$('confirm').checked=false;
  $('image-status').textContent=(file.name==='cube_nocredit.bin'?'No credit':'Normal')+' · CUBE_BL.bin verified · '+bytes.length+' bytes. Download it before continuing.';
}
$('application').addEventListener('change',async event=>{
  if(busy||entered)return;onImageChange();image=null;downloaded=false;busy=true;update();
  try{const file=event.target.files?.[0];if(file)await stage(file);else $('image-status').textContent='No file selected.';}
  catch{$('image-status').textContent='Invalid file: choose CUBE_BL.bin for the standard Cube (32–245760 bytes).';}
  finally{if(disposed)await close();busy=false;update();}
});
$('release').addEventListener('click',async()=>{
  if(busy||entered)return;onImageChange();busy=true;image=null;downloaded=false;update();
  try{const selected=$('firmware-mode')?.value||'CUBE_BL.bin';const release=releaseLoader?await releaseLoader(selected,{includeBootloader:false}):await loadRelease('CUBE_BL.bin',url=>fetch(new URL(url,import.meta.url)),bytes=>crypto.subtle.digest('SHA-256',bytes),{includeBootloader:false,firmwareBase});if(disposed||!allowed())return;await stage(release.files[0]);$('image-status').textContent+=' Build '+release.tag+'.';}
  catch(error){$('image-status').textContent=releaseLoader?(error.message?.startsWith('No credit firmware is not available')?error.message:'GitHub firmware is unavailable or verification failed. Check HA internet access and retry.'):'Bundled firmware is unavailable or verification failed. Choose a local CUBE_BL.bin file.';}
  finally{if(disposed)await close();busy=false;update();}
});
$('firmware-mode')?.addEventListener('change',()=>{onImageChange();image=null;downloaded=false;$('confirm').checked=false;$('image-status').textContent='Mode changed. Download and verify the selected GitHub firmware again.';update();});
$('download-app').addEventListener('click',()=>{
  if(busy||!image)return;const url=URL.createObjectURL(new Blob([image],{type:'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download='CUBE_BL.bin';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  downloaded=true;$('image-status').textContent='Download requested. Check that CUBE_BL.bin was saved on your PC.';update();
});
async function close(){const previous=io;io=null;cube=null;$('confirm').checked=false;await previous?.close();}
$('probe').addEventListener('click',async()=>{
  if(busy||io||!supported||!validContext||entered)return;busy=true;update();
  try{const port=await navigator.serial.requestPort();if(disposed||!allowed())return;io=guarded(port);await io.open();if(disposed||!allowed())return;const found=await probeUpdateCube(io);
    if(reviewedMac&&found.mac!==reviewedMac)throw Error('identity');reviewedMac=found.mac;cube=found;onCubeResult(found);$('expected').textContent='Cube reviewed for this session: '+reviewedMac;$('cube-status').textContent='Standard Cube verified · MAC '+found.mac;
  }catch{await close();$('cube-status').textContent='Cube not confirmed. Check its USB port, MQTT firmware and selected MAC address.';}
  finally{if(disposed)await close();busy=false;update();}
});
$('disconnect').addEventListener('click',async()=>{if(busy)return;await close();$('cube-status').textContent='Cube disconnected.';update();});
$('confirm').addEventListener('change',update);
$('enter').addEventListener('click',async()=>{
  if($('enter').disabled)return;busy=true;update();
  try{await enterUpdateBootloader(io,cube.mac,reviewedMac,()=>!disposed&&allowed()&&$('confirm').checked);entered=true;onUpdateRequest();$('update-status').textContent='Bootloader entry requested. Wait for the Cube USB drive, then copy the file as described in step 04.';}
  catch{$('update-status').textContent='Bootloader entry not confirmed. Reconnect the Cube and verify its identity before retrying.';}
  finally{await close();busy=false;update();}
});
update();
return {get busy(){return busy;},get connected(){return !!io;},dispose(){disposed=true;if(!busy)void close();}};
}
