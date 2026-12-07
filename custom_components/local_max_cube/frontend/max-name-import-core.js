import {validateImportName} from './max-name-backup.js?v=f6041bb343e8';
import {encodeRecoverySnapshot,recoveryReason} from './max-device-recovery.js?v=f6041bb343e8';
const normal=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLowerCase();
const list=value=>Array.isArray(value)?value:Object.values(value||{});
const effectiveName=device=>device?.name_by_user || device?.name || '';
const areaId=device=>device?.area_id ?? null;

export function buildAreaMappings(records,areas) {
  return [...new Set(records.map(r=>r.room).filter(Boolean))].map(room=>{
    const matches=list(areas).filter(a=>normal(a.name)===normal(room));
    return {room,areaId:matches.length===1?matches[0].area_id:matches.length?'':'__create__'};
  });
}
function target(record,hass,model) {
  const entries=(model.entityRegistry||[]).filter(e=>e.platform==='mqtt' && e.unique_id?.toUpperCase().startsWith(`MAX_${record.address}_`));
  const ids=[...new Set(entries.map(e=>e.device_id).filter(Boolean))];
  const device=list(model.deviceRegistry).find(d=>d.id===ids[0]);
  let reason='';
  try{validateImportName(record.name);}catch(error){reason=error.message;}
  if(!reason && !ids.length)reason='Device absent';
  if(!reason && ids.length!==1)reason='Ambiguous radio address';
  const deviceAddresses=new Set((model.entityRegistry||[]).filter(e=>e.platform==='mqtt'&&e.device_id===ids[0]).map(e=>/^max_([0-9a-f]{6})_/i.exec(e.unique_id||'')?.[1]?.toUpperCase()).filter(Boolean));
  if(!reason && deviceAddresses.size>1)reason='Ambiguous HA device: multiple radio addresses';
  if(!reason && !device)reason='Device absent from HA registry';
  if(!reason && device.disabled_by)reason='HA device disabled';
  const diagnostic=model.devices?.find(d=>d.address===record.address)?.attributes?.serial_number;
  const serial=device?.serial_number || diagnostic;
  if(!reason && serial && serial!=='unknown' && serial!==record.serial)reason='Serial number conflict';
  if(!reason && hass.user?.is_admin!==true)reason='Administrator required';
  if(!reason && hass.connected===false)reason='Home Assistant disconnected';
  return {device,entries,reason};
}
export function buildImportPreview(records,hass,model,mappings) {
  return records.map(record=>{
    const {device,entries,reason}=target(record,hass,model),mapping=mappings.find(m=>m.room===record.room);
    const current=effectiveName(device),currentAreaId=areaId(device);
    const mapped=mapping?.areaId,areaChange=!!mapped&&mapped!=='__skip__'&&(mapped==='__create__'||mapped!==currentAreaId);
    const recoveryBlock=reason==='Device absent'?recoveryReason(record,model):'';
    const canRecover=reason==='Device absent'&&!recoveryBlock&&hass.user?.is_admin===true&&hass.connected!==false;
    const canName=!reason&&current!==record.name,canArea=!reason&&!!record.room;
    return {...record,deviceId:device?.id,cubeId:model.cubeId,current,currentAreaId,
      canRecover,selectedRecovery:false,cubeRadio:model.info?.max_radio_address,cubeSerial:model.info?.serial_number,
      originalOverride:device?.name_by_user??null,
      currentArea:list(model.areas).find(a=>a.area_id===currentAreaId)?.name || '',
      entityAreaOverrides:entries.filter(e=>e.area_id).map(e=>e.entity_id),
      canName,canArea,selectedName:canName,selectedArea:canArea&&areaChange,
      status:canRecover?'Missing · recovery available':recoveryBlock?`Device absent · ${recoveryBlock}`:reason || (canName||areaChange?'Ready':'Unchanged')};
  });
}
export class NameImportBatch {
  constructor(context,changed,{timeoutMs=15000,recoveryTimeoutMs=90000,pollMs=1000}={}) {this.context=context;this.changed=changed;this.timeoutMs=timeoutMs;this.recoveryTimeoutMs=recoveryTimeoutMs;this.pollMs=pollMs;this.busy=false;}
  _guard(row) {
    if(this.stopped)throw Error('Import stopped');
    const {hass,model}=this.context();
    if(hass.user?.is_admin!==true || hass.connected===false)throw Error('Administrator access or Home Assistant connection lost');
    if(model.error || row&&model.cubeId!==row.cubeId)throw Error('Cube identity changed');
    if(row?.selectedRecovery){const reason=recoveryReason(row,model,{requireCapacity:!row.recoverySubmitted});if(reason)throw Error(reason);if(model.info.max_radio_address!==row.cubeRadio||model.info.serial_number!==row.cubeSerial)throw Error('Original Cube identity changed');}
    return {hass,model};
  }
  _finish(error,value) {
    const p=this.pending;if(!p)return;
    this.pending=null;clearTimeout(p.timer);error?p.reject(error):p.resolve(value);
  }
  check() {if(this.busy)try{this._guard(this.active);}catch(error){this.stop(error.message);}}
  stop(message='Import stopped; an already submitted change may still complete. Reload the file before retrying.') {
    this.stopped=true;this._finish(Error(message));
  }
  async _request(message,row) {
    return this._await(hass=>hass.callWS(message),row);
  }
  async _await(operation,row) {
    const {hass}=this._guard(row);
    return new Promise((resolve,reject)=>{
      const pending={resolve,reject};this.pending=pending;
      pending.timer=setTimeout(()=>{if(this.pending===pending)this._finish(Error('No HA registry response within 15 seconds. Check changes before retrying.'));},this.timeoutMs);
      try{Promise.resolve(operation(hass)).then(result=>{
        if(this.pending!==pending)return;
        try{this._guard(row);this._finish(null,result);}catch(error){this._finish(error);}
      },()=>{if(this.pending===pending)this._finish(Error('Home Assistant registry request failed. Check changes before retrying.'));});}
      catch(error){this._finish(error);}
    });
  }
  async _snapshot(row) {
    const entityRegistry=await this._request({type:'config/entity_registry/list'},row);
    const deviceRegistry=await this._request({type:'config/device_registry/list'},row);
    const areas=await this._request({type:'config/area_registry/list'},row);
    return {...this.context().model,entityRegistry,deviceRegistry,areas};
  }
  _validate(row,snapshot) {
    const {device,reason}=target(row,this.context().hass,snapshot);
    if(reason || device.id!==row.deviceId)throw Error(reason || 'Device identity changed');
    if(effectiveName(device)!==row.current || (device.name_by_user??null)!==row.originalOverride || areaId(device)!==row.currentAreaId)throw Error('Device name or area changed since preview. Reload the file.');
    return device;
  }
  _requireAbsent(row,snapshot) {
    const before=target(row,this.context().hass,snapshot);
    if(before.reason!=='Device absent')throw Error('Device appeared or identity is ambiguous. Reload the file before recovery.');
    // A registry-only device is also an existing identity, even without entities.
    if(list(snapshot.deviceRegistry).some(d=>(d.identifiers||[]).some(([domain,id])=>domain==='mqtt'&&String(id).toUpperCase()===`MAX_${row.address}`)))throw Error('Native HA device already exists. Reload and inspect its entities.');
  }
  async _recover(row,snapshot) {
    this._requireAbsent(row,snapshot);
    const debug=await this._request({type:'mqtt/device/debug_info',device_id:row.cubeId},row);
    const cubeEntities=new Set(snapshot.entityRegistry.filter(e=>e.platform==='mqtt'&&e.device_id===row.cubeId&&e.unique_id?.startsWith('max_bridge_')).map(e=>e.entity_id));
    const topics=new Set((debug?.entities||[]).filter(e=>cubeEntities.has(e.entity_id)).flatMap(e=>(e.subscriptions||[]).map(s=>s.topic)).filter(t=>t?.endsWith('/bridge/info')));
    if(topics.size!==1||!topics.has('max/bridge/info'))throw Error('Cube MQTT namespace could not be verified. Recovery was not sent.');
    snapshot=await this._snapshot(row);this._requireAbsent(row,snapshot);
    row.status='Recovering identity from backup';this.changed();
    this._guard(row);row.recoverySubmitted=true;row.canRecover=false;
    // Never replace a retained backup from the browser. The Cube validates the
    // non-retained request, preserves already loaded records, then persists its
    // accepted registry itself. A missed request cannot run later on reconnect.
    await this._await(hass=>hass.callService('mqtt','publish',{topic:`max/bridge/devices/${row.address}`,payload:encodeRecoverySnapshot(row),qos:1,retain:false}),row);
    const deadline=Date.now()+this.recoveryTimeoutMs;
    row.status='Waiting for native HA discovery';this.changed();
    while(Date.now()<deadline){
      snapshot=await this._snapshot(row);
      const result=target(row,this.context().hass,snapshot);
      if(result.reason&&!['Device absent','Device absent from HA registry'].includes(result.reason))throw Error(result.reason);
      if(result.device?.serial_number&&result.device.serial_number!=='unknown'){
        if(result.device.serial_number!==row.serial)throw Error('Recovery discovery did not confirm the backup serial number');
        row.deviceId=result.device.id;row.current=effectiveName(result.device);row.originalOverride=result.device.name_by_user??null;row.currentAreaId=areaId(result.device);row.recovered=true;
        return snapshot;
      }
      await this._await(()=>new Promise(resolve=>setTimeout(resolve,this.pollMs)),row);
    }
    throw Error('Recovery discovery was not confirmed. The submitted recovery may still complete; reload the file before retrying.');
  }
  async run(rows,mappings) {
    if(this.busy)return;
    const jobs=rows.filter(r=>!r.recoverySubmitted&&(r.selectedRecovery&&r.canRecover || r.selectedName&&r.canName || r.selectedArea&&r.canArea)).map(row=>({row,recover:row.selectedRecovery&&row.canRecover,name:row.selectedName&&(row.canName||row.selectedRecovery&&row.canRecover),area:row.selectedArea&&(row.canArea||row.selectedRecovery&&row.canRecover)}));
    if(!jobs.length)return;
    const mappingSnapshot=mappings.map(m=>({...m}));
    this.busy=true;this.stopped=false;this.message='';
    for(const {row} of jobs)row.status='Not submitted';this.changed();
    try{
      for(const job of jobs) {
        const {row}=job;this.active=row;this._guard(row);
        let snapshot=await this._snapshot(row);
        if(job.recover)snapshot=await this._recover(row,snapshot);
        this._validate(row,snapshot);
        const update={type:'config/device_registry/update',device_id:row.deviceId};
        if(job.name)update.name_by_user=row.name;
        if(job.area) {
          const mapping=mappingSnapshot.find(m=>m.room===row.room);
          if(!mapping || !mapping.areaId)throw Error('Choose an unambiguous HA area for '+row.room+'.');
          if(mapping.areaId!=='__skip__') {
            let destination=list(snapshot.areas).find(a=>a.area_id===mapping.areaId);
            if(mapping.areaId==='__create__') {
              const matches=list(snapshot.areas).filter(a=>normal(a.name)===normal(row.room));
              if(matches.length>1)throw Error('Ambiguous area name: '+row.room);
              destination=matches[0];
              if(!destination) {
                row.status='Creating area';this.changed();
                destination=await this._request({type:'config/area_registry/create',name:row.room},row);
                if(!destination?.area_id)throw Error('Area creation was not confirmed.');
              }
            }
            if(!destination)throw Error('The selected HA area no longer exists.');
            update.area_id=destination.area_id;
          }
        }
        snapshot=await this._snapshot(row);this._validate(row,snapshot);
        if(Object.keys(update).length>2) {
          if(update.area_id&&!list(snapshot.areas).some(a=>a.area_id===update.area_id))throw Error('The selected HA area no longer exists.');
          row.status='Saving HA name / area';this.changed();
          await this._request(update,row);
          const readback=await this._snapshot(row);
          const {device:saved,reason}=target(row,this.context().hass,readback);
          if(reason || saved.id!==row.deviceId)throw Error(reason || 'Device identity changed during the update. Check partial results.');
          if(!saved || job.name&&saved.name_by_user!==row.name || Object.hasOwn(update,'area_id')&&areaId(saved)!==update.area_id)throw Error('HA registry readback does not confirm the selected changes.');
        }
        row.status=row.recovered?'Recovered · radio not yet confirmed':'Confirmed';row.selectedRecovery=false;row.canRecover=false;row.selectedName=false;row.selectedArea=false;row.canName=false;row.canArea=false;this.changed();
      }
      this.message=jobs.some(j=>j.recover)?'Device identities, selected names and areas confirmed in Home Assistant. Radio reception is not yet confirmed. No pairing or radio commands were sent.':'Selected names and areas confirmed in Home Assistant. No MQTT or radio commands were sent.';
    }catch(error){if(this.active)this.active.status='Stopped / unconfirmed';this.message=error.message;}
    finally{this.busy=false;this.active=null;this.changed();}
  }
}

export {target as resolveImportTarget};

// Canonical helper messages, translated only at the presentation boundary.
export const MESSAGES = [
  "Administrator access or Home Assistant connection lost",
  "Administrator required",
  "Ambiguous HA device: multiple radio addresses",
  "Ambiguous radio address",
  "Area creation was not confirmed.",
  "Confirmed",
  "Creating area",
  "Cube MQTT namespace could not be verified. Recovery was not sent.",
  "Cube identity changed",
  "Device absent",
  "Device absent from HA registry",
  "Device appeared or identity is ambiguous. Reload the file before recovery.",
  "Device identities, selected names and areas confirmed in Home Assistant. Radio reception is not yet confirmed. No pairing or radio commands were sent.",
  "Device identity changed",
  "Device identity changed during the update. Check partial results.",
  "Device name or area changed since preview. Reload the file.",
  "HA device disabled",
  "HA registry readback does not confirm the selected changes.",
  "Home Assistant disconnected",
  "Home Assistant registry request failed. Check changes before retrying.",
  "Import stopped",
  "Import stopped; an already submitted change may still complete. Reload the file before retrying.",
  "Missing · recovery available",
  "Native HA device already exists. Reload and inspect its entities.",
  "No HA registry response within 15 seconds. Check changes before retrying.",
  "Not submitted",
  "Original Cube identity changed",
  "Ready",
  "Recovered · radio not yet confirmed",
  "Recovering identity from backup",
  "Recovery discovery did not confirm the backup serial number",
  "Recovery discovery was not confirmed. The submitted recovery may still complete; reload the file before retrying.",
  "Saving HA name / area",
  "Selected names and areas confirmed in Home Assistant. No MQTT or radio commands were sent.",
  "Serial number conflict",
  "Stopped / unconfirmed",
  "The selected HA area no longer exists.",
  "Unchanged",
  "Waiting for native HA discovery"
];
