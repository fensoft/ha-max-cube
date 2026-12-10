import {Localizer} from './max-localize.js?v=ebb2210ca524';
import {MAX_BACKUP_BYTES,parseNameBackup,localizeBackupMessage} from './max-name-backup.js?v=ebb2210ca524';
import {buildAreaMappings,buildImportPreview,NameImportBatch} from './max-name-import-core.js?v=ebb2210ca524';
import {buildConfigurationPreview,SettingsImportBatch} from './max-settings-import-core.js?v=ebb2210ca524';
import {buildBackupPreview,BackupSettingsBatch} from './max-backup-settings.js?v=ebb2210ca524';
import {TEMPERATURES,VALVE} from './max-device-configuration.js?v=ebb2210ca524';
import {configurationBackupGuide} from './backup-guide.js?v=ebb2210ca524';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const STYLE=`
 :host{display:block;color:var(--primary-text-color,#e5edf4);font:14px system-ui}*{box-sizing:border-box}
 p{line-height:1.5}.hint{font-size:12px;color:var(--secondary-text-color,#9aabbc)}.tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:14px 0}
 button,input{font:inherit;color:inherit;max-width:100%}button{border:1px solid var(--divider-color,#344251);border-radius:8px;background:var(--card-background-color,#17212d);padding:10px;cursor:pointer;min-height:40px}button:disabled{opacity:.5;cursor:default}.primary{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}
 button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color,#56b8ce);outline-offset:2px}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:start;padding:10px 8px;border-bottom:1px solid var(--divider-color,#344251);vertical-align:top;overflow-wrap:anywhere}th{font-weight:600}input[type=checkbox]{width:20px;height:20px}.address{font:12px monospace;white-space:nowrap;direction:ltr;unicode-bidi:isolate}.warning{color:var(--warning-color,#eeae57);font-size:12px;margin-top:6px}.status{border-inline-start:3px solid var(--primary-color,#56b8ce);padding:10px 14px}.count{font-weight:600}
 table{min-width:850px}
 .settings-import{border-top:1px solid var(--divider-color,#344251);padding-top:20px;margin-top:24px}.settings-import h3{margin:0 0 8px}.config-review{width:min(900px,calc(100vw - 32px));max-height:calc(100dvh - 40px);overflow:auto;border:1px solid var(--divider-color,#344251);border-radius:16px;padding:24px;background:var(--card-background-color,#17212d);color:var(--primary-text-color,#e5edf4)}.config-review::backdrop{background:#0009}.config-review table{min-width:0;margin:12px 0 24px}.config-review code{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;padding:8px;background:var(--secondary-background-color,#1a2734);border-radius:6px}.config-results{font-size:12px;line-height:1.7}.settings-import td{max-width:320px}.settings-import label{display:flex;align-items:center;gap:8px;white-space:nowrap}.settings-import details{font-size:12px;margin:12px 0}.config-review th,.config-review td{padding:10px 6px}
`;
export class MaxNameImport extends HTMLElement {
  constructor() {
    super();this.attachShadow({mode:'open'});this.content=document.createElement('div');this.backupGuide=document.createElement('div');this.backupGuide.innerHTML=configurationBackupGuide();this.shadowRoot.append(this.backupGuide,this.content);this._ownsLocalizer=true;this.localizer=new Localizer();this.rows=[];this.mappings=[];this.areas=[];this.generation=0;
    this.batch=new NameImportBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
    this.settingsRows=[];
    this.backupBatch=new BackupSettingsBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
    this.settingsBatch=new SettingsImportBatch(()=>({hass:this.hass,model:this.model}),()=>this.render());
  }
  get localizer(){return this._localizer;}
  set localizer(value){
    if(value===this._localizer)return;
    if(this._localizer)this._ownsLocalizer=false;
    this._unsubscribe?.();this._localizer=value||new Localizer();
    this._subscribeLocalizer();
    if(this.batch)this._languageChanged();
  }
  _subscribeLocalizer(){this._unsubscribe?.();this._unsubscribe=this.localizer.subscribe(()=>this._languageChanged());}
  _languageChanged(){this.lang=this.localizer.language;this.dir=this.localizer.direction;this.render();this._renderReview?.();}
  t(message,values){return this.localizer.t(message,values);}
  html(message,values){return this.localizer.html(message,values);}
  messageHtml(message){return esc(localizeBackupMessage(message,this.localizer.t));}
  connectedCallback(){this._subscribeLocalizer();}
  update(hass,model) {
    if(this._ownsLocalizer)this.localizer.setLanguage(hass.locale?.language||hass.language||'en');
    this.lang=this.localizer.language;this.dir=this.localizer.direction;
    this.hass=hass;this.model=model;this.batch.check();this.settingsBatch.check();this.backupBatch.check();
    const signature=[hass.user?.is_admin,hass.connected,model.connected,model.cubeId,...['hide_device_settings','hide_week_profiles'].map(key=>hass.states[model.rootEntities?.[key]?.entity_id]?.state)].join(':');
    if(signature!==this.signature){this.signature=signature;this.closeReview();if(this.records&&!this.settingsBatch.busy&&!this.backupBatch.busy){const old=new Map(this.settingsRows.map(r=>[r.address,r]));this.settingsRows=this.previewSettings(this.records,hass,model).map(row=>({...row,selectedConfiguration:old.get(row.address)?.selectedConfiguration||false,selectedSchedules:old.get(row.address)?.selectedSchedules||false,selectedBackup:old.get(row.address)?.selectedBackup||false}));}this.render();}
  }
  disconnectedCallback(){queueMicrotask(()=>{if(!this.isConnected){this._unsubscribe?.();this.stop();}});}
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
    if(!row.room||id==='__skip__')return this.t('Keep current area');
    if(!id)return this.t('Choose an area');
    if(id==='__create__')return this.t('Create: {room}',{room:row.room});
    return this.areas.find(a=>a.area_id===id)?.name || this.t('Area unavailable');
  }
  closeReview(){this._renderReview=null;this.review?.close();this.review?.remove();this.review=null;}
  previewSettings(records,hass,model){
    const backups=new Map(buildBackupPreview(records,hass,model).map(row=>[row.address,row]));
    return buildConfigurationPreview(records,hass,model).map(row=>{const b=backups.get(row.address);return {...row,canBackup:!!b?.canBackup,reasonBackup:b?.reasonBackup||'',backupCount:b?.backupCount||0,cubeRadio:b?.cubeRadio,cubeSerial:b?.cubeSerial,selectedBackup:false};});
  }
  configurationPreview(admin,busy){
    const rows=this.settingsRows.filter(row=>row.settings),warnings=[...new Set(rows.flatMap(row=>row.warnings||[]))];
    const selected=rows.filter(row=>row.selectedConfiguration&&row.canConfiguration||row.selectedSchedules&&row.canSchedules).length;
    const backups=rows.filter(row=>row.selectedBackup&&row.canBackup).length;
    return `<section class="settings-import"><h3>${this.html("Device configuration and schedules")}</h3>
    <p class="hint">${this.html("Store backup values saves the available fields in retained MQTT, including incomplete wall thermostat records. Missing values stay unknown. The panel labels these values Imported backup; confirmed device values take precedence. Storage sends no radio commands. Enable broker disk persistence to survive broker restarts.")}</p>
    <p class="hint">${this.html("Send to device is a separate operation: complete blocks/days are reviewed, then sent one at a time with radio acknowledgement and reported-value checks. Display mode, vacation dates and clock settings are absent from this backup format.")}</p>
    ${!rows.length?`<p class="hint">${this.html("This backup contains no thermostat configuration records.")}</p>`:`<div class="scroll" tabindex="0" aria-label="${this.html("Configuration import preview")}"><table><caption class="hint">${this.html("Select archive storage separately from physical device changes. Unknown live serials can use archive storage; known conflicts are blocked. Turn off the corresponding Hide setting for physical changes.")}</caption><thead><tr><th>${this.html("Backup device")}</th><th>${this.html("Store backup values")}</th><th>${this.html("Send advanced settings to device")}</th><th>${this.html("Send weekly schedules to device")}</th><th>${this.html("Status")}</th></tr></thead><tbody>${rows.map(row=>{const index=this.settingsRows.indexOf(row);return `<tr><td><strong>${esc(row.displayName||row.name)}</strong><div class="address">${esc(row.address)}</div></td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="backup" aria-label="${this.html("Store backup values for {address}",{address:row.address})}" ${row.selectedBackup?'checked':''} ${!admin||busy||!row.canBackup?'disabled':''}>${this.html('{count} values / days',{count:row.backupCount})}</label>${row.reasonBackup?`<div class="hint">`+this.messageHtml(row.reasonBackup)+`</div>`:''}</td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="configuration" aria-label="${this.html("Restore settings for {address}",{address:row.address})}" ${row.selectedConfiguration?'checked':''} ${!admin||busy||!row.canConfiguration?'disabled':''}>${this.html('{count} changed blocks',{count:row.configurationJobs.length})}</label>${row.reasonConfiguration?`<div class="hint">`+this.messageHtml(row.reasonConfiguration)+`</div>`:''}</td><td><label><input type="checkbox" data-config-row="${index}" data-config-field="schedules" aria-label="${this.html("Restore schedules for {address}",{address:row.address})}" ${row.selectedSchedules?'checked':''} ${!admin||busy||!row.canSchedules?'disabled':''}>${this.html('{count} changed days',{count:row.scheduleJobs.length})}</label>${row.reasonSchedules?`<div class="hint">`+this.messageHtml(row.reasonSchedules)+`</div>`:''}</td><td>${this.messageHtml(row.status||'Not selected')}</td></tr>`;}).join('')}</tbody></table></div><div class="tools"><button class="primary" data-backup-review ${!admin||busy||!backups?'disabled':''}>${this.html('Review backup storage ({count})',{count:backups})}</button><button data-config-review ${!admin||busy||!selected?'disabled':''}>${this.html('Review configuration restore ({count})',{count:selected})}</button></div>`}
    ${warnings.length?`<details><summary>${this.html('Backup limitations ({count})',{count:warnings.length})}</summary><ul>${warnings.map(w=>`<li>`+this.messageHtml(w)+`</li>`).join('')}</ul></details>`:''}
    ${this.backupBatch.message?`<p class="status" role="status">`+this.messageHtml(this.backupBatch.message)+`</p>`:''}
    ${this.settingsBatch.message?`<p class="status" role="status">`+this.messageHtml(this.settingsBatch.message)+`</p>`:''}
    ${this.settingsBatch.results?.length?`<ol class="config-results">`+this.settingsBatch.results.map(r=>`<li>`+esc(r.name||r.address)+' / '+esc(this.t(r.label||r.key))+' / '+this.messageHtml(r.status)+`</li>`).join('')+`</ol>`:''}</section>`;
  }
  reviewBackupStorage(){
    if(this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy||!this.isConnected||this.hass?.user?.is_admin!==true)return;
    const selected=this.settingsRows.filter(row=>row.selectedBackup&&row.canBackup);
    const fresh=this.previewSettings(this.records||[],this.hass,this.model),rows=[];
    for(const old of selected){const row=fresh.find(r=>r.address===old.address);if(!row?.canBackup||row.cubeId!==old.cubeId||row.deviceId!==old.deviceId||row.cubeRadio!==old.cubeRadio){this.message='Backup target changed. Reload the file before storing.';this.render();return;}row.selectedBackup=true;rows.push(row);}
    if(!rows.length)return;
    this.closeReview();const dialog=this.review=document.createElement('dialog');dialog.className='config-review';dialog.setAttribute('aria-label',this.t('Review backup storage'));
    const labels=Object.fromEntries([...TEMPERATURES,...VALVE].map(f=>[f[0],f[1]]));
    const renderReview=()=>{const focusedAttribute=dialog.querySelector(':focus')?.getAttributeNames().find(name=>name.startsWith('data-'));dialog.setAttribute('aria-label',this.t(dialog.dataset.reviewKind));dialog.innerHTML=`<h2>${this.html("Store imported backup values?")}</h2><p>${this.html('Save the available settings for {count} devices in retained MQTT. This does not change the thermostats. Values will be marked Imported backup, not radio-confirmed. Omitted fields remain unknown; confirmed reports take precedence.',{count:rows.length})}</p>${rows.map(row=>`<h3>`+esc(row.displayName||row.name)+' / '+esc(row.address)+`</h3><p class="hint">${this.html('Backup serial: {serial}',{serial:row.serial})}`+`</p><table><thead><tr><th>${this.html("Backup setting")}</th><th>${this.html("Store")}</th></tr></thead><tbody>`+Object.entries({...row.settings.temperatures,...row.settings.valve}).map(([key,value])=>`<tr><td>`+esc(this.t(labels[key]||key))+`</td><td>`+esc(typeof value==='string'&&['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].includes(value)?this.t(value):value)+`</td></tr>`).join('')+`</tbody></table><p class="hint">${this.html('Weekly profiles: {days}',{days:Object.keys(row.settings.week_profiles||{}).map(day=>this.t(day)).join(', ')||this.t('None')})}`+`</p>`).join('')}<p class="hint">${this.html("Broker disk persistence must be enabled. Stop prevents remaining writes; an already submitted MQTT publication may still complete.")}</p><div class="tools"><button data-backup-cancel>${this.html("Cancel")}</button><button class="primary" data-backup-save>${this.html('Store {count} reviewed backups',{count:rows.length})}</button></div>`;
    dialog.querySelector('[data-backup-cancel]').onclick=()=>this.closeReview();dialog.oncancel=e=>{e.preventDefault();this.closeReview();};
    dialog.querySelector('[data-backup-save]').onclick=()=>{if(this.review!==dialog||!this.isConnected||this.hass?.user?.is_admin!==true||this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy)return;this.settingsRows=fresh;this.closeReview();this.backupBatch.run(rows);};
    if(focusedAttribute)dialog.querySelector(`[${focusedAttribute}]`)?.focus({preventScroll:true});
    };dialog.dataset.reviewKind='Review backup storage';this._renderReview=renderReview;renderReview();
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
    this.closeReview();const dialog=this.review=document.createElement('dialog');dialog.className='config-review';dialog.setAttribute('aria-label',this.t('Review configuration restore'));
    const renderReview=()=>{const focusedAttribute=dialog.querySelector(':focus')?.getAttributeNames().find(name=>name.startsWith('data-'));dialog.setAttribute('aria-label',this.t(dialog.dataset.reviewKind));dialog.innerHTML=`<h2>${this.html("Restore device configuration?")}</h2><p>${this.html('{count} configuration blocks / days on {devices} devices. These commands change the physical devices. Missing values are never filled with defaults; wall-thermostat fields absent from the file can only use an already confirmed complete device configuration.',{count:jobs.length,devices:rows.length})}</p>${jobs.map(job=>{const fields=job.key==='config_temperatures'?TEMPERATURES:job.key==='config_valve'?VALVE:null,before=typeof job.base==='string'?job.base.split(','):[],after=job.payload.split(',');return `<h3>`+esc(job.displayName)+' · '+esc(job.address)+' · '+esc(this.t(job.label))+`</h3>`+(fields?`<table><thead><tr><th>${this.html("Setting")}</th><th>${this.html("Current")}</th><th>${this.html("Restore")}</th></tr></thead><tbody>`+fields.map((field,i)=>`<tr><td>`+esc(this.t(field[1]))+(field[5]?' · '+esc(this.t(field[5])):'')+`</td><td>`+(before[i]===undefined?this.html('Unknown'):esc(before[i]))+`</td><td><strong>`+esc(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].includes(after[i])?this.t(after[i]):after[i])+`</strong></td></tr>`).join('')+`</tbody></table>`:`<p class="hint">${this.html("Current")}</p><code>`+(job.base?esc(job.base):this.html('Unknown'))+`</code><p class="hint">${this.html("Restore")}</p><code>`+esc(job.payload)+`</code>`);}).join('')}<p class="hint">${this.html("Each request waits for the matching radio acknowledgement and reported value. Sleeping devices or radio credit limits can delay the batch. Stopping prevents remaining commands; an already submitted command may still complete.")}</p><div class="tools"><button data-config-cancel>${this.html("Cancel")}</button><button class="primary" data-config-send>${this.html('Send {count} reviewed changes',{count:jobs.length})}</button></div>`;
    dialog.querySelector('[data-config-cancel]').onclick=()=>this.closeReview();dialog.oncancel=e=>{e.preventDefault();this.closeReview();};
    dialog.querySelector('[data-config-send]').onclick=()=>{if(this.review!==dialog||!this.isConnected||this.hass?.user?.is_admin!==true||this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy)return;this.settingsRows=fresh.map(row=>rows.find(r=>r.address===row.address)||row);this.closeReview();this.settingsBatch.run(this.settingsRows);};
    if(focusedAttribute)dialog.querySelector(`[${focusedAttribute}]`)?.focus({preventScroll:true});
    };dialog.dataset.reviewKind='Review configuration restore';this._renderReview=renderReview;renderReview();
    this.shadowRoot.append(dialog);dialog.showModal();dialog.querySelector('[data-config-cancel]').focus();
  }
  render() {
    for(const node of this.backupGuide.querySelectorAll('[data-i18n]')){const value=this.t(node.dataset.i18n);if(node.textContent!==value)node.textContent=value;}
    const focused=this.shadowRoot.activeElement;
    const focusKey=focused?.dataset.row!==undefined?{row:focused.dataset.row,field:focused.dataset.field}:null;
    const focusMapping=focused?.dataset.mapping;
    const configFocus=focused?.dataset.configRow!==undefined?{row:focused.dataset.configRow,field:focused.dataset.configField}:null;
    const scrollLeft=this.shadowRoot.querySelector('.scroll')?.scrollLeft||0;
    const admin=this.hass?.user?.is_admin===true,connected=this.hass?.connected!==false;
    const selected=this.rows.filter(r=>r.selectedRecovery&&r.canRecover||r.selectedName&&r.canName||r.selectedArea&&r.canArea).length,busy=this.batch.busy||this.settingsBatch.busy||this.backupBatch.busy;
    const ambiguous=this.rows.some(r=>r.selectedArea&&!this.mappings.find(m=>m.room===r.room)?.areaId);
    this.content.innerHTML=`<style>${STYLE}select{font:inherit;color:inherit;background:var(--card-background-color,#17212d);border:1px solid var(--divider-color,#344251);border-radius:8px;padding:9px;max-width:100%}.mapping{display:flex;gap:12px;align-items:center;justify-content:space-between;margin:10px 0;flex-wrap:wrap}</style>
      <p>${this.html("Import names, areas, advanced configuration and weekly schedules from a MAX! home automation backup.")}</p>
      <p class="hint">${this.html("The file stays local. Name/area changes and configuration restore have separate controls. Missing identities can be recovered explicitly through MQTT. Configuration is opt-in and reviewed before any radio command is sent.")}</p>
      <p class="hint">${this.html("After applying, reload the file to import another field or retry a stopped device.")}</p>
      ${!admin?`<p role="status">${this.html("Imports require an administrator.")}</p>`:`<label for="backup">${this.html("Choose a .max backup")}</label><div class="tools"><input id="backup" type="file" accept=".max" ${busy||this.loading?'disabled':''}></div>`}
      ${this.filename?`<p class="count">${this.html('{filename} · {count} devices · {selected} selected',{filename:this.filename,count:this.rows.length,selected})}</p>`:''}
      ${this.mappings.length?`<h3>${this.html("Backup rooms → Home Assistant areas")}</h3><p class="hint">${this.html("Reuse an existing area, create the backup room, or keep current assignments. Areas are created only when needed for selected devices.")}</p>${this.mappings.map((m,i)=>`<label class="mapping"><span>${esc(m.room)}</span><select data-mapping="${i}" aria-label="${this.html("HA area for {room}",{room:m.room})}" ${busy?'disabled':''}><option value="" ${!m.areaId?'selected':''}>${this.html("Choose an area…")}</option><option value="__skip__" ${m.areaId==='__skip__'?'selected':''}>${this.html("Keep current area")}</option>${this.areas.map(a=>`<option value="${esc(a.area_id)}" ${m.areaId===a.area_id?'selected':''}>${esc(a.name)}</option>`).join('')}<option value="__create__" ${m.areaId==='__create__'?'selected':''}>${this.html('Create: {room}',{room:m.room})}</option></select></label>`).join('')}`:''}
      ${this.rows.length?`<div class="scroll" tabindex="0" aria-label="${this.html("Import preview")}"><table><caption class="hint">${this.html("Match by radio address. Select names and areas independently before applying.")}</caption><thead><tr><th scope="col">${this.html("Recover missing")}</th><th scope="col">${this.html("Name")}</th><th scope="col">${this.html("Area")}</th><th scope="col">${this.html("Backup device")}</th><th scope="col">${this.html("Name before → after")}</th><th scope="col">${this.html("Area before → after")}</th><th scope="col">${this.html("Status")}</th></tr></thead><tbody>${this.rows.map((r,i)=>`<tr><td>${r.canRecover?`<input type="checkbox" data-row="${i}" data-field="recover" aria-label="${this.html("Recover device {address}",{address:r.address})}" ${r.selectedRecovery?'checked':''} ${!admin||busy?'disabled':''}>`:r.recovered?this.html('Recovered'):'—'}</td><td><input type="checkbox" data-row="${i}" data-field="name" aria-label="${this.html("Import name for {address}",{address:r.address})}" ${r.selectedName?'checked':''} ${!admin||busy||!(r.canName||r.selectedRecovery&&r.canRecover)?'disabled':''}></td><td><input type="checkbox" data-row="${i}" data-field="area" aria-label="${this.html("Import area for {address}",{address:r.address})}" ${r.selectedArea?'checked':''} ${!admin||busy||!(r.canArea||r.room&&r.selectedRecovery&&r.canRecover)?'disabled':''}></td><td>${(r.room?esc(r.room):this.html('No room'))}<div class="address">${esc(r.address)}</div><div class="hint">${esc(r.serial)}</div></td><td>${(r.current?esc(r.current):this.html('Unknown'))} → <strong>${esc(r.name)}</strong></td><td>${(r.currentArea||r.currentAreaId?esc(r.currentArea||r.currentAreaId):this.html('No area'))} → <strong>${esc(this.destination(r))}</strong>${r.entityAreaOverrides.length?`<div class="warning">${this.html("Some entities have their own area override; those are kept.")}</div>`:''}</td><td>${this.messageHtml(r.status)}</td></tr>`).join('')}</tbody></table></div>
      <div class="tools"><button class="primary" data-apply ${!admin||!connected||busy||!selected||ambiguous?'disabled':''}>${this.html('Apply {count} selected devices',{count:selected})}</button><button data-stop ${busy?'':'disabled'}>${this.html("Stop remaining devices")}</button><button data-clear ${busy?'disabled':''}>${this.html("Discard preview")}</button></div>`:''}
      ${this.filename?this.configurationPreview(admin,busy):''}
      ${!connected?`<p class="warning">${this.html("Connect Home Assistant before applying changes.")}</p>`:''}
      ${ambiguous?`<p class="warning">${this.html("Choose a destination for each selected backup room.")}</p>`:''}
      <div role="status" aria-live="polite">${this.message||this.batch.message?`<p class="status">${this.messageHtml(this.message||this.batch.message)}</p>`:''}${this.loading?`<p>${this.html("Reading backup and HA registries…")}</p>`:''}</div>`;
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
if(!customElements.get('max-name-import-vebb2210ca524'))customElements.define('max-name-import-vebb2210ca524',MaxNameImport);

export const MESSAGES = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "Temperature settings",
  "Valve settings",
  "Connect as a Home Assistant administrator.",
  "No HA registry response within 15 seconds.",
  "This backup contains no named devices.",
  "Backup target changed. Reload the file before storing.",
  "A selected configuration is no longer available. Reload the file and inspect its status."
];
