import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBackupPreview,readBackupSettings,BackupSettingsBatch} from '../frontend/max-backup-settings.js';

const record=()=>({address:'ABCDEF',serial:'TEST000001',kind:3,name:'Wall',settings:{temperatures:{comfort_temp:21,eco_temp:17,min_temp:4.5,max_temp:30.5,measurement_offset:0,window_open_temp:12},week_profiles:{monday:'17,06:30,21.5'}}});
const snapshot=r=>({schema:1,source:'max_backup',state:'Imported backup',cube_radio_address:'123456',address:r.address,serial:r.serial,kind:r.kind,settings:structuredClone(r.settings)});
function fixture(){
 const r=record(),writes=[],devices=[{id:'wall',identifiers:[['mqtt','max_ABCDEF']],serial_number:'unknown'}],entities=[{entity_id:'climate.wall',unique_id:'max_ABCDEF_climate',platform:'mqtt',device_id:'wall'},{entity_id:'sensor.bridge',unique_id:'max_bridge_info',platform:'mqtt',device_id:'cube'}];
 const model={cubeId:'cube',cubeCount:1,connected:true,info:{identity_valid:true,max_radio_address:'123456',serial_number:'CUBE000001'},devices:[{address:r.address,attributes:{device_type:'unknown',serial_number:'unknown'}}],entityRegistry:structuredClone(entities),deviceRegistry:devices};
 const hass={connected:true,user:{is_admin:true},states:{},callWS:async m=>{
  if(m.type==='config/entity_registry/list')return structuredClone(entities);
  if(m.type==='config/device_registry/list')return structuredClone(devices);
  if(m.type==='mqtt/device/debug_info')return {entities:[{entity_id:'sensor.bridge',subscriptions:[{topic:'max/bridge/info'}]}]};
  throw Error('Forbidden WS '+m.type);
 },callService:async(domain,service,data)=>{
  assert.equal(domain,'mqtt');assert.equal(service,'publish');writes.push(structuredClone(data));
  if(data.topic.startsWith('homeassistant/')){
   const config=JSON.parse(data.payload);entities.push({entity_id:'sensor.wall_backup',unique_id:config.uniq_id,platform:'mqtt',device_id:'wall'});
   hass.states['sensor.wall_backup']={state:'Imported backup',attributes:JSON.parse(writes[0].payload)};
  }
 }};
 const rows=()=>buildBackupPreview([r],hass,model);
 const batch=(options={})=>new BackupSettingsBatch(()=>({hass,model}),()=>{},{timeoutMs:100,pollMs:1,...options});
 return {r,writes,devices,entities,model,hass,rows,batch};
}

test('partial wall settings preserve absent duration and whitelist scalar fields',()=>{
 const r=record();r.settings.temperatures.invented=7;r.settings.warnings=['not stored'];
 const value=readBackupSettings(snapshot(r),{address:r.address,serial:r.serial,kind:3,cubeRadio:'123456'});
 assert.equal(value.values.comfort_temp,21);assert.equal(Object.hasOwn(value.values,'window_open_duration'),false);assert.equal(Object.hasOwn(value.values,'invented'),false);assert.deepEqual(value.week_profiles,{monday:'17,06:30,21.5'});
});
test('rejects spoofed identity, source, shape, ranges and invalid complete schedule days',()=>{
 for(const mutate of [s=>s.source='radio',s=>s.state='Confirmed',s=>s.schema=2,s=>s.cube_radio_address='654321',s=>s.address='FEDCBA',s=>s.serial='OTHER00001',s=>s.kind=1,s=>s.settings.temperatures.comfort_temp=100,s=>s.settings.week_profiles.monday='21,06:30',s=>s.settings.week_profiles.monday='21,06:32,17',s=>s.settings.temperatures=[]]){
  const r=record(),s=snapshot(r);mutate(s);assert.equal(readBackupSettings(s,{address:r.address,serial:r.serial,kind:r.kind,cubeRadio:'123456'}),null);
 }
});
test('preview allows unknown live identity, exact native device, and does not select or write',async()=>{
 const x=fixture(),rows=x.rows();assert.equal(rows[0].canBackup,true);assert.equal(rows[0].selectedBackup,false);assert.equal(rows[0].backupCount,7);assert.equal(rows[0].cubeRadio,'123456');await x.batch().run(rows);assert.deepEqual(x.writes,[]);
});
test('selected backup writes only retained QoS1 safe topics then confirms HA snapshot',async()=>{
 const x=fixture(),rows=x.rows(),before=JSON.stringify(x.model);rows[0].selectedBackup=true;const batch=x.batch();await batch.run(rows);
 assert.equal(rows[0].status,'Backup stored',batch.message);assert.equal(rows[0].selectedBackup,false);assert.equal(batch.busy,false);assert.equal(JSON.stringify(x.model),before);
 assert.equal(x.writes.length,2);assert.deepEqual(x.writes.map(w=>[w.topic,w.qos,w.retain]),[['max/backup/123456/ABCDEF',1,true],['homeassistant/sensor/max_123456_ABCDEF_backup/config',1,true]]);
 const saved=JSON.parse(x.writes[0].payload);assert.equal(Object.hasOwn(saved.settings.temperatures,'window_open_duration'),false);
 const config=JSON.parse(x.writes[1].payload);assert.deepEqual(config.dev,{ids:['max_ABCDEF']});assert.equal(config.uniq_id,'max_ABCDEF_backup_configuration');assert.equal(config.val_tpl,'{{ value_json.state }}');assert.equal(config.json_attr_t,'max/backup/123456/ABCDEF');assert.equal(config.entity_category,'diagnostic');assert.doesNotMatch(batch.message,/radio.*confirmed|acknowledged/i);
});
test('known serial and type conflicts, native identifier mismatch, sourceCube and Cube/admin guards block',async()=>{
 for(const mutate of [x=>x.devices[0].serial_number='OTHER00001',x=>x.model.devices[0].attributes.serial_number='OTHER00001',x=>x.model.devices[0].attributes.device_type=1,x=>x.devices[0].identifiers=[['mqtt','max_FEDCBA']],x=>x.hass.user.is_admin=false,x=>x.model.cubeCount=2,x=>x.model.info.identity_valid=false,x=>x.r.sourceCube='654321']){
  const x=fixture();mutate(x);const rows=x.rows();assert.equal(rows[0].canBackup,false);rows[0].selectedBackup=true;await x.batch().run(rows);assert.equal(x.writes.length,0);
 }
});
test('fresh registry and namespace checks prevent writes after preview',async()=>{
 for(const mutate of [x=>x.devices[0].identifiers=[],x=>x.model.cubeId='other',x=>x.model.info.max_radio_address='654321',x=>x.hass.user.is_admin=false,x=>{const original=x.hass.callWS;x.hass.callWS=m=>m.type==='mqtt/device/debug_info'?{entities:[{entity_id:'sensor.bridge',subscriptions:[{topic:'other/bridge/info'}]}]}:original(m);}]){
  const x=fixture(),rows=x.rows();rows[0].selectedBackup=true;mutate(x);const batch=x.batch();await batch.run(rows);assert.equal(x.writes.length,0);assert.notEqual(rows[0].status,'Backup stored');
 }
});
test('checks a fresh registry again before discovery publication and reports partial submission',async()=>{
 const x=fixture(),rows=x.rows(),publish=x.hass.callService;rows[0].selectedBackup=true;x.hass.callService=async(...args)=>{await publish(...args);x.devices[0].identifiers=[];};const batch=x.batch();await batch.run(rows);assert.equal(x.writes.length,1);assert.match(rows[0].status,/unconfirmed/i);assert.match(batch.message,/native|identity/i);
});
test('spoofed snapshot and wrong discovery device never confirm success',async()=>{
 for(const mutate of [x=>x.hass.states['sensor.wall_backup'].attributes.cube_radio_address='654321',x=>x.hass.states['sensor.wall_backup'].attributes.settings.temperatures.window_open_duration=15,x=>x.entities.at(-1).device_id='other']){
  const x=fixture(),rows=x.rows(),publish=x.hass.callService;rows[0].selectedBackup=true;x.hass.callService=async(...args)=>{await publish(...args);if(x.writes.length===2)mutate(x);};const batch=x.batch({timeoutMs:25});await batch.run(rows);assert.notEqual(rows[0].status,'Backup stored');assert.equal(batch.busy,false);
 }
});
test('stop and timeout release hung HA calls with no later publications',async()=>{
 for(const stop of [false,true]){const x=fixture(),rows=x.rows();rows[0].selectedBackup=true;x.hass.callWS=()=>new Promise(()=>{});const batch=x.batch({timeoutMs:15});const run=batch.run(rows);if(stop)batch.stop();await run;assert.equal(batch.busy,false);assert.equal(x.writes.length,0);assert.notEqual(rows[0].status,'Backup stored');}
});

test('rejects numeric serials, contradictory native identifiers and numeric Cube serials',()=>{
 const r=record(),s=snapshot(r);s.serial=1234567890;assert.equal(readBackupSettings(s,{address:r.address,cubeRadio:'123456'}),null);
 for(const mutate of [x=>x.devices[0].identifiers.push(['mqtt','max_FEDCBA']),x=>x.model.info.serial_number=1234567890]){const x=fixture();mutate(x);assert.equal(x.rows()[0].canBackup,false);}
});
