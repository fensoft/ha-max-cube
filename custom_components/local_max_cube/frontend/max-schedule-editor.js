import {Localizer,escapeHtml} from './max-localize.js?v=25c0988f1954';
/* Visual editor for the Cube's existing MQTT text entities. No radio writes until Save. */
import {DAYS,parseDay,encodeDay,validateDay} from './max-schedule-profile.js?v=25c0988f1954';
export {DAYS,parseDay,encodeDay,validateDay};
const clone = (value) => value && value.map((slot) => ({...slot}));
const escape = escapeHtml;
const time = (minute) => `${String(Math.floor(minute / 60)).padStart(2,'0')}:${String(minute % 60).padStart(2,'0')}`;

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const CSS = `
 :host{display:block;container-type:inline-size;color:var(--primary-text-color,#e5edf4);font:14px system-ui}*{box-sizing:border-box}
 h3{margin:18px 0 8px;font-size:18px}p{line-height:1.5}.muted{color:var(--secondary-text-color,#9aabbc);font-size:12px}.head,.tools,.period,.buttons{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.head{justify-content:space-between}.tools{margin:12px 0}
 button,input,select{font:inherit;color:inherit;border:1px solid var(--divider-color,#344251);border-radius:8px;background:var(--card-background-color,#17212d);padding:9px;min-height:40px}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--primary-color,#56b8ce);outline-offset:2px}.primary{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}
 .week{margin:20px 0}.day{display:grid;grid-template-columns:48px minmax(0,1fr);align-items:center;gap:8px;margin:9px 0}.day>button{padding:7px 3px}.selected{outline:2px solid var(--primary-color,#56b8ce)}.bar{direction:ltr;position:relative;display:flex;height:44px;border-radius:9px;background:var(--secondary-background-color,#1a2936)}.segment{border:0;border-radius:0;min-width:0;padding:0;overflow:hidden;color:#fff;text-shadow:0 1px 2px #000;min-height:44px;font-size:12px}.segment:first-child{border-radius:9px 0 0 9px}.segment:last-of-type{border-radius:0 9px 9px 0}.segment[aria-pressed=true]{box-shadow:inset 0 0 0 3px #fff}.handle{position:absolute;top:0;bottom:0;width:24px;min-height:44px;transform:translateX(-50%);padding:0;border:0;border-radius:0;background:transparent;touch-action:none;cursor:ew-resize;z-index:2}.handle:after{content:'';display:block;width:4px;height:30px;margin:auto;background:white;border-radius:3px;box-shadow:0 0 2px #000}.now{position:absolute;top:-4px;bottom:-4px;border-left:2px dashed var(--primary-text-color,#fff);pointer-events:none;z-index:3}.unknown{padding:10px;font-size:12px;color:var(--secondary-text-color,#9aabbc)}.axis{display:flex;justify-content:space-between;margin-inline-start:56px;font-size:11px;color:var(--secondary-text-color,#9aabbc)}
 .panel{padding:14px;border:1px solid var(--divider-color,#344251);border-radius:12px;margin:12px 0;background:var(--secondary-background-color,#1a2936)}.period{margin:10px 0}.period label{display:flex;gap:7px;align-items:center}.period input[type=number]{width:82px}.period input[type=time]{width:118px}.status{padding:8px 0;overflow-wrap:anywhere}.review{border-color:var(--warning-color,#efb25e)}input[type=checkbox]{min-height:20px;width:20px;accent-color:var(--primary-color,#56b8ce)}label.check{display:flex;align-items:center;gap:8px;margin:9px 0}.error{color:var(--error-color,#ed8585)}.success{color:var(--success-color,#65c3a5)}
 @container(max-width:450px){.day{grid-template-columns:40px minmax(0,1fr);gap:5px}.axis{margin-inline-start:45px}.segment{font-size:10px}.period{align-items:flex-start;flex-direction:column}.tools button{flex:1}.head{align-items:flex-start}}
`;
// Preserve in-progress input text and disclosure state during a catalog redraw.
const captureLocaleUi=root=>root?[...root.querySelectorAll('input,select,textarea,details')].map(el=>({value:el.value,checked:el.checked,open:el.open,focused:root.activeElement===el,start:el.selectionStart,end:el.selectionEnd})):[];
const restoreLocaleUi=(root,state)=>root&&[...root.querySelectorAll('input,select,textarea,details')].forEach((el,i)=>{const saved=state[i];if(!saved)return;if(saved.value!==undefined)el.value=saved.value;if(saved.checked!==undefined)el.checked=saved.checked;if(saved.open!==undefined)el.open=saved.open;if(saved.focused){el.focus();if(saved.start!==null&&saved.start!==undefined)try{el.setSelectionRange(saved.start,saved.end);}catch{}}});
export class MaxScheduleEditor extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:'open'});this._localizer=new Localizer(); this.drafts = new Map(); this.results = []; this.day = DAYS[(new Date().getDay()+6)%7]; this.period = 0;
  }
  get localizer(){return this._localizer;}
  set localizer(value){this._externalLocalizer=!!value;if(value===this._localizer)return;this._unsubscribe?.();this._localizer=value||new Localizer();this._subscribeLocale();}
  get t(){return this.localizer.t;}
  get message(){return this._message&&typeof this._message==='object'?this.t(this._message.message,this._message.values):this.t(this._message||'');}
  set message(value){this._message=value;}
  error(message,values={}){return Object.assign(Error(this.t(message,values)),{i18n:{message,values}});}
  _subscribeLocale(){this._unsubscribe?.();this._unsubscribe=this.localizer.subscribe(()=>{this.lang=this.localizer.language;this.dir=this.localizer.direction;if(!this.drag){const state=captureLocaleUi(this.shadowRoot);this.render();restoreLocaleUi(this.shadowRoot,state);}});this.lang=this.localizer.language;this.dir=this.localizer.direction;}
  connectedCallback(){this._subscribeLocale();}
  disconnectedCallback(){this._unsubscribe?.();this._unsubscribe=null;}
  dayLabel(day,weekday='long'){return new Intl.DateTimeFormat(this.localizer.language,{weekday,timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,1+DAYS.indexOf(day))));}
  displayTime(minute){if(minute===1440)return new Intl.NumberFormat(this.localizer.language,{minimumIntegerDigits:2,useGrouping:false}).format(24)+':'+new Intl.NumberFormat(this.localizer.language,{minimumIntegerDigits:2,useGrouping:false}).format(0);return new Intl.DateTimeFormat(this.localizer.language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,1,0,minute)));}
  number(value){return new Intl.NumberFormat(this.localizer.language,{maximumFractionDigits:1}).format(value);}
  update(hass, model, address) {
    this.hass = hass; this.model = model;if(!this._unsubscribe)this._subscribeLocale();if(!this._externalLocalizer)this.localizer.setLanguage(hass.locale?.language||hass.language||'en');
    if (address !== this.address) { this.address = address; this.period = 0; this.review = null; }
    this._checkPending();
    if (!this.drag && !this.shadowRoot.activeElement?.matches('input,select,[data-handle]')) this.render();
  }
  device(address=this.address) { return this.model?.devices.find(d => d.address === address); }
  entry(address,day) { return this.device(address)?.entities['week_profile_'+day]; }
  reported(address,day) { const entry=this.entry(address,day); return parseDay(this.hass?.states[entry?.entity_id]?.state); }
  slots(address=this.address,day=this.day) { return this.drafts.get(address+':'+day)?.slots || this.reported(address,day); }
  writable(address,day) {
    const e=this.entry(address,day),s=this.hass?.states[e?.entity_id];
    return this.model?.connected && this.hass.connected !== false && e && !e.disabled_by && s && s.state !== 'unavailable' && this.model.rootEntities.hide_week_profiles && this.hass.states[this.model.rootEntities.hide_week_profiles.entity_id]?.state === 'off';
  }
  stage(address,day,slots) {
    validateDay(slots); const key=address+':'+day,existing=this.drafts.get(key);
    if (same(slots,this.reported(address,day))) this.drafts.delete(key);
    else this.drafts.set(key,{address,day,slots:clone(slots),base:existing ? existing.base : clone(this.reported(address,day))});
  }
  change(fn) {
    if (!this.edit || this.busy) return;
    try { const slots=clone(this.slots()); if (!slots) return; fn(slots); this.stage(this.address,this.day,slots); this.message=''; }
    catch(e) { this.message=e.i18n||e.message; }
    this.render();
  }
  stop() {
    this.stopped=true;
    if (this.pending) this._finishPending(this.error('Stopped waiting. The submitted day may still complete; check its reported profile before retrying.'));
  }
  _finishPending(error) {
    const p=this.pending; if (!p) return; this.pending=null; clearTimeout(p.timer); clearTimeout(p.admissionTimer); error ? p.reject(error) : p.resolve();
  }
  _checkPending() {
    const p=this.pending; if (!p) return;
    const e=this.entry(p.address,p.day);
    if (!e || e.unique_id !== p.uniqueId || e.entity_id !== p.entityId) return this._finishPending(this.error('The target entity changed. Batch stopped.'));
    if (!this.writable(p.address,p.day)) return this._finishPending(this.error('Connection lost or schedule controls hidden. Check the submitted day before retrying.'));
    const attrs=this.device(p.address)?.attributes || {};
    const seq=attrs.command_sequence;
    const failures=['rejected','timeout','queue_full','invalid','configuration_unknown','busy','queue_expired','identity_unavailable'];
    // Firmware can reject admission (busy/full/invalid) before incrementing its sequence.
    if (attrs !== p.attributes && failures.includes(attrs.command_status)) return this._finishPending(this.error('Radio request failed: {status}. Check for a partial write; resend the complete day to recover.',{status:attrs.command_status}));
    if (seq === undefined || seq === p.sequence) return;
    clearTimeout(p.admissionTimer);
    if (attrs.command !== 'week_profile') return this._finishPending(this.error('Another command replaced this transfer. Check the profile before retrying.'));
    if (p.acceptedSequence !== undefined && p.acceptedSequence !== seq) return this._finishPending(this.error('A concurrent schedule command interrupted this transfer.'));
    p.acceptedSequence=seq;
    const state=attrs.week_profile_status?.[p.day];
    if (['rejected','timeout','queue_expired'].includes(state)) return this._finishPending(this.error('Radio transfer failed: {status}. Resend the complete day to recover a possible partial write.',{status:state}));
    p.result.status=attrs.command_status === 'sent' ? 'Sending' : attrs.command_status === 'waiting_credits' ? 'Queued · waiting for radio credits' : 'Queued';
    if (state === 'acknowledged' && same(this.reported(p.address,p.day),p.slots)) this._finishPending();
  }
  async save() {
    if (this.busy || !this.drafts.size) return;
    const jobs=[...this.drafts.values()].map(d=>({...d,slots:clone(d.slots)}));
    this.busy=true; this.stopped=false; this.review=null; this.results=jobs.map(j=>({...j,name:this.device(j.address)?.name || j.address,status:'Not submitted'})); this.message=''; this.render();
    try {
      for (let i=0;i<jobs.length;i++) {
        const job=jobs[i], result=this.results[i];
        if (this.stopped) throw this.error('Batch stopped. Remaining days were not submitted.');
        if (!this.writable(job.address,job.day)) throw this.error('Target unavailable or hidden: {name}. Remaining days were not submitted.',{name:result.name});
        if (!same(job.base,this.reported(job.address,job.day))) throw this.error('Reported schedule changed while editing {name} / {day}. Discard drafts and review the new profile.',{name:result.name,day:this.dayLabel(job.day)});
        const entry=this.entry(job.address,job.day),attrs=this.device(job.address)?.attributes || {};
        if (!Number.isInteger(attrs.command_sequence)) throw this.error('Command sequence telemetry is unavailable; cannot safely track this save.');
        result.status='Queued';
        const completion=new Promise((resolve,reject)=>{
          this.pending={...job,entityId:entry.entity_id,uniqueId:entry.unique_id,sequence:attrs.command_sequence,attributes:attrs,result,resolve,reject};
          this.pending.timer=setTimeout(()=>this._finishPending(this.error('Confirmation not received within two hours. Check the profile before retrying.')),7200*1000);
          this.pending.admissionTimer=setTimeout(()=>this._finishPending(this.error('No fresh command sequence received within 30 seconds. Check the profile before retrying.')),30000);
        });
        // Attach a handler before HA can synchronously deliver an update.
        completion.catch(()=>{});
        this.render();
        try { await this.hass.callService('text','set_value',{entity_id:entry.entity_id,value:encodeDay(job.slots)}); }
        catch (_) { this._finishPending(this.error('Home Assistant could not submit the day.')); }
        await completion;
        result.status='Confirmed'; this.drafts.delete(job.address+':'+job.day); this.render();
      }
      this.message='All changed days confirmed by radio acknowledgement.';
    } catch(e) { const active=this.results.find(r=>r.status.startsWith('Queued') || r.status==='Sending'); if(active) active.status='Failed / unconfirmed'; this.message=e.i18n||e.message; }
    finally { this.busy=false; this.render(); }
  }
  _copyDays(targets) {
    const source=this.slots(); if (!source || !this.edit || this.busy) return;
    for(const day of targets) if(day!==this.day) this.stage(this.address,day,source);
    this.message='Copied into the local draft. Save to send changed days.'; this.render();
  }
  _copyReview() {
    const addresses=[...this.shadowRoot.querySelectorAll('[data-copy-device]:checked')].map(e=>e.value);
    const days=[...this.shadowRoot.querySelectorAll('[data-copy-day]:checked')].map(e=>e.value);
    if(!addresses.length || !days.length) {this.message='Select destination thermostats and source days.';return this.render();}
    if(days.some(day=>!this.slots(this.address,day))) {this.message='Unknown source days cannot be copied. Create a profile for them first.';return this.render();}
    this.review={source:this.address,addresses,days,profiles:days.map(day=>clone(this.slots(this.address,day)))};this.render();
  }
  render() {
    const html=this.localizer.html;
    const device=this.device(); if (!device) return;
    const choices = new Set([...this.shadowRoot.querySelectorAll('[data-day-target]:checked,[data-copy-day]:checked,[data-copy-device]:checked')].map(e => e.getAttributeNames().find(n=>n.startsWith('data-'))+':'+e.value));
    const copyOpen=this.shadowRoot.querySelector('details')?.open;
    const slots=this.slots(), selected=slots?.[Math.min(this.period,slots.length-1)];
    if (slots) this.period=Math.min(this.period,slots.length-1);
    const editable=this.edit && !this.busy;
    const now=new Date(), minute=now.getHours()*60+now.getMinutes(),today=DAYS[(now.getDay()+6)%7];
    const rows=DAYS.map(day=>{
      const values=this.slots(this.address,day);let start=0;
      const segments=values?.map((s,i)=>{const from=start;start=s.until;return `<button class="segment" data-slot="${day}:${i}" style="width:${(s.until-from)/14.4}%;background:hsl(${220-(s.temp-4.5)/26*210} 58% 39%)" aria-label="${html('{day} {from} to {until}, {temperature} degrees',{day:this.dayLabel(day),from:this.displayTime(from),until:this.displayTime(s.until),temperature:this.number(s.temp)})}" aria-pressed="${this.day===day&&this.period===i}" title="${html('{from}–{until} · {temperature} °C',{from:this.displayTime(from),until:this.displayTime(s.until),temperature:this.number(s.temp)})}">${s.until-from>=90?escape(this.number(s.temp))+'°':''}</button>`;}).join('');
      return `<div class="day"><button data-day="${day}" class="${this.day===day?'selected':''}" aria-label="${this.dayLabel(day)}">${this.dayLabel(day,'short')}${this.drafts.has(this.address+':'+day)?' *':''}</button><div class="bar" data-bar="${day}">${segments || `<span class="unknown">${html('Unknown · no profile learned')}</span>`}${editable&&values?values.slice(0,-1).map((s,i)=>`<button class="handle" data-handle="${day}:${i}" style="left:${s.until/14.4}%" aria-label="${html('{day} boundary {time}; use left and right arrows',{day:this.dayLabel(day),time:this.displayTime(s.until)})}" title="${this.displayTime(s.until)}"></button>`).join(''):''}${day===today?`<span class="now" style="left:${minute/14.4}%" title="${html('Browser local time {time}',{time:this.displayTime(minute)})}"></span>`:''}</div></div>`;
    }).join('');
    this.shadowRoot.innerHTML=`<style>${CSS}</style><div class="head"><h3>${html('Weekly schedule')}</h3><button data-edit ${this.busy?'disabled':''}>${this.edit?html('Finish editing'):html('Edit schedule')}</button></div><p class="muted">${html("{name} · times follow the thermostat's local clock. Marker uses browser time. * Unsaved draft. Unknown days are never filled automatically.",{name:device.name})}</p><div class="week">${rows}<div class="axis"><span>${escape(this.displayTime(0))}</span><span>${escape(this.displayTime(360))}</span><span>${escape(this.displayTime(720))}</span><span>${escape(this.displayTime(1080))}</span><span>${escape(this.displayTime(1440))}</span></div></div>
    <div class="panel"><strong>${this.dayLabel(this.day)}</strong>${!slots?`<p class="muted">${html('Existing schedules cannot be read back automatically. Create a new day only if you intend to replace it.')}</p><button data-create ${editable?'':'disabled'}>${html('Create a day at 17 °C')}</button>`:`<p class="muted">${html('{count}/13 periods · {temperature} °C until {time}',{count:slots.length,temperature:this.number(selected.temp),time:this.displayTime(selected.until)})}</p>${editable?`<div class="period"><label>${html('Temperature')}<input data-temp type="number" min="4.5" max="30.5" step="0.5" value="${selected.temp}"></label><div class="buttons"><button data-step="-0.5" aria-label="${html('Lower temperature')}">−${escape(this.number(.5))}°</button><button data-step="0.5" aria-label="${html('Raise temperature')}">+${escape(this.number(.5))}°</button></div>${this.period<slots.length-1?`<label>${html('Until')}<input data-until type="time" step="300" value="${time(selected.until)}"></label>`:`<span>${html('Until {time}',{time:this.displayTime(1440)})}</span>`}</div><div class="buttons"><button data-split ${slots.length>=13||selected.until-(this.period?slots[this.period-1].until:0)<10?'disabled':''}>${html('Split period')}</button><button data-delete ${slots.length===1?'disabled':''}>${html('Delete period')}</button></div>`:`<p class="muted">${html('Select a period to inspect it. Enable Edit to change it.')}</p>`}`}</div>
    ${editable?`<div class="panel"><strong>${html('Copy {day} to days',{day:this.dayLabel(this.day)})}</strong><div class="tools"><button data-days="weekdays" ${!slots?'disabled':''}>${html('Weekdays')}</button><button data-days="weekend" ${!slots?'disabled':''}>${html('Weekend')}</button><button data-days="all" ${!slots?'disabled':''}>${html('Whole week')}</button></div><div class="tools">${DAYS.filter(d=>d!==this.day).map(d=>`<label class="check"><input type="checkbox" data-day-target value="${d}">${this.dayLabel(d,'short')}</label>`).join('')}</div><button data-days="selected" ${!slots?'disabled':''}>${html('Copy to selected days')}</button></div>
    <details><summary>${html('Copy to other thermostats…')}</summary><p class="muted">${html('Select source days and destinations. Review before staging; nothing is transmitted until Save.')}</p>${DAYS.map(d=>`<label class="check"><input type="checkbox" data-copy-day value="${d}" ${this.slots(this.address,d)?'':'disabled'}>${this.slots(this.address,d)?escape(this.dayLabel(d)):html('{day} · unknown',{day:this.dayLabel(d)})}</label>`).join('')}${this.model.devices.filter(d=>d.address!==this.address&&d.entities.climate&&DAYS.some(day=>this.entry(d.address,day))).map(d=>`<label class="check"><input type="checkbox" data-copy-device value="${escape(d.address)}">${escape(d.name)} · ${escape(d.address)}</label>`).join('')}<button data-review>${html('Review destinations')}</button></details>`:''}
    ${this.review?`<div class="panel review"><strong>${html('Confirm copy into drafts')}</strong><p>${html('From {source} to {destinations}.',{source:this.device(this.review.source)?.name,destinations:this.review.addresses.map(a=>(this.device(a)?.name||a)+' ('+a+')').join(', ')})}</p><p>${html('Replace: {days}.',{days:this.review.days.map(day=>this.dayLabel(day)).join(', ')})}</p><div class="buttons"><button data-confirm-copy>${html('Confirm copy')}</button><button data-cancel-copy>${html('Cancel')}</button></div></div>`:''}
    <div class="tools"><button class="primary" data-save ${!this.drafts.size||this.busy?'disabled':''}>${this.drafts.size===1?html('Save {count} changed day',{count:this.drafts.size}):html('Save {count} changed days',{count:this.drafts.size})}</button><button data-discard ${!this.drafts.size||this.busy?'disabled':''}>${html('Discard all drafts')}</button>${this.busy?`<button data-stop>${html('Stop remaining days')}</button>`:''}</div>
    ${this.drafts.size?`<p class="muted">${html('Will update: {days}.',{days:[...this.drafts.values()].map(d=>(this.device(d.address)?.name||d.address)+' / '+this.dayLabel(d.day)).join(', ')})}</p>`:''}
    <div role="status" aria-live="polite" class="status">${escape(this.message || '')}${this.results.map(r=>`<div class="${r.status==='Confirmed'?'success':''}">${escape(r.name)} · ${this.dayLabel(r.day)}: ${html(r.status)}</div>`).join('')}</div>`;
    const on=(selector,event,fn)=>this.shadowRoot.querySelectorAll(selector).forEach(el=>el.addEventListener(event,e=>fn(el,e)));
    for(const el of this.shadowRoot.querySelectorAll('[data-day-target],[data-copy-day],[data-copy-device]')) el.checked=choices.has(el.getAttributeNames().find(n=>n.startsWith('data-'))+':'+el.value);
    if(this.shadowRoot.querySelector('details'))this.shadowRoot.querySelector('details').open=!!copyOpen;
    on('[data-edit]','click',()=>{this.edit=!this.edit;this.review=null;this.render();});
    on('[data-day]','click',el=>{this.day=el.dataset.day;this.period=0;this.render();});
    on('[data-slot]','click',el=>{const [day,i]=el.dataset.slot.split(':');this.day=day;this.period=Number(i);this.render();});
    on('[data-create]','click',()=>{this.stage(this.address,this.day,[{temp:17,until:1440}]);this.render();});
    on('[data-temp]','change',el=>this.change(s=>{s[this.period].temp=Number(el.value);}));
    on('[data-step]','click',el=>this.change(s=>{s[this.period].temp+=Number(el.dataset.step);}));
    on('[data-until]','change',el=>this.change(s=>{const [h,m]=el.value.split(':').map(Number);s[this.period].until=h*60+m;}));
    on('[data-split]','click',()=>this.change(s=>{const i=this.period,start=i?s[i-1].until:0;s.splice(i,0,{temp:s[i].temp,until:Math.round((start+s[i].until)/10)*5});}));
    on('[data-delete]','click',()=>this.change(s=>{if(s.length<2)return;s.splice(this.period,1);s[s.length-1].until=1440;}));
    on('[data-days]','click',el=>{const key=el.dataset.days;this._copyDays(key==='weekdays'?DAYS.slice(0,5):key==='weekend'?DAYS.slice(5):key==='all'?DAYS:[...this.shadowRoot.querySelectorAll('[data-day-target]:checked')].map(e=>e.value));});
    on('[data-review]','click',()=>this._copyReview());
    on('[data-cancel-copy]','click',()=>{this.review=null;this.render();});
    on('[data-confirm-copy]','click',()=>{const review=this.review;this.review=null;for(const address of review.addresses)review.days.forEach((day,i)=>this.stage(address,day,review.profiles[i]));this.message='Copied into drafts. Review the target list, then Save.';this.render();});
    on('[data-save]','click',()=>this.save());on('[data-stop]','click',()=>this.stop());
    on('[data-discard]','click',()=>{this.drafts.clear();this.results=[];this.review=null;this.message='Drafts discarded. No new command sent.';this.render();});
    on('[data-handle]','keydown',(el,e)=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const key=el.dataset.handle,[day,i]=key.split(':');this.day=day;this.change(s=>{s[Number(i)].until+=e.key==='ArrowRight'?5:-5;});this.shadowRoot.querySelector(`[data-handle="${key}"]`)?.focus();});
    on('[data-handle]','pointerdown',(el,e)=>this._dragStart(el,e));
  }
  _dragStart(el,event) {
    if(!this.edit||this.busy||event.button>0)return;
    event.preventDefault();const [day,index]=el.dataset.handle.split(':'),i=Number(index),rect=el.parentElement.getBoundingClientRect(),snapshot=clone(this.slots(this.address,day));
    this.drag={day,i};el.setPointerCapture(event.pointerId);
    const move=e=>{
      const slots=clone(snapshot),lower=(i?slots[i-1].until:0)+5,upper=slots[i+1].until-5;
      slots[i].until=Math.max(lower,Math.min(upper,Math.round((e.clientX-rect.left)/rect.width*288)*5));
      this.stage(this.address,day,slots);this.day=day;this.period=i;
      // Keep the captured DOM node alive for the whole gesture.
      const bars=el.parentElement.querySelectorAll('.segment');let start=0;
      slots.forEach((s,j)=>{bars[j].style.width=(s.until-start)/14.4+'%';start=s.until;});
      el.style.left=slots[i].until/14.4+'%';el.title=this.displayTime(slots[i].until);el.setAttribute('aria-label',this.t('{day} boundary {time}',{day:this.dayLabel(day),time:time(slots[i].until)}));
    };
    const up=e=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',cancel);el.removeEventListener('lostpointercapture',cancel);this.drag=null;this.render();this.dispatchEvent(new CustomEvent('max-schedule-idle'));};
    const cancel=()=>{this.stage(this.address,day,snapshot);up();};
    el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',cancel);
    el.addEventListener('lostpointercapture',cancel);
  }
}
if(!customElements.get('max-schedule-editor-v25c0988f1954'))customElements.define('max-schedule-editor-v25c0988f1954',MaxScheduleEditor);

export const MESSAGES=["Not submitted", "Sending", "Queued", "Queued \u00b7 waiting for radio credits", "Confirmed", "Failed / unconfirmed", "Stopped waiting. The submitted day may still complete; check its reported profile before retrying.", "The target entity changed. Batch stopped.", "Connection lost or schedule controls hidden. Check the submitted day before retrying.", "Radio request failed: {status}. Check for a partial write; resend the complete day to recover.", "Another command replaced this transfer. Check the profile before retrying.", "A concurrent schedule command interrupted this transfer.", "Radio transfer failed: {status}. Resend the complete day to recover a possible partial write.", "Batch stopped. Remaining days were not submitted.", "Target unavailable or hidden: {name}. Remaining days were not submitted.", "Reported schedule changed while editing {name} / {day}. Discard drafts and review the new profile.", "Command sequence telemetry is unavailable; cannot safely track this save.", "Confirmation not received within two hours. Check the profile before retrying.", "No fresh command sequence received within 30 seconds. Check the profile before retrying.", "Home Assistant could not submit the day.", "All changed days confirmed by radio acknowledgement.", "Copied into the local draft. Save to send changed days.", "Select destination thermostats and source days.", "Unknown source days cannot be copied. Create a profile for them first.", "Copied into drafts. Review the target list, then Save.", "Drafts discarded. No new command sent."];
