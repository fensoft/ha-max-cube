import {MAX_BACKUP_BYTES,parseNameBackup} from './max-name-backup.js?v=c9470aed3d3d';
import {buildAreaMappings,buildImportPreview,NameImportBatch} from './max-name-import-core.js?v=c9470aed3d3d';
import {buildConfigurationPreview,SettingsImportBatch} from './max-settings-import-core.js?v=c9470aed3d3d';
import {buildBackupPreview,BackupSettingsBatch} from './max-backup-settings.js?v=c9470aed3d3d';
import {TEMPERATURES,VALVE} from './max-device-configuration.js?v=c9470aed3d3d';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const STYLE=`
 :host{display:block;color:var(--primary-text-color,#e5edf4);font:14px system-ui}*{box-sizing:border-box}
 p{line-height:1.5}.hint{font-size:12px;color:var(--secondary-text-color,#9aabbc)}.tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:14px 0}
 button,input{font:inherit;color:inherit;max-width:100%}button{border:1px solid var(--divider-color,#344251);border-radius:8px;background:var(--card-background-color,#17212d);padding:10px;cursor:pointer;min-height:40px}button:disabled{opacity:.5;cursor:default}.primary{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}
 button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color,#56b8ce);outline-offset:2px}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--divider-color,#344251);vertical-align:top;overflow-wrap:anywhere}th{font-weight:600}input[type=checkbox]{width:20px;height:20px}.address{font:12px monospace;white-space:nowrap}.warning{color:var(--warning-color,#eeae57);font-size:12px;margin-top:6px}.status{border-left:3px solid var(--primary-color,#56b8ce);padding:10px 14px}.count{font-weight:600}
 table{min-width:850px}
 .settings-import{border-top:1px solid var(--divider-color,#344251);padding-top:20px;margin-top:24px}.settings-import h3{margin:0 0 8px}.config-review{width:min(900px,calc(100vw - 32px));max-height:calc(100dvh - 40px);overflow:auto;border:1px solid var(--divider-color,#344251);border-radius:16px;padding:24px;background:var(--card-background-color,#17212d);color:var(--primary-text-color,#e5edf4)}.config-review::backdrop{background:#0009}.config-review table{min-width:0;margin:12px 0 24px}.config-review code{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;padding:8px;background:var(--secondary-background-color,#1a2734);border-radius:6px}.config-results{font-size:12px;line-height:1.7}.settings-import td{max-width:320px}.settings-import label{display:flex;align-items:center;gap:8px;white-space:nowrap}.settings-import details{font-size:12px;margin:12px 0}.config-review th,.config-review td{padding:10px 6px}
`;
export class MaxNameImport extends HTMLElement {
  constructor() {
    super();this.attachShadow({mode:'open'});this.rows=[];this.mappings=[];this.areas=[];this.generation=0;
    this.batch=new NameImportBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
    this.settingsRows=[];
    this.backupBatch=new BackupSettingsBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
    this.settingsBatch=new SettingsImportBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
  }
  update(hass,model) {
    this.hass=hass;this.model=model;this.batch.check();this.settingsBatch.check();this.backupBatch.check();
    const signature=[hass.user?.is_admin,hass.connected,model.connected,model.cubeId,...['hide_device_settings','hide_week_profiles'].map(key=>hass.states[model.rootEntities?.[key]?.entity_id]?.state)].join(':');
    if(signature!==this.signature){this.signature=signature;this.closeReview();if(this.records&&!this.settingsBatch.busy&&!this.backupBatch.busy){const old=new Map(this.settingsRows.map(r=>[r.address,r]));this.settingsRows=this.previewSettings(this.records,hass,model).map(row=>({...row,selectedConfiguration:old.get(row.address)?.selectedConfiguration||false,selectedSchedules:old.get(row.address)?.selectedSchedules||false,selectedBackup:old.get(row.address)?.selectedBackup||false}));}this.render();}
  }
  disconnectedCallback(){queueMicrotask(()=>{if(!this.isConnected)this.stop();});}
  stop(){this.generation++;this.batch.stop();this.settingsBatch.stop();this.backupBatch.stop();this.closeReview();if(this.loading){this.loading=false;this.render();}}
  async load(file) {
    if(!file||this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy)return;
    const generation=++this.generation;
    this.closeReview();this.rows=[];this.settingsRows=[];this.records=null;this.mappings=[];this.message='';this.batch.message='';this.settingsBatch.message='';this.backupBatch.message='';this.filename='';this.loading=true;this.render();
    let timer;
    try{
      if(this.hass?.user?.is_admin!==true||this.hass?.connected===false)throw Error('Connect as a Home Assistant administrator.');
      if(file.size>MAX_BACKUP_BYTES)throw Error('Choose a .max backup smaller than 1 MiB.');
      const records=parseNameBackup(await file.arrayBuffer(),{includeSettings:true});if(generation!==this.generation)return;
      const [entityRegistry,deviceRegistry,areas]=await Promise.race([
        Promise.all(['entity','device','area'].map(kind=>this.hass.callWS({type:`config/${kind}_registry/list`}))),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No HA registry response within 15 seconds.')),15000);})
      ]);
      if(generation!==this.generation)return;
      if(this.hass?.user?.is_admin!==true||this.hass?.connected===false)throw Error('Connect as a Home Assistant administrator.');
      this.previewModel={...this.model,entityRegistry,deviceRegistry,areas};
      this.areas=areas;this.mappings=buildAreaMappings(records,areas);
      this.rows=buildImportPreview(records,this.hass,this.previewModel,this.mappings);this.filename=file.name;
      this.records=records;this.settingsRows=this.previewSettings(records,this.hass,this.previewModel);
      this.message=this.rows.length?'':'This backup contains no named devices.';
    }catch(error){if(generation===this.generation)this.message=error.message;}
    finally{clearTimeout(timer);if(generation===this.generation){this.loading=false;this.render();}}
  }
  destination(row) {
    const id=this.mappings.find(m=>m.room===row.room)?.areaId;
    if(!row.room||id==='__skip__')return 'Keep current area';
    if(!id)return 'Choose an area';
    if(id==='__create__')return 'Create: '+row.room;
    return this.areas.find(a=>a.area_id===id)?.name || 'Area unavailable';
  }
  closeReview(){this.review?.close();this.review?.remove();this.review=null;}
  previewSettings(records,hass,model){
    const backups=new Map(buildBackupPreview(records,hass,model).map(row=>[row.address,row]));
    return buildConfigurationPreview(records,hass,model).map(row=>{const b=backups.get(row.address);return {...row,canBackup:!!b?.canBackup,reasonBackup:b?.reasonBackup||'',backupCount:b?.backupCount||0,cubeRadio:b?.cubeRadio,cubeSerial:b?.cubeSerial,selectedBackup:false};});
  }
  configurationPreview(admin,busy){
    const rows=this.settingsRows.filter(row=>row.settings),warnings=[...new Set(rows.flatMap(row=>row.warnings||[]))];
    const selected=rows.filter(row=>row.selectedConfiguration&&row.canConfiguration||row.selectedSchedules&&row.canSchedules).length;
    const backups=rows.filter(row=>row.selectedBackup&&row.canBackup).length;
    return `<section class="settings-import"><h3>Device configuration and schedules</h3>
    <p class="hint"><strong>Store backup values</strong> saves the available fields in retained MQTT, including incomplete wall thermostat records. Missing values stay unknown. The panel labels these values Imported backup; confirmed device values take precedence. Storage sends no radio commands. Enable broker disk persistence to survive broker restarts.</p>
    <p class="hint"><strong>Send to device</strong> is a separate operation: complete blocks/days are reviewed, then sent one at a time with radio acknowledgement and reported-value checks. Display mode, vacation dates and clock settings are absent from this backup format.</p>
    ${!rows.length?'<p class="hint">This backup contains no thermostat configuration records.</p>':`<div class="scroll" tabindex="0" aria-label="Configuration import preview"><table><caption class="hint">Select archive storage separately from physical device changes. Unknown live serials can use archive storage; known conflicts are blocked. Turn off the corresponding Hide setting for physical changes.</caption><thead><tr><th>Backup device</th><th>Store backup values</th><th>Send advanced settings to device</th><th>Send weekly schedules to device</th><th>Status</th></tr></thead><tbody>${rows.map(row=>{const index=this.settingsRows.indexOf(row);return `<tr><td><strong>${esc(row.displayName||row.name)}</strong><div class="address">${esc(row.address)}</div></td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="backup" aria-label="Store backup values for ${esc(row.address)}" ${row.selectedBackup?'checked':''} ${!admin||busy||!row.canBackup?'disabled':''}>${row.backupCount} values / days</label>${row.reasonBackup?'<div class="hint">'+esc(row.reasonBackup)+'</div>':''}</td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="configuration" aria-label="Restore settings for ${esc(row.address)}" ${row.selectedConfiguration?'checked':''} ${!admin||busy||!row.canConfiguration?'disabled':''}>${row.configurationJobs.length} changed blocks</label>${row.reasonConfiguration?'<div class="hint">'+esc(row.reasonConfiguration)+'</div>':''}</td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="schedules" aria-label="Restore schedules for ${esc(row.address)}" ${row.selectedSchedules?'checked':''} ${!admin||busy||!row.canSchedules?'disabled':''}>${row.scheduleJobs.length} changed days</label>${row.reasonSchedules?'<div class="hint">'+esc(row.reasonSchedules)+'</div>':''}</td><td>${esc(row.status||'Not selected')}</td></tr>`;}).join('')}</tbody></table></div><div class="tools"><button class="primary" data-backup-review ${!admin||busy||!backups?'disabled':''}>Review backup storage (${backups})</button><button data-config-review ${!admin||busy||!selected?'disabled':''}>Review configuration restore (${selected})</button></div>`}
    ${warnings.length?`<details><summary>Backup limitations (${warnings.length})</summary><ul>${warnings.map(w=>'<li>'+esc(w)+'</li>').join('')}</ul></details>`:''}
    ${this.backupBatch.message?'<p class="status" role="status">'+esc(this.backupBatch.message)+'</p>':''}
    ${this.settingsBatch.message?'<p class="status" role="status">'+esc(this.settingsBatch.message)+'</p>':''}
    ${this.settingsBatch.results?.length?'<ol class="config-results">'+this.settingsBatch.results.map(r=>'<li>'+esc((r.name||r.address)+' / '+(r.label||r.key)+' / '+r.status)+'</li>').join('')+'</ol>':''}</section>`;
  }
  reviewBackupStorage(){
    if(this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy||!this.isConnected||this.hass?.user?.is_admin!==true)return;
    const selected=this.settingsRows.filter(row=>row.selectedBackup&&row.canBackup);
    const fresh=this.previewSettings(this.records||[],this.hass,this.model),rows=[];
    for(const old of selected){const row=fresh.find(r=>r.address===old.address);if(!row?.canBackup||row.cubeId!==old.cubeId||row.deviceId!==old.deviceId||row.cubeRadio!==old.cubeRadio){this.message='Backup target changed. Reload the file before storing.';this.render();return;}row.selectedBackup=true;rows.push(row);}
    if(!rows.length)return;
    this.closeReview();const dialog=this.review=document.createElement('dialog');dialog.className='config-review';dialog.setAttribute('aria-label','Review backup storage');
    const labels=Object.fromEntries([...TEMPERATURES,...VALVE].map(f=>[f[0],f[1]]));
    dialog.innerHTML=`<h2>Store imported backup values?</h2><p>Save the available settings for ${rows.length} devices in retained MQTT. This does not change the thermostats. Values will be marked Imported backup, not radio-confirmed. Omitted fields remain unknown; confirmed reports take precedence.</p>${rows.map(row=>'<h3>'+esc(row.displayName||row.name)+' / '+esc(row.address)+'</h3><p class="hint">Backup serial: '+esc(row.serial)+'</p><table><thead><tr><th>Backup setting</th><th>Store</th></tr></thead><tbody>'+Object.entries({...row.settings.temperatures,...row.settings.valve}).map(([key,value])=>'<tr><td>'+esc(labels[key]||key)+'</td><td>'+esc(value)+'</td></tr>').join('')+'</tbody></table><p class="hint">Weekly profiles: '+esc(Object.keys(row.settings.week_profiles||{}).join(', ')||'None')+'</p>').join('')}<p class="hint">Broker disk persistence must be enabled. Stop prevents remaining writes; an already submitted MQTT publication may still complete.</p><div class="tools"><button data-backup-cancel>Cancel</button><button class="primary" data-backup-save>Store ${rows.length} reviewed backups</button></div>`;
    dialog.querySelector('[data-backup-cancel]').onclick=()=>this.closeReview();dialog.addEventListener('cancel',e=>{e.preventDefault();this.closeReview();});
    dialog.querySelector('[data-backup-save]').onclick=()=>{if(this.review!==dialog||!this.isConnected||this.hass?.user?.is_admin!==true||this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy)return;this.settingsRows=fresh;this.closeReview();this.backupBatch.run(rows);};
    this.shadowRoot.append(dialog);dialog.showModal();dialog.querySelector('[data-backup-cancel]').focus();
  }
  reviewConfiguration(){
    if(this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy||!this.isConnected||this.hass?.user?.is_admin!==true)return;
    const chosen=this.settingsRows.filter(row=>row.selectedConfiguration||row.selectedSchedules);
    const fresh=this.previewSettings(this.records||[],this.hass,this.model),matched=new Map(fresh.map(row=>[row.address,row]));
    const rows=[];
    for(const old of chosen){const row=matched.get(old.address);if(!row||old.selectedConfiguration&&!row.canConfiguration||old.selectedSchedules&&!row.canSchedules){this.message='A selected configuration is no longer available. Reload the file and inspect its status.';this.render();return;}Object.assign(row,{selectedConfiguration:old.selectedConfiguration,selectedSchedules:old.selectedSchedules});rows.push(row);}
    const jobs=rows.flatMap(row=>[...(row.selectedConfiguration?row.configurationJobs:[]),...(row.selectedSchedules?row.scheduleJobs:[])].map(job=>({...job,displayName:row.displayName||row.name})));
    if(!jobs.length)return;
    this.closeReview();const dialog=this.review=document.createElement('dialog');dialog.className='config-review';dialog.setAttribute('aria-label','Review configuration restore');
    dialog.innerHTML=`<h2>Restore device configuration?</h2><p>${jobs.length} configuration blocks / days on ${rows.length} devices. These commands change the physical devices. Missing values are never filled with defaults; wall-thermostat fields absent from the file can only use an already confirmed complete device configuration.</p>${jobs.map(job=>{const fields=job.key==='config_temperatures'?TEMPERATURES:job.key==='config_valve'?VALVE:null,before=typeof job.base==='string'?job.base.split(','):[],after=job.payload.split(',');return '<h3>'+esc(job.displayName)+' · '+esc(job.address)+' · '+esc(job.label)+'</h3>'+(fields?'<table><thead><tr><th>Setting</th><th>Current</th><th>Restore</th></tr></thead><tbody>'+fields.map((field,i)=>'<tr><td>'+esc(field[1])+(field[5]?' · '+esc(field[5]):'')+'</td><td>'+esc(before[i]??'Unknown')+'</td><td><strong>'+esc(after[i])+'</strong></td></tr>').join('')+'</tbody></table>':'<p class="hint">Current</p><code>'+esc(job.base||'Unknown')+'</code><p class="hint">Restore</p><code>'+esc(job.payload)+'</code>');}).join('')}<p class="hint">Each request waits for the matching radio acknowledgement and reported value. Sleeping devices or radio credit limits can delay the batch. Stopping prevents remaining commands; an already submitted command may still complete.</p><div class="tools"><button data-config-cancel>Cancel</button><button class="primary" data-config-send>Send ${jobs.length} reviewed changes</button></div>`;
    dialog.querySelector('[data-config-cancel]').onclick=()=>this.closeReview();dialog.addEventListener('cancel',e=>{e.preventDefault();this.closeReview();});
    dialog.querySelector('[data-config-send]').onclick=()=>{if(this.review!==dialog||!this.isConnected||this.hass?.user?.is_admin!==true||this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy)return;this.settingsRows=fresh.map(row=>rows.find(r=>r.address===row.address)||row);this.closeReview();this.settingsBatch.run(this.settingsRows);};
    this.shadowRoot.append(dialog);dialog.showModal();dialog.querySelector('[data-config-cancel]').focus();
  }
  render() {
    const focused=this.shadowRoot.activeElement;
    const focusKey=focused?.dataset.row!==undefined?{row:focused.dataset.row,field:focused.dataset.field}:null;
    const focusMapping=focused?.dataset.mapping;
    const configFocus=focused?.dataset.configRow!==undefined?{row:focused.dataset.configRow,field:focused.dataset.configField}:null;
    const scrollLeft=this.shadowRoot.querySelector('.scroll')?.scrollLeft||0;
    const admin=this.hass?.user?.is_admin===true,connected=this.hass?.connected!==false;
    const selected=this.rows.filter(r=>r.selectedRecovery&&r.canRecover||r.selectedName&&r.canName||r.selectedArea&&r.canArea).length,busy=this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy;
    const ambiguous=this.rows.some(r=>r.selectedArea&&!this.mappings.find(m=>m.room===r.room)?.areaId);
    this.shadowRoot.innerHTML=`<style>${STYLE}select{font:inherit;color:inherit;background:var(--card-background-color,#17212d);border:1px solid var(--divider-color,#344251);border-radius:8px;padding:9px;max-width:100%}.mapping{display:flex;gap:12px;align-items:center;justify-content:space-between;margin:10px 0;flex-wrap:wrap}</style>
      <p>Import names, areas, advanced configuration and weekly schedules from a MAX! home automation backup.</p>
      <p class="hint">The file stays local. Name/area changes and configuration restore have separate controls. Missing identities can be recovered explicitly through MQTT. Configuration is opt-in and reviewed before any radio command is sent.</p>
      <p class="hint">After applying, reload the file to import another field or retry a stopped device.</p>
      ${!admin?'<p role="status">Imports require an administrator.</p>':`<label for="backup">Choose a .max backup</label><div class="tools"><input id="backup" type="file" accept=".max" ${busy||this.loading?'disabled':''}></div>`}
      ${this.filename?`<p class="count">${esc(this.filename)} · ${this.rows.length} devices · ${selected} selected</p>`:''}
      ${this.mappings.length?`<h3>Backup rooms → Home Assistant areas</h3><p class="hint">Reuse an existing area, create the backup room, or keep current assignments. Areas are created only when needed for selected devices.</p>${this.mappings.map((m,i)=>`<label class="mapping"><span>${esc(m.room)}</span><select data-mapping="${i}" aria-label="HA area for ${esc(m.room)}" ${busy?'disabled':''}><option value="" ${!m.areaId?'selected':''}>Choose an area…</option><option value="__skip__" ${m.areaId==='__skip__'?'selected':''}>Keep current area</option>${this.areas.map(a=>`<option value="${esc(a.area_id)}" ${m.areaId===a.area_id?'selected':''}>${esc(a.name)}</option>`).join('')}<option value="__create__" ${m.areaId==='__create__'?'selected':''}>Create: ${esc(m.room)}</option></select></label>`).join('')}`:''}
      ${this.rows.length?`<div class="scroll" tabindex="0" aria-label="Import preview"><table><caption class="hint">Match by radio address. Select names and areas independently before applying.</caption><thead><tr><th scope="col">Recover missing</th><th scope="col">Name</th><th scope="col">Area</th><th scope="col">Backup device</th><th scope="col">Name before → after</th><th scope="col">Area before → after</th><th scope="col">Status</th></tr></thead><tbody>${this.rows.map((r,i)=>`<tr><td>${r.canRecover?`<input type="checkbox" data-row="${i}" data-field="recover" aria-label="Recover device ${esc(r.address)}" ${r.selectedRecovery?'checked':''} ${!admin||busy?'disabled':''}>`:r.recovered?'Recovered':'—'}</td><td><input type="checkbox" data-row="${i}" data-field="name" aria-label="Import name for ${esc(r.address)}" ${r.selectedName?'checked':''} ${!admin||busy||!(r.canName||r.selectedRecovery&&r.canRecover)?'disabled':''}></td><td><input type="checkbox" data-row="${i}" data-field="area" aria-label="Import area for ${esc(r.address)}" ${r.selectedArea?'checked':''} ${!admin||busy||!(r.canArea||r.room&&r.selectedRecovery&&r.canRecover)?'disabled':''}></td><td>${esc(r.room)||'No room'}<div class="address">${esc(r.address)}</div><div class="hint">${esc(r.serial)}</div></td><td>${esc(r.current||'Unknown')} → <strong>${esc(r.name)}</strong></td><td>${esc(r.currentArea||r.currentAreaId||'No area')} → <strong>${esc(this.destination(r))}</strong>${r.entityAreaOverrides.length?'<div class="warning">Some entities have their own area override; those are kept.</div>':''}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table></div>
      <div class="tools"><button class="primary" data-apply ${!admin||!connected||busy||!selected||ambiguous?'disabled':''}>Apply ${selected} selected devices</button><button data-stop ${busy?'':'disabled'}>Stop remaining devices</button><button data-clear ${busy?'disabled':''}>Discard preview</button></div>`:''}
      ${this.filename?this.configurationPreview(admin,busy):''}
      ${!connected?'<p class="warning">Connect Home Assistant before applying changes.</p>':''}
      ${ambiguous?'<p class="warning">Choose a destination for each selected backup room.</p>':''}
      <div role="status" aria-live="polite">${this.message||this.batch.message?`<p class="status">${esc(this.message||this.batch.message)}</p>`:''}${this.loading?'<p>Reading backup and HA registries…</p>':''}</div>`;
    this.shadowRoot.querySelector('input[type=file]')?.addEventListener('change',e=>this.load(e.target.files?.[0]));
    this.shadowRoot.querySelectorAll('[data-row]').forEach(input=>input.addEventListener('change',()=>{const row=this.rows[Number(input.dataset.row)];if(input.dataset.field==='recover'){row.selectedRecovery=input.checked;row.selectedName=input.checked;const mapped=this.mappings.find(m=>m.room===row.room)?.areaId;row.selectedArea=input.checked&&!!row.room&&!!mapped&&mapped!=='__skip__';}else row[input.dataset.field==='name'?'selectedName':'selectedArea']=input.checked;this.render();}));
    this.shadowRoot.querySelectorAll('[data-mapping]').forEach(select=>select.addEventListener('change',()=>{
      const mapping=this.mappings[Number(select.dataset.mapping)];mapping.areaId=select.value;
      for(const row of this.rows.filter(r=>r.room===mapping.room))row.selectedArea=(row.canArea||row.selectedRecovery&&row.canRecover)&&!!select.value&&select.value!=='__skip__'&&select.value!==row.currentAreaId;
      this.render();
    }));
    this.shadowRoot.querySelector('[data-apply]')?.addEventListener('click',()=>{if(this.settingsBatch.busy||this.backupBatch.busy)return;this.message='';this.batch.run(this.rows,this.mappings);});
    this.shadowRoot.querySelectorAll('[data-config-row]').forEach(input=>input.addEventListener('change',()=>{this.settingsRows[Number(input.dataset.configRow)][input.dataset.configField==='configuration'?'selectedConfiguration':input.dataset.configField==='backup'?'selectedBackup':'selectedSchedules']=input.checked;this.render();}));
    this.shadowRoot.querySelector('[data-config-review]')?.addEventListener('click',()=>this.reviewConfiguration());
    this.shadowRoot.querySelector('[data-backup-review]')?.addEventListener('click',()=>this.reviewBackupStorage());
    this.shadowRoot.querySelector('[data-stop]')?.addEventListener('click',()=>this.stop());
    this.shadowRoot.querySelector('[data-clear]')?.addEventListener('click',()=>{this.stop();this.rows=[];this.settingsRows=[];this.records=null;this.mappings=[];this.filename='';this.message='';this.batch.message='';this.settingsBatch.message='';this.backupBatch.message='';this.render();});
    const scroll=this.shadowRoot.querySelector('.scroll');if(scroll)scroll.scrollLeft=scrollLeft;
    if(focusKey)this.shadowRoot.querySelector(`[data-row="${focusKey.row}"][data-field="${focusKey.field}"]`)?.focus({preventScroll:true});
    if(focusMapping!==undefined)this.shadowRoot.querySelector(`[data-mapping="${focusMapping}"]`)?.focus({preventScroll:true});
    if(configFocus)this.shadowRoot.querySelector(`[data-config-row="${configFocus.row}"][data-config-field="${configFocus.field}"]`)?.focus({preventScroll:true});
  }
}
if(!customElements.get('max-name-import-vc9470aed3d3d'))customElements.define('max-name-import-vc9470aed3d3d',MaxNameImport);
