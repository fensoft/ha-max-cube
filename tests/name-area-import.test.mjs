import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../frontend/max-name-import-core.js';

function fixture() {
  const writes=[],services=[],devices=[{id:'rad',name:'Old radiator',name_by_user:null,area_id:null,identifiers:[['mqtt','max_ABCDEF']]}];
  const entities=[{entity_id:'climate.renamed',unique_id:'max_ABCDEF_climate',platform:'mqtt',device_id:'rad',disabled_by:'user'}];
  const areas=[{area_id:'living',name:'Séjour'}];
  const model={cubeId:'cube',connected:false,entityRegistry:entities,deviceRegistry:{rad:devices[0]},areas:Object.fromEntries(areas.map(a=>[a.area_id,a]))};
  const hass={connected:true,user:{is_admin:true},states:{'climate.renamed':{state:'unavailable'}},callService:async(...args)=>{services.push(args);throw Error('No service calls allowed');}};
  hass.callWS=async message=>{
    if(message.type==='config/device_registry/list')return structuredClone(devices);
    if(message.type==='config/entity_registry/list')return structuredClone(entities);
    if(message.type==='config/area_registry/list')return structuredClone(areas);
    writes.push(message);
    if(message.type==='config/area_registry/create'){const area={area_id:'created_'+areas.length,name:message.name};areas.push(area);return structuredClone(area);}
    if(message.type==='config/device_registry/update'){const d=devices.find(x=>x.id===message.device_id);for(const key of ['name_by_user','area_id'])if(Object.hasOwn(message,key))d[key]=message[key];return structuredClone(d);}
    throw Error('Unexpected request '+message.type);
  };
  const records=[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve',room:'Sejour'}];
  const mappings=()=>core.buildAreaMappings(records,areas);
  const rows=map=>core.buildImportPreview(records,hass,model,map);
  return {writes,services,devices,entities,areas,model,hass,records,mappings,rows};
}
test('offline devices without usable name entities can restore both registry fields', async()=>{
  const x=fixture(),map=x.mappings(),rows=x.rows(map);
  assert.equal(rows[0].selectedName,true);assert.equal(rows[0].selectedArea,true);
  assert.equal(map[0].areaId,'living');assert.equal(x.writes.length,0);
  const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{});
  await batch.run(rows,map);
  assert.deepEqual(x.writes,[{type:'config/device_registry/update',device_id:'rad',name_by_user:'Valve',area_id:'living'}]);
  assert.equal(rows[0].status,'Confirmed');assert.equal(x.services.length,0);
});
test('area matching normalizes accents/case but does not silently equate different room names',()=>{
  const records=[{room:'Sejour'},{room:'Invites'},{room:''}],map=core.buildAreaMappings(records,[{area_id:'living',name:'Séjour'},{area_id:'guest',name:'Chambre Invités'}]);
  assert.equal(map.length,2);assert.equal(map[0].areaId,'living');assert.equal(map[1].areaId,'__create__');
  const ambiguous=core.buildAreaMappings([{room:'Sejour'}],[{area_id:'a',name:'Séjour'},{area_id:'b',name:'SEJOUR'}]);
  assert.equal(ambiguous[0].areaId,'');
});
test('names and area selections are independent, and skipped rooms never clear areas',async()=>{
  for(const field of ['name','area','neither']){
    const x=fixture(),map=x.mappings(),rows=x.rows(map);rows[0].selectedName=field==='name';rows[0].selectedArea=field==='area';
    await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
    assert.equal(x.writes.length,field==='neither'?0:1);
    if(field==='name')assert.deepEqual(x.writes[0],{type:'config/device_registry/update',device_id:'rad',name_by_user:'Valve'});
    if(field==='area')assert.deepEqual(x.writes[0],{type:'config/device_registry/update',device_id:'rad',area_id:'living'});
  }
  const x=fixture();x.records[0].room='';const rows=x.rows(x.mappings());assert.equal(rows[0].selectedArea,false);
});
test('creates one area for two selected devices and creates none for absent or unchecked devices',async()=>{
  const x=fixture();x.records[0].room='New room';x.records.push({...x.records[0],address:'102030',name:'Wall'});
  x.entities.push({entity_id:'climate.second',unique_id:'max_102030_climate',platform:'mqtt',device_id:'wall'});
  x.devices.push({id:'wall',name:'Old wall',area_id:null,name_by_user:null});x.model.deviceRegistry.wall=x.devices[1];
  const map=x.mappings(),rows=x.rows(map);await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
  assert.equal(x.writes.filter(w=>w.type==='config/area_registry/create').length,1);
  assert.equal(x.writes.filter(w=>w.type==='config/device_registry/update').length,2);
  assert.equal(x.devices[0].area_id,x.devices[1].area_id);
  const y=fixture();y.records[0].room='Unused';y.entities.length=0;
  const ym=y.mappings(),yr=y.rows(ym);await new core.NameImportBatch(()=>({hass:y.hass,model:y.model}),()=>{}).run(yr,ym);assert.equal(y.writes.length,0);
});
test('blocks serial conflicts, disabled HA devices, ambiguous addresses, lost admin and disconnected HA',async()=>{
  for(const change of [x=>x.devices[0].serial_number='OTHER00001',x=>x.devices[0].disabled_by='user',x=>x.entities.push({...x.entities[0],device_id:'another'}),x=>x.hass.user.is_admin=false,x=>x.hass.connected=false]){
    const x=fixture();change(x);const map=x.mappings(),rows=x.rows(map);assert.equal(rows[0].selectedName,false);assert.equal(rows[0].selectedArea,false);
    await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);assert.equal(x.writes.length,0);
  }
});
test('fresh registry detects external edits and changed identity before writing',async()=>{
  for(const change of [x=>x.devices[0]={...x.devices[0],name_by_user:'Edited elsewhere'},x=>x.devices[0]={...x.devices[0],area_id:'other'},x=>x.entities[0]={...x.entities[0],device_id:'other'}]){
    const x=fixture(),map=x.mappings(),rows=x.rows(map);change(x);
    await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
    assert.equal(x.writes.length,0);assert.match(rows[0].status,/Stopped/);
  }
});
test('two RF addresses merged into one HA device are rejected before any mutation',async()=>{
  const x=fixture();x.entities.push({platform:'mqtt',unique_id:'max_102030_climate',entity_id:'climate.other',device_id:'rad'});
  const map=x.mappings(),rows=x.rows(map);assert.equal(rows[0].selectedName,false);assert.match(rows[0].status,/Ambiguous/);
  await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);assert.equal(x.writes.length,0);
});
test('a service response without matching registry readback does not confirm success',async()=>{
  const x=fixture(),original=x.hass.callWS;x.hass.callWS=async message=>message.type==='config/device_registry/update' ? (x.writes.push(message),{id:'rad'}) : original(message);
  const map=x.mappings(),rows=x.rows(map);await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
  assert.notEqual(rows[0].status,'Confirmed');
});
test('identity reassignment during an update is not confirmed even when the old device has the requested fields',async()=>{
  const x=fixture(),original=x.hass.callWS;
  x.hass.callWS=async message=>{
    const result=await original(message);
    if(message.type==='config/device_registry/update'){
      x.entities[0].device_id='replacement';x.devices.push({id:'replacement',name:'Replacement',area_id:null});
    }
    return result;
  };
  const map=x.mappings(),rows=x.rows(map);await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
  assert.notEqual(rows[0].status,'Confirmed');
});
test('stop releases a hung request and prevents later writes even after the response arrives',async()=>{
  const x=fixture(),map=x.mappings(),rows=x.rows(map);let release;
  x.hass.callWS=()=>new Promise(resolve=>{release=resolve;});
  const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}),run=batch.run(rows,map);
  await new Promise(setImmediate);batch.stop();await run;assert.equal(batch.busy,false);assert.equal(x.writes.length,0);release([]);
});
test('a registry timeout stops without writing or retrying',async()=>{
  const x=fixture(),map=x.mappings(),rows=x.rows(map);let reads=0;
  x.hass.callWS=()=>{reads++;return new Promise(()=>{});};
  const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{},{timeoutMs:10});
  await batch.run(rows,map);assert.equal(reads,1);assert.equal(x.writes.length,0);assert.equal(batch.busy,false);assert.match(batch.message,/response/);
});
test('losing admin or HA connectivity while waiting prevents registry writes',async()=>{
  for(const disconnect of [x=>x.hass.connected=false,x=>x.hass.user.is_admin=false]){
    const x=fixture(),map=x.mappings(),rows=x.rows(map);x.hass.callWS=()=>new Promise(()=>{});
    const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}),run=batch.run(rows,map);
    await new Promise(setImmediate);disconnect(x);batch.check();await run;assert.equal(x.writes.length,0);assert.equal(batch.busy,false);
  }
});
test('partial failure preserves the confirmed device and stops the remaining batch',async()=>{
  const x=fixture();
  for(const [address,id] of [['102030','wall'],['203040','third']]){
    x.records.push({...x.records[0],address});x.entities.push({platform:'mqtt',unique_id:`max_${address}_climate`,entity_id:'climate.'+id,device_id:id});
    const d={id,name:'Old '+id,area_id:null,name_by_user:null};x.devices.push(d);x.model.deviceRegistry[id]=d;
  }
  const original=x.hass.callWS;let attempts=0;
  x.hass.callWS=async message=>{if(message.type==='config/device_registry/update'&&++attempts===2)throw Error('denied');return original(message);};
  const map=x.mappings(),rows=x.rows(map);await new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}).run(rows,map);
  assert.equal(attempts,2);assert.equal(rows[0].status,'Confirmed');assert.equal(rows[0].canArea,false);
  assert.equal(rows[1].status,'Stopped / unconfirmed');assert.equal(rows[2].status,'Not submitted');assert.equal(x.devices[2].name_by_user,null);
});
test('custom HA names are explicitly replaced while entity-specific area overrides are flagged',()=>{
  const x=fixture();x.devices[0].name_by_user='My custom name';x.entities[0].area_id='office';
  const row=x.rows(x.mappings())[0];assert.equal(row.current,'My custom name');assert.equal(row.selectedName,true);
  assert.deepEqual(row.entityAreaOverrides,['climate.renamed']);
});
test('unchecked devices never create areas, and selected existing mappings can target a different room name',async()=>{
  const x=fixture();x.records[0].room='Invites';x.areas.push({area_id:'guest',name:'Chambre Invités'});
  const map=x.mappings(),rows=x.rows(map);rows[0].selectedName=false;rows[0].selectedArea=false;
  const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{});await batch.run(rows,map);assert.equal(x.writes.length,0);
  map[0].areaId='guest';rows[0].selectedArea=true;await batch.run(rows,map);
  assert.deepEqual(x.writes,[{type:'config/device_registry/update',device_id:'rad',area_id:'guest'}]);
});
test('stopping during area creation never follows its late response with a device update',async()=>{
  const x=fixture();x.records[0].room='New area';const original=x.hass.callWS;let release;
  x.hass.callWS=message=>message.type==='config/area_registry/create'?(x.writes.push(message),new Promise(resolve=>{release=resolve;})):original(message);
  const map=x.mappings(),rows=x.rows(map),batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}),run=batch.run(rows,map);
  await new Promise(setImmediate);assert.equal(typeof release,'function');batch.stop();await run;release({area_id:'late',name:'New area'});await new Promise(setImmediate);
  assert.equal(x.writes.filter(w=>w.type==='config/device_registry/update').length,0);assert.notEqual(rows[0].status,'Confirmed');
});

function recoveryFixture(){
 const x=fixture();x.entities.length=0;x.devices.length=0;x.model.deviceRegistry={};
 Object.assign(x.model,{connected:true,cubeCount:1,info:{firmware:'maxcube2ha-mqtt-12',identity_valid:true,max_radio_address:'1810B9',serial_number:'NKF0015744',known_devices:14,device_capacity:64}});
 x.hass.callService=async(...args)=>{x.services.push(args);x.devices.push({id:'recovered',name:'MAX! ABCDEF',name_by_user:null,area_id:null,serial_number:'TEST000001'});x.entities.push({platform:'mqtt',unique_id:'max_ABCDEF_climate',device_id:'recovered'});};
 const ws=x.hass.callWS;x.hass.callWS=async message=>message.type==='mqtt/device/debug_info'?{entities:[{entity_id:'sensor.cube_info',subscriptions:[{topic:'max/bridge/info'}]}]}:ws(message);x.entities.push({platform:'mqtt',unique_id:'max_bridge_uptime',device_id:'cube',entity_id:'sensor.cube_info'});
 const map=x.mappings(),rows=x.rows(map);return {...x,map,rows};
}
test('missing-device recovery is opt-in and waits for exact serial discovery before metadata',async()=>{
 const x=recoveryFixture();assert.equal(x.rows[0].canRecover,true);assert.equal(x.rows[0].selectedRecovery,false);
 const batch=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{}, {recoveryTimeoutMs:30,pollMs:1});
 await batch.run(x.rows,x.map);assert.equal(x.services.length,0);
 Object.assign(x.rows[0],{selectedRecovery:true,selectedName:true,selectedArea:true});
 await batch.run(x.rows,x.map);
 assert.equal(x.services.length,1);assert.equal(x.services[0][0],'mqtt');assert.equal(x.services[0][1],'publish');
 assert.equal(x.services[0][2].topic,'max/bridge/devices/ABCDEF');assert.equal(x.services[0][2].payload.length,582);assert.equal(x.services[0][2].retain,false);
 assert.equal(x.devices[0].name_by_user,'Valve');assert.equal(x.devices[0].area_id,'living');assert.match(x.rows[0].status,/Recovered/);
});
test('recovery blocks wrong discovery serial, concurrent appearance, lost Cube and discovery timeout',async()=>{
 for(const mode of ['serial','appeared','identity','timeout']){
  const x=recoveryFixture();Object.assign(x.rows[0],{selectedRecovery:true,selectedName:true,selectedArea:true});
  const original=x.hass.callService;
  if(mode==='appeared')await original();
  if(mode==='identity')x.model.info.max_radio_address='123456';
  x.hass.callService=async(...args)=>{if(mode==='timeout'){x.services.push(args);return;}await original(...args);if(mode==='serial')x.devices[0].serial_number='WRONG00001';};
  const b=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{},{recoveryTimeoutMs:10,pollMs:1});await b.run(x.rows,x.map);
  assert.match(x.rows[0].status,/Stopped/,mode);assert.equal(x.writes.length,0,mode);
  if(['appeared','identity'].includes(mode))assert.equal(x.services.length,mode==='appeared'?1:0);
 }
});

test('recovery rejects an unverified namespace and submitted rows cannot be retried',async()=>{
 const x=recoveryFixture();Object.assign(x.rows[0],{selectedRecovery:true});
 const ws=x.hass.callWS;x.hass.callWS=async message=>message.type==='mqtt/device/debug_info'?{entities:[{entity_id:'sensor.cube_info',subscriptions:[{topic:'other/bridge/info'}]}]}:ws(message);
 const b=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{},{recoveryTimeoutMs:5,pollMs:1});await b.run(x.rows,x.map);assert.equal(x.services.length,0);assert.match(b.message,/namespace/);
 const y=recoveryFixture();Object.assign(y.rows[0],{selectedRecovery:true});y.hass.callService=async(...args)=>y.services.push(args);
 const c=new core.NameImportBatch(()=>({hass:y.hass,model:y.model}),()=>{},{recoveryTimeoutMs:5,pollMs:1});await c.run(y.rows,y.map);assert.equal(y.services.length,1);assert.equal(y.rows[0].canRecover,false);
 y.model.info.known_devices=64;await c.run(y.rows,y.map);assert.equal(y.services.length,1);
});
test('a device appearing during namespace verification prevents recovery publication',async()=>{
 const x=recoveryFixture();x.rows[0].selectedRecovery=true;const ws=x.hass.callWS;
 x.hass.callWS=async message=>{if(message.type==='mqtt/device/debug_info'){x.entities.push({platform:'mqtt',unique_id:'max_ABCDEF_climate',device_id:'existing'});x.devices.push({id:'existing',serial_number:'TEST000001'});}return ws(message);};
 const b=new core.NameImportBatch(()=>({hass:x.hass,model:x.model}),()=>{});await b.run(x.rows,x.map);assert.equal(x.services.length,0);
});
