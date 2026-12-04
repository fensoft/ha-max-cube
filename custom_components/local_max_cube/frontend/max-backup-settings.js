import {TEMPERATURES,VALVE} from './max-device-configuration.js?v=8e2f3445c139';
import {resolveImportTarget} from './max-name-import-core.js?v=8e2f3445c139';
import {DAYS as days,canonicalizeDay} from './max-schedule-profile.js?v=8e2f3445c139';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const list=value=>Array.isArray(value)?value:Object.values(value||{});
const radio=value=>typeof value==='string'&&/^[0-9A-F]{6}$/.test(value)&&!['000000','FFFFFF'].includes(value);
const serialNumber=value=>typeof value==='string'&&/^[A-Z0-9]{10}$/.test(value);
const known=value=>value!==undefined&&value!==null&&value!==''&&String(value).toLowerCase()!=='unknown';
const profile=canonicalizeDay;
function settings(input){
  if(!object(input))throw Error('Backup settings are absent');
  const result={},values={},week_profiles={};
  for(const [section,fields] of [['temperatures',TEMPERATURES],['valve',VALVE]]){
    const source=input[section];if(source===undefined)continue;if(!object(source))throw Error('Invalid backup settings block');
    const block={};
    for(const [key,,min,max,step,,,options] of fields){
      if(!Object.hasOwn(source,key))continue;const value=source[key];
      if(options?!options.includes(value):typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||Math.abs(value/step-Math.round(value/step))>1e-6)throw Error('Invalid backup field: '+key);
      block[key]=value;values[key]=value;
    }
    if(Object.keys(block).length)result[section]=block;
  }
  const t=result.temperatures||{};
  if(t.min_temp!==undefined&&t.max_temp!==undefined&&t.min_temp>t.max_temp)throw Error('Invalid backup temperature limits');
  for(const key of ['comfort_temp','eco_temp','window_open_temp'])if(t[key]!==undefined&&(t.min_temp!==undefined&&t[key]<t.min_temp||t.max_temp!==undefined&&t[key]>t.max_temp))throw Error('Invalid backup temperature limits');
  if(input.week_profiles!==undefined){if(!object(input.week_profiles))throw Error('Invalid backup schedules');for(const day of days)if(Object.hasOwn(input.week_profiles,day))week_profiles[day]=profile(input.week_profiles[day]);}
  result.week_profiles=week_profiles;
  return {settings:result,values,week_profiles,count:Object.keys(values).length+Object.keys(week_profiles).length};
}
/** Validated backup values only. This never signifies radio-confirmed configuration. */
export function readBackupSettings(snapshot,{address,serial,kind,cubeRadio}={}){
  try{
    if(!object(snapshot)||snapshot.schema!==1||snapshot.source!=='max_backup'||snapshot.state!=='Imported backup'||!radio(address)||!radio(cubeRadio)||snapshot.address!==address||snapshot.cube_radio_address!==cubeRadio||!serialNumber(snapshot.serial)||![1,2,3].includes(snapshot.kind)||known(serial)&&snapshot.serial!==serial||known(kind)&&snapshot.kind!==Number(kind))return null;
    const parsed=settings(snapshot.settings);if(!parsed.count)return null;
    return {values:parsed.values,week_profiles:parsed.week_profiles,serial:snapshot.serial,kind:snapshot.kind};
  }catch(_){return null;}
}
function guard(record,hass,model,pinned){
  const {device,reason}=resolveImportTarget(record,hass,model);if(reason)throw Error(reason);
  const info=model.info||{},cubeRadio=info.max_radio_address;
  if(model.error||!model.connected||model.cubeCount!==1||!model.cubeId)throw Error('One connected unambiguous Cube is required');
  if(info.identity_valid!==true||info.identity_conflict||info.identity_scan_pending||!radio(cubeRadio)||cubeRadio===record.address||!serialNumber(info.serial_number))throw Error('Original Cube identity must be verified');
  if(!radio(record.address)||!serialNumber(record.serial)||![1,2,3].includes(record.kind))throw Error('Unsupported backup device identity');
  if(record.sourceCube!==undefined&&record.sourceCube!==cubeRadio)throw Error('Backup source Cube identity conflict');
  if(!(device.identifiers||[]).some(([domain,id])=>domain==='mqtt'&&id===`max_${record.address}`)||(device.identifiers||[]).some(([domain,id])=>domain==='mqtt'&&/^max_[0-9a-f]{6}$/i.test(id)&&id!==`max_${record.address}`))throw Error('Native MQTT device identity is required');
  // Both independent sources must agree when known. Unknown live metadata is safe
  // for archiving because this path never sends a thermostat command.
  const attrs=model.devices?.find(d=>d.address===record.address)?.attributes||{};
  if([device.serial_number,attrs.serial_number].some(s=>known(s)&&s!==record.serial))throw Error('Serial number conflict');
  if(known(attrs.device_type)&&Number(attrs.device_type)!==record.kind)throw Error('Device type conflict');
  if(pinned&&(model.cubeId!==pinned.cubeId||cubeRadio!==pinned.cubeRadio||device.id!==pinned.deviceId||info.serial_number!==pinned.cubeSerial))throw Error('Cube or device identity changed');
  return {device,cubeRadio,cubeSerial:info.serial_number};
}
export function buildBackupPreview(records,hass,model){
  return records.map(record=>{
    let checked={},reasonBackup='',backupCount=0;
    try{checked=guard(record,hass,model);backupCount=settings(record.settings).count;if(!backupCount)throw Error('No supported backup settings');}catch(error){reasonBackup=error.message;}
    return {...record,canBackup:!reasonBackup,reasonBackup,selectedBackup:false,cubeId:model.cubeId,cubeRadio:checked.cubeRadio??model.info?.max_radio_address,cubeSerial:checked.cubeSerial??model.info?.serial_number,deviceId:checked.device?.id,status:'Not selected',backupCount};
  });
}
export class BackupSettingsBatch{
  constructor(context,changed,{timeoutMs=30000,pollMs=500}={}){this.context=context;this.changed=changed;this.timeoutMs=timeoutMs;this.pollMs=pollMs;this.busy=false;this.message='';}
  _guard(){if(this.stopped)throw Error('Backup storage stopped');const {hass,model}=this.context();guard(this.active.record,hass,model,this.active.pin);return {hass,model};}
  check(){if(this.busy)try{this._guard();}catch(error){this.stop(error.message);}}
  stop(message='Backup storage stopped; submitted retained data may remain. Check before retrying.'){this.stopped=true;this.message=message;this.pending?.reject(Error(message));}
  _await(operation){
    const {hass}=this._guard(),remaining=this.deadline-Date.now();if(remaining<=0)return Promise.reject(Error('Backup storage timed out; HA readback was not confirmed'));
    return new Promise((resolve,reject)=>{
      let settled=false;const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);this.pending=null;error?reject(error):resolve(value);};
      const timer=setTimeout(()=>finish(Error('Backup storage timed out; HA readback was not confirmed')),remaining);
      this.pending={reject:error=>finish(error)};
      try{Promise.resolve(operation(hass)).then(value=>{try{this._guard();finish(null,value);}catch(error){finish(error);}},error=>finish(error));}catch(error){finish(error);}
    });
  }
  async _snapshot(){
    const entityRegistry=await this._await(h=>h.callWS({type:'config/entity_registry/list'}));
    const deviceRegistry=await this._await(h=>h.callWS({type:'config/device_registry/list'}));
    const {hass,model}=this._guard(),snapshot={...model,entityRegistry,deviceRegistry};guard(this.active.record,hass,snapshot,this.active.pin);return snapshot;
  }
  async _namespace(snapshot){
    const debug=await this._await(h=>h.callWS({type:'mqtt/device/debug_info',device_id:this.active.pin.cubeId}));
    const entities=new Set(snapshot.entityRegistry.filter(e=>e.platform==='mqtt'&&e.device_id===this.active.pin.cubeId&&e.unique_id?.startsWith('max_bridge_')).map(e=>e.entity_id));
    const topics=new Set((debug?.entities||[]).filter(e=>entities.has(e.entity_id)).flatMap(e=>(e.subscriptions||[]).map(s=>s.topic)).filter(t=>t?.endsWith('/bridge/info')));
    if(topics.size!==1||!topics.has('max/bridge/info'))throw Error('Cube MQTT namespace could not be verified');
  }
  async _publish(topic,payload){
    const snapshot=await this._snapshot();await this._namespace(snapshot);this._guard();
    this.active.row.backupSubmitted=true;
    await this._await(h=>h.callService('mqtt','publish',{topic,payload:JSON.stringify(payload),qos:1,retain:true}));
  }
  async run(rows){
    if(this.busy)return;
    const jobs=rows.filter(r=>r.selectedBackup&&r.canBackup&&!r.backupSubmitted).map(row=>({row,record:structuredClone(row),pin:{cubeId:row.cubeId,cubeRadio:row.cubeRadio,cubeSerial:row.cubeSerial,deviceId:row.deviceId}}));if(!jobs.length)return;
    this.busy=true;this.stopped=false;this.message='';
    try{
      for(const job of jobs){
        this.active=job;this.deadline=Date.now()+this.timeoutMs;this._guard();
        const {row,record,pin}=job,parsed=settings(record.settings),topic=`max/backup/${pin.cubeRadio}/${record.address}`;
        if(!parsed.count)throw Error('No supported backup settings');
        const payload={schema:1,source:'max_backup',state:'Imported backup',cube_radio_address:pin.cubeRadio,address:record.address,serial:record.serial,kind:record.kind,settings:parsed.settings};
        const expected=readBackupSettings(payload,{address:record.address,serial:record.serial,kind:record.kind,cubeRadio:pin.cubeRadio});
        row.status='Storing backup';this.changed();await this._publish(topic,payload);
        await this._publish(`homeassistant/sensor/max_${pin.cubeRadio}_${record.address}_backup/config`,{uniq_id:`max_${record.address}_backup_configuration`,name:'Imported Configuration Backup',stat_t:topic,json_attr_t:topic,val_tpl:'{{ value_json.state }}',entity_category:'diagnostic',dev:{ids:[`max_${record.address}`]}});
        row.status='Waiting for backup readback';this.changed();
        while(true){
          const snapshot=await this._snapshot(),{hass}=this._guard();
          const matches=snapshot.entityRegistry.filter(e=>e.platform==='mqtt'&&e.unique_id===`max_${record.address}_backup_configuration`);
          if(matches.length===1&&matches[0].device_id===pin.deviceId&&!matches[0].disabled_by&&matches[0].entity_id?.startsWith('sensor.')){
            const state=hass.states[matches[0].entity_id],saved=state?.state==='Imported backup'?readBackupSettings({...state.attributes,state:state.state},{address:record.address,serial:record.serial,kind:record.kind,cubeRadio:pin.cubeRadio}):null;
            if(saved&&JSON.stringify(saved)===JSON.stringify(expected))break;
          }
          await this._await(()=>new Promise(resolve=>setTimeout(resolve,this.pollMs)));
        }
        row.status='Backup stored';row.selectedBackup=false;row.canBackup=false;this.changed();
      }
      this.message='Selected backups stored and confirmed in Home Assistant. Values remain imported backup data; no radio commands were sent.';
    }catch(error){if(this.active)this.active.row.status=this.active.row.backupSubmitted?'Partly submitted / unconfirmed':'Stopped / unconfirmed';this.message=error.message;}
    finally{this.busy=false;this.active=null;this.changed();}
  }
}

// Canonical helper messages, translated only at the presentation boundary.
export const MESSAGES = [
  "Backup settings are absent",
  "Backup source Cube identity conflict",
  "Backup storage stopped",
  "Backup storage stopped; submitted retained data may remain. Check before retrying.",
  "Backup storage timed out; HA readback was not confirmed",
  "Backup stored",
  "Cube MQTT namespace could not be verified",
  "Cube or device identity changed",
  "Device type conflict",
  "Invalid backup schedules",
  "Invalid backup settings block",
  "Invalid backup temperature limits",
  "Native MQTT device identity is required",
  "No supported backup settings",
  "Not selected",
  "One connected unambiguous Cube is required",
  "Original Cube identity must be verified",
  "Partly submitted / unconfirmed",
  "Selected backups stored and confirmed in Home Assistant. Values remain imported backup data; no radio commands were sent.",
  "Serial number conflict",
  "Stopped / unconfirmed",
  "Storing backup",
  "Unsupported backup device identity",
  "Waiting for backup readback"
];
