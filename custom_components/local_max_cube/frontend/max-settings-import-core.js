import {TEMPERATURES,VALVE,configurationPayload} from './max-device-configuration.js?v=59a8d670dae9';
import {resolveImportTarget} from './max-name-import-core.js?v=59a8d670dae9';
import {DAYS as days,canonicalizeDay} from './max-schedule-profile.js?v=59a8d670dae9';
const failures=new Set(['rejected','timeout','queue_full','invalid','configuration_unknown','busy','queue_expired','identity_unavailable','clock_unset']);
const waiting=new Set(['pending','sent','waiting_credits']);
const fields=kind=>kind==='temperature'?TEMPERATURES:VALVE;
const copy=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
function profile(value){
  try{return canonicalizeDay(value);}catch(_){return null;}
}
function configuration(attrs,key,kind){
  const block=attrs?.[key];if(typeof block!=='string'||!block)return null;
  if(block.split(',').length!==fields(kind).length)return null;
  const values=Object.fromEntries(fields(kind).map(([k],i)=>[k,block.split(',')[i]]));
  try{return configurationPayload(kind,values);}catch(_){return null;}
}
function current(job,hass,model){const d=model.devices?.find(d=>d.address===job.address);return job.kind==='schedule'?profile(hass.states[job.entityId]?.state):configuration(d?.attributes,job.key,job.kind);}
function guard(record,hass,model,key,pinned){
  const resolved=resolveImportTarget(record,hass,model);let reason=resolved.reason;
  const d=model.devices?.find(d=>d.address===record.address),a=d?.attributes||{};
  if(!reason&&(model.error||!model.connected||!model.cubeId||model.cubeCount>1))reason='A connected unambiguous Cube is required';
  const serials=[resolved.device?.serial_number,a.serial_number].filter(s=>s&&s!=='unknown');
  if(!reason&&(!serials.length||serials.some(s=>s!==record.serial)))reason=serials.length?'Serial number conflict':'Known serial number required';
  if(!reason&&(![1,2,3].includes(record.kind)||Number(a.device_type)!==record.kind))reason='Device type conflict or unknown device type';
  if(!reason&&pinned&&(model.cubeId!==pinned.cubeId||resolved.device?.id!==pinned.deviceId))reason='Cube or device identity changed';
  const hide=key?.startsWith('week_profile_')?'hide_week_profiles':'hide_device_settings';
  if(!reason&&hass.states[model.rootEntities?.[hide]?.entity_id]?.state!=='off')reason=key?.startsWith('week_profile_')?'Schedule controls are hidden':'Advanced settings are hidden';
  const matches=resolved.entries.filter(e=>e.unique_id?.toUpperCase()===`MAX_${record.address}_${key}`.toUpperCase());
  const entry=matches[0],state=hass.states[entry?.entity_id];
  if(!reason&&(matches.length!==1||entry.disabled_by||!entry.entity_id.startsWith('text.')||!state||state.state==='unavailable'))reason='Relevant text entity is unavailable or disabled';
  if(!reason&&pinned&&(entry.entity_id!==pinned.entityId||entry.unique_id!==pinned.uniqueId))reason='Target entity identity changed';
  if(!reason&&!Number.isInteger(a.command_sequence))reason='Integer command sequence telemetry required';
  return {reason,d,entry,attributes:a};
}
export function buildConfigurationPreview(records,hass,model){
  return records.map(record=>{
    const resolved=resolveImportTarget(record,hass,model),d=model.devices?.find(d=>d.address===record.address);
    const row={...record,displayName:resolved.device?.name_by_user||resolved.device?.name||record.name,cubeId:model.cubeId,deviceId:resolved.device?.id,configurationJobs:[],scheduleJobs:[],canConfiguration:false,canSchedules:false,selectedConfiguration:false,selectedSchedules:false,reasonConfiguration:'No changed complete configuration blocks',reasonSchedules:'No changed complete schedule days',warnings:record.settings?.warnings||[],status:'Not selected'};
    const add=(key,kind,payload,label)=>{
      const checked=guard(record,hass,model,key);if(checked.reason)throw Error(checked.reason);
      if(waiting.has(checked.attributes.command_status))throw Error('A radio command is already pending');
      const job={address:record.address,serial:record.serial,kind,cubeId:row.cubeId,deviceId:row.deviceId,key,entityId:checked.entry.entity_id,uniqueId:checked.entry.unique_id,label,payload};
      job.base=current(job,hass,model);if(job.base===payload)return;
      (kind==='schedule'?row.scheduleJobs:row.configurationJobs).push(job);
    };
    const configReasons=[],scheduleReasons=[];
    for(const [section,key,kind,label] of [['temperatures','config_temperatures','temperature','Temperature settings'],['valve','config_valve','valve','Valve settings']]){
      const values=record.settings?.[section];if(!values||!Object.keys(values).length)continue;
      try{
        let merged=values;const missing=fields(kind).map(([k])=>k).filter(k=>values[k]===undefined);
        if(missing.length){
          const base=record.kind===3&&kind==='temperature'?configuration(d?.attributes,key,kind):null;
          if(!base)throw Error('Incomplete '+label.toLowerCase()+': missing '+missing.join(', ')+'; confirmed full configuration required');
          merged={...Object.fromEntries(fields(kind).map(([k],i)=>[k,base.split(',')[i]])),...values};
        }
        add(key,kind,configurationPayload(kind,merged),label);
      }catch(error){configReasons.push(error.message);}
    }
    for(const day of days){const value=record.settings?.week_profiles?.[day];if(value===undefined)continue;try{const payload=profile(value);if(!payload)throw Error('Invalid complete schedule: '+day);add('week_profile_'+day,'schedule',payload,day);}catch(error){scheduleReasons.push(error.message);}}
    row.canConfiguration=!!row.configurationJobs.length;row.canSchedules=!!row.scheduleJobs.length;
    row.reasonConfiguration=configReasons.join('; ')||(row.canConfiguration?'':row.reasonConfiguration);row.reasonSchedules=scheduleReasons.join('; ')||(row.canSchedules?'':row.reasonSchedules);
    return row;
  });
}
export class SettingsImportBatch{
  constructor(context,changed, {admissionMs=30000,timeoutMs=7200000}={}){this.context=context;this.changed=changed;this.admissionMs=admissionMs;this.timeoutMs=timeoutMs;this.busy=false;this.pending=null;this.results=[];this.message='';}
  _guard(row,job,allowPending=false){
    if(this.stopped)throw Error('Import stopped; an already submitted change may still complete');
    if(row.address!==job.address||row.serial!==job.serial)throw Error('Backup device identity changed');
    const {hass,model}=this.context(),result=guard(row,hass,model,job.key,job);
    if(result.reason)throw Error(result.reason);
    if(!allowPending&&waiting.has(result.attributes.command_status))throw Error('A radio command is already pending');
    return {...result,hass,model};
  }
  _finish(error){const p=this.pending;if(!p)return;this.pending=null;clearTimeout(p.timer);clearTimeout(p.admissionTimer);error?p.reject(error):p.resolve();}
  stop(message='Import stopped; an already submitted change may still complete. Check reported values before retrying.'){this.stopped=true;this.message=message;this._finish(Error(message));this.waitingRequest?.reject(Error(message));this.changed();}
  check(){
    if(!this.busy||!this.active)return;
    try{
      const {row,job}=this.active,{attributes:a,hass,model}=this._guard(row,job,!!this.pending),p=this.pending;if(!p)return;
      if(a.command_status!==p.attributes.command_status&&failures.has(a.command_status))throw Error('Radio request failed: '+a.command_status);
      if(a.command_sequence===p.sequence)return;
      if(a.command_sequence!==((p.sequence+1)&0xffff))throw Error('Concurrent command sequence changed; import stopped');
      clearTimeout(p.admissionTimer);
      const expected=job.kind==='schedule'?'week_profile':job.key;
      if(a.command!==expected)throw Error('Another command replaced this transfer');
      const status=job.kind==='schedule'?a.week_profile_status?.[job.key.slice(13)]:a.command_status;
      if(failures.has(status))throw Error('Radio transfer failed: '+status);
      p.result.status=a.command_status==='waiting_credits'?'Waiting for radio credits':a.command_status==='sent'?'Sending':'Queued';
      if(a.command_status==='acknowledged'&&status==='acknowledged'&&current(job,hass,model)===job.payload)this._finish();
      this.changed();
    }catch(error){this.stop(error.message);}
  }
  async _request(hass,message){
    return new Promise((resolve,reject)=>{
      const request={reject};this.waitingRequest=request;
      const timer=setTimeout(()=>request.reject(Error('Home Assistant registry response timed out')),this.admissionMs);
      const clean=()=>{clearTimeout(timer);if(this.waitingRequest===request)this.waitingRequest=null;};
      request.reject=error=>{clean();reject(error);};
      try{Promise.resolve(hass.callWS(message)).then(value=>{clean();resolve(value);},error=>{clean();reject(error);});}
      catch(error){clean();reject(error);}
    });
  }
  async _snapshot(row,job){
    const {hass,model}=this._guard(row,job);
    const entityRegistry=await this._request(hass,{type:'config/entity_registry/list'});
    this._guard(row,job);
    const deviceRegistry=await this._request(hass,{type:'config/device_registry/list'});
    this._guard(row,job);
    const checked=guard(row,this.context().hass,{...this.context().model,entityRegistry,deviceRegistry},job.key,job);
    if(checked.reason)throw Error(checked.reason);
    return model;
  }
  async run(rows){
    if(this.busy)return;
    const jobs=rows.flatMap(row=>[...(row.selectedConfiguration&&row.canConfiguration?row.configurationJobs:[]),...(row.selectedSchedules&&row.canSchedules?row.scheduleJobs:[])].map(job=>({row,job:copy(job)})));
    if(!jobs.length)return;
    this.busy=true;this.stopped=false;this.message='';this.results=jobs.map(({row,job})=>({...job,name:row.displayName,status:'Not submitted'}));this.changed();
    try{
      for(let i=0;i<jobs.length;i++){
        const {row,job}=jobs[i],result=this.results[i];this.active={row,job};
        await this._snapshot(row,job);
        const {hass,model,attributes}=this._guard(row,job);
        if(current(job,hass,model)!==job.base)throw Error('Reported base changed since preview; reload and review '+job.label);
        const completion=new Promise((resolve,reject)=>{
          this.pending={row,job,result,resolve,reject,sequence:attributes.command_sequence,attributes};
          this.pending.timer=setTimeout(()=>this._finish(Error('Radio acknowledgement and matching reported value were not confirmed. Check before retrying.')),this.timeoutMs);
          this.pending.admissionTimer=setTimeout(()=>this._finish(Error('No fresh command sequence received. Check before retrying.')),this.admissionMs);
        });
        completion.catch(()=>{});result.status='Queued';row.status='Waiting for radio confirmation';this.changed();
        const submitted=this.pending;
        const failed=error=>{if(this.pending===submitted)this._finish(Error('Home Assistant could not submit the configuration: '+error.message));};
        try{Promise.resolve(hass.callService('text','set_value',{entity_id:job.entityId,value:job.payload})).catch(failed);}catch(error){failed(error);}
        this.check();await completion;
        result.status='Confirmed';
        const remaining=this.results.filter(r=>r.address===job.address&&r.status!=='Confirmed');
        if(!remaining.some(r=>r.kind!=='schedule'))row.selectedConfiguration=false;
        if(!remaining.some(r=>r.kind==='schedule'))row.selectedSchedules=false;
        row.status=remaining.length?'Partly confirmed':'Confirmed';this.changed();
      }
      this.message='Selected settings and schedules confirmed by radio acknowledgement and reported values.';
    }catch(error){const r=this.results.find(r=>!['Confirmed','Not submitted'].includes(r.status));if(r)r.status='Stopped / unconfirmed';if(this.active)this.active.row.status='Stopped / unconfirmed';this.message=error.message;}
    finally{this.busy=false;this.active=null;this._finish(Error('Import ended'));this.changed();}
  }
}

// Canonical helper messages, translated only at the presentation boundary.
export const MESSAGES = [
  "A connected unambiguous Cube is required",
  "A radio command is already pending",
  "Advanced settings are hidden",
  "Another command replaced this transfer",
  "Backup device identity changed",
  "Concurrent command sequence changed; import stopped",
  "Confirmed",
  "Cube or device identity changed",
  "Device type conflict or unknown device type",
  "Home Assistant registry response timed out",
  "Import ended",
  "Import stopped; an already submitted change may still complete",
  "Import stopped; an already submitted change may still complete. Check reported values before retrying.",
  "Integer command sequence telemetry required",
  "Known serial number required",
  "No changed complete configuration blocks",
  "No changed complete schedule days",
  "No fresh command sequence received. Check before retrying.",
  "Not selected",
  "Not submitted",
  "Partly confirmed",
  "Queued",
  "Radio acknowledgement and matching reported value were not confirmed. Check before retrying.",
  "Relevant text entity is unavailable or disabled",
  "Schedule controls are hidden",
  "Selected settings and schedules confirmed by radio acknowledgement and reported values.",
  "Sending",
  "Serial number conflict",
  "Stopped / unconfirmed",
  "Target entity identity changed",
  "Temperature settings",
  "Valve settings",
  "Waiting for radio confirmation",
  "Waiting for radio credits"
];
