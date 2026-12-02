import test from 'node:test';
import assert from 'node:assert/strict';
import {createUiLocalizer,localizedError,translateError} from '../web-flasher/localize-ui.js';
test('locale changes refresh explicit static and dynamic messages without replacing session elements',()=>{
 let listener; const node={textContent:'',getAttribute:name=>name==='data-i18n'?'Install firmware':null};
 const progress={textContent:''}; const root={querySelectorAll:selector=>selector==='[data-i18n]'?[node]:[],matches:()=>false};
 const localizer={language:'en',direction:'ltr',t:(id,values={})=>id.replace(/\{(\w+)\}/g,(_,key)=>values[key]??''),subscribe:fn=>(listener=fn,()=>{listener=null;})};
 const ui=createUiLocalizer(root,localizer); ui.text(progress,()=>ui.t('Programming {name}: {percent}%',{name:'<Cube>',percent:50}));
 assert.equal(node.textContent,'Install firmware');
 localizer.t=(id,values={})=>'FR '+id.replace(/\{(\w+)\}/g,(_,key)=>values[key]??''); listener();
 assert.equal(node.textContent,'FR Install firmware'); assert.equal(progress.textContent,'FR Programming <Cube>: 50%');
 ui.dispose(); assert.equal(listener,null);
});
test('shared helper works without any frontend locale dependency',()=>{
 const ui=createUiLocalizer({querySelectorAll:()=>[],matches:()=>false}); const node={};
 ui.text(node,()=>ui.t('Update {name}?',{name:'Cube'}));assert.equal(node.textContent,'Update Cube?');ui.dispose();
});

test('helper errors retain standalone messages, placeholders and raw backend detail',()=>{
 const error=localizedError('Invalid firmware: {name}',{name:'Cube.bin'});
 assert.equal(error.message,'Invalid firmware: Cube.bin');
 assert.equal(translateError(error,(id,values)=>'FR '+id.replace('{name}',values.name)),'FR Invalid firmware: Cube.bin');
 assert.equal(translateError(Error('backend detail'),()=>{throw Error('must preserve source');}),'backend detail');
});
test('parent refresh preserves an explicit nested helper progress binding',()=>{
 const node={textContent:'',getAttribute:()=> 'Connect your Cube to begin.'};
 const root={querySelectorAll:selector=>selector==='[data-i18n]'?[node]:[],matches:()=>false};
 const parent=createUiLocalizer(root),child=createUiLocalizer(root);
 child.text(node,()=> 'Programming Cube.bin: 50%');parent.refresh();assert.equal(node.textContent,'Programming Cube.bin: 50%');
 child.dispose();parent.dispose();
});

// These controllers normally run in a browser; no element is constructed here.
globalThis.HTMLElement ??= class {};
globalThis.customElements ??= {get:()=>true};
const {MaxCubeFirmware}=await import('../frontend/max-cube-firmware.js');
const {FirmwareWizard}=await import('../frontend/max-firmware-wizard.js');

test('frontend Ethernet installation guards carry translatable error identity',async()=>{
 const mac='AA:BB:CC:DD:EE:FF',entityId='update.cube';
 const base={entityId,mac,available:true,creditMode:'enabled',installedVersion:'1',targetVersion:'2'};
 for(const [changes,expected] of [
  [{authorized:false},'Administrator access is required'],
  [{mac:'11:22:33:44:55:66'},'Cube identity changed; reopen the firmware installer'],
  [{creditMode:'unknown'},'Unknown original credit mode; refresh Cube diagnostics before installing'],
  [{targetVersion:null},'Check for firmware updates before installing']
 ]){
  const context={...base,...changes};
  const owner={authorized:changes.authorized??true,isConnected:true,mac,hass:{callWS:async()=>context}};
  await assert.rejects(MaxCubeFirmware.prototype.firmwareSnapshot.call(owner,mac),error=>{
   assert.equal(error.messageId,expected);assert.equal(translateError(error,id=>'FR '+id),'FR '+expected);return true;
  });
 }
 await assert.rejects(MaxCubeFirmware.prototype.prepareEthernetUpdate.call({authorized:false,firmwareSnapshot:MaxCubeFirmware.prototype.firmwareSnapshot}),error=>error.messageId==='Administrator access is required');
 await assert.rejects(MaxCubeFirmware.prototype.installOverEthernet.call({},null),error=>error.messageId==='Review the firmware release before installing');
 await assert.rejects(MaxCubeFirmware.prototype.installOverEthernet.call({firmwareSnapshot:async()=>base},{entityId,mac,installedVersion:'old'}),error=>error.messageId==='Firmware version or credit mode changed; go back and review the release again');
});

test('unreachable recovery fallback is localized while supplied backend detail is preserved',async()=>{
 for(const detail of ['', 'backend recovery detail']){
  const context={available:false,error:detail};
  await assert.rejects(MaxCubeFirmware.prototype.installOverEthernet.call({firmwareSnapshot:async()=>context},{}),error=>{
   assert.equal(translateError(error,id=>'FR '+id),detail||'FR Cube unavailable');return true;
  });
  const nodes=new Map();const dialog={querySelector:key=>{if(!nodes.has(key))nodes.set(key,{});return nodes.get(key);}};
  const wizard={networkOptions:{prepareFirmware:async()=>context},allowed:()=>true,dialog,ui:{text:()=>{}},renderUpdateNotes:async()=>{},updateNavigation(){}};
  await FirmwareWizard.prototype.loadUpdateReview.call(wizard);
  assert.equal(translateError(wizard.updateError,id=>'FR '+id),detail||'FR Cube unavailable');
 }
});

test('Ethernet wizard keeps structured local errors and preserves raw backend detail',async()=>{
 for(const method of ['loadUpdateReview','runEthernetUpdate']){
  const request=method==='loadUpdateReview'?'prepareFirmware':'updateFirmware';
  for(const error of [localizedError('Cube identity mismatch'),Error('backend detail')]){
   const wizard={networkOptions:{[request]:async()=>{throw error;}},allowed:()=>true,updateNavigation(){}};
   await FirmwareWizard.prototype[method].call(wizard);
   assert.equal(wizard.updateError,error);
   assert.equal(translateError(wizard.updateError,id=>'FR '+id),error.messageId?'FR Cube identity mismatch':'backend detail');
  }
  const wizard={networkOptions:{[request]:async()=>{throw {}; }},allowed:()=>true,updateNavigation(){}};
  await FirmwareWizard.prototype[method].call(wizard);
  assert.ok(wizard.updateError.messageId,'frontend fallback is a localized error');
 }
});

test('empty release notes retranslate in place while upstream notes remain source text',async()=>{
 const previousDocument=globalThis.document;
 globalThis.document={createElement:tag=>tag==='ha-markdown'?{content:'',textContent:''}:{textContent:''}};
 try{
 for(const notes of ['', 'Upstream release detail']){
  let listener,language='FR';const nodes=new Map();
  const root={querySelectorAll:()=>[],querySelector:selector=>{if(!nodes.has(selector))nodes.set(selector,{textContent:'',children:[],replaceChildren(...children){this.children=children;this.textContent='';}});return nodes.get(selector);},matches:()=>false};
  const ui=createUiLocalizer(root,{t:id=>language+' '+id,subscribe:fn=>(listener=fn,()=>{})});
  const wizard={ui,dialog:root,renderUpdateNotes:FirmwareWizard.prototype.renderUpdateNotes,allowed:()=>true,networkOptions:{prepareFirmware:async()=>({installedVersion:'1',targetVersion:'2',creditMode:'enabled',notes})},updateNavigation(){}};
  await FirmwareWizard.prototype.loadUpdateReview.call(wizard);
  const node=nodes.get('[data-release-notes]');
  const displayed=()=>node.children[0]?.content??node.children[0]?.textContent??node.textContent;
  assert.equal(displayed(),notes||'FR No release notes were provided for this release.');
  language='AR';listener();
  assert.equal(displayed(),notes||'AR No release notes were provided for this release.');ui.dispose();
 }
 }finally{if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}
});
