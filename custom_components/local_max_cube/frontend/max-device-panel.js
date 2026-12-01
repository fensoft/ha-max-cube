/*
MIT License

Copyright (c) 2026 ma-schmitz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/* MQTT adaptation of the room-card / detail-drawer design in ma-schmitz/eq3_max.
 * h() and area ordering helpers adapted from eq3-max-panel.js.
 * Copyright (c) 2026 ma-schmitz. MIT license: LICENSE.eq3_max.
 * https://github.com/ma-schmitz/eq3_max
 */
import './max-schedule-editor.js?v=c9470aed3d3d';

// Upstream's DOM builder keeps names and other MQTT values out of innerHTML.
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}
export function applyOrder(items, keyOf, order) {
  const rank = new Map((order || []).map((key, index) => [key,index]));
  return [...items.filter(i=>rank.has(keyOf(i))).sort((a,b)=>rank.get(keyOf(a))-rank.get(keyOf(b))),...items.filter(i=>!rank.has(keyOf(i)))];
}
export function moveKey(keys, key, direction) {
  const from=keys.indexOf(key),to=from+direction;
  if(from<0||to<0||to>=keys.length)return keys;
  const result=[...keys];[result[from],result[to]]=[result[to],result[from]];return result;
}
const numeric=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
const fmt=(v,unit='')=>numeric(v)===null?'Unknown':Number(v).toLocaleString(undefined,{maximumFractionDigits:1})+unit;
const icon=name=>h('ha-icon',{icon:name,'aria-hidden':'true'});
const badge=(text,tone='')=>h('span',{class:'chip '+tone},text);
const failure=new Set(['rejected','timeout','queue_full','invalid','configuration_unknown','queue_expired','identity_unavailable','clock_unset']);
const pending=new Set(['pending','sent','waiting_credits']);
const TYPES={1:['Radiator thermostat','mdi:radiator'],2:['Radiator thermostat+','mdi:radiator'],3:['Wall thermostat','mdi:thermostat'],4:['Window contact','mdi:window-closed-variant'],5:['Eco button','mdi:gesture-tap-button']};
export function groupAreas(devices,order=[]) {
  const areas=new Map();
  for(const d of devices){const key=d.areaId||'__none';if(!areas.has(key))areas.set(key,{id:key,name:d.areaName||'No area',devices:[]});areas.get(key).devices.push(d);}
  return applyOrder([...areas.values()].sort((a,b)=>a.id==='__none'?1:b.id==='__none'?-1:a.name.localeCompare(b.name)),a=>a.id,order);
}
export function partnerStatus(peer) {
  if(peer.remove_requested&&!peer.acknowledged)return 'Removal requested';
  if(peer.requested&&!peer.acknowledged)return 'Requested · unconfirmed';
  if(peer.configured)return 'Configured';
  if(peer.observed)return 'Observed communication';
  return peer.same_group?'Same group only':'Unknown';
}
import {TEMPERATURES,VALVE,configurationPayload} from './max-device-configuration.js?v=c9470aed3d3d';
export {configurationPayload} from './max-device-configuration.js?v=c9470aed3d3d';
const CSS=`
 :host{display:block;container-type:inline-size;font-family:var(--paper-font-body1_-_font-family,system-ui);color:var(--primary-text-color,#e5edf5)}*{box-sizing:border-box}ha-icon{--mdc-icon-size:20px;display:inline-flex;flex:none}h2,h3,p{margin:0}button,input,select{font:inherit;color:inherit}button{cursor:pointer;border:1px solid var(--divider-color,#344251);background:transparent;border-radius:10px;padding:10px 13px;min-height:42px}button:hover{background:color-mix(in srgb,var(--primary-color,#40a9c9) 9%,transparent)}button:disabled{opacity:.4;cursor:default}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:3px}.primary{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}input,select{border:1px solid var(--divider-color,#344251);border-radius:9px;background:var(--card-background-color,#17212d);padding:10px;min-height:42px;max-width:100%}
 .toolbar,.actions,.heading,.foot,.setpoint,.statusline,.tabs{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.toolbar{margin:20px 0}.toolbar input{flex:1;min-width:130px}.muted{font-size:12px;color:var(--secondary-text-color,#9aaabc);line-height:1.5}.grow{flex:1;min-width:0}.area{margin:25px 0}.areahead{display:flex;gap:8px;align-items:center;margin-bottom:12px}.areahead>button:first-child{border:0;flex:1;display:flex;align-items:center;justify-content:space-between;text-align:left;padding:8px 0}.areahead h2{font-size:17px}.areahead small{font-size:12px;font-weight:400;color:var(--secondary-text-color,#9aaabc)}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:14px}.device{min-width:0;border:1px solid var(--divider-color,#344251);border-radius:17px;background:var(--card-background-color,#17212d);overflow:hidden;box-shadow:var(--ha-card-box-shadow,0 2px 6px #0001)}.device.alert{border-color:var(--warning-color,#eeae57)}.device.offline{opacity:.75}.open{display:block;width:100%;border:0;border-radius:0;padding:18px;text-align:left}.heading{flex-wrap:nowrap;align-items:flex-start}.deviceicon{padding:10px;border-radius:12px;color:var(--primary-color,#40a9c9);background:color-mix(in srgb,var(--primary-color,#40a9c9) 12%,transparent)}.heating .deviceicon{color:var(--state-climate-heat-color,#ef9858);background:color-mix(in srgb,var(--state-climate-heat-color,#ef9858) 12%,transparent)}.devname{font-size:15px;font-weight:650;overflow-wrap:anywhere}.temperature{display:flex;align-items:baseline;gap:9px;margin:20px 0 12px}.current{font-size:36px;letter-spacing:-.06em;font-weight:550}.current small{font-size:16px;letter-spacing:0}.target{font-size:15px;color:var(--secondary-text-color,#9aaabc)}.meter{display:flex;align-items:center;gap:9px;font-size:11px;color:var(--secondary-text-color,#9aaabc);margin:10px 0}.track{height:5px;flex:1;background:var(--divider-color,#344251);border-radius:10px;overflow:hidden}.fill{height:100%;border-radius:10px;background:var(--state-climate-heat-color,#ef9858)}.foot{font-size:11px;color:var(--secondary-text-color,#9aaabc);gap:7px 13px;margin-top:14px}.foot>span{display:inline-flex;gap:4px;align-items:center}.foot ha-icon{--mdc-icon-size:15px}.bars{display:inline-flex;gap:2px;align-items:flex-end;height:15px}.bars i{display:block;width:3px;background:var(--divider-color,#344251)}.bars .on{background:var(--primary-color,#40a9c9)}.chip{display:inline-flex;gap:5px;align-items:center;border-radius:20px;background:var(--secondary-background-color,#1a2734);padding:4px 8px;font-size:11px}.chip.bad,.bad{color:var(--error-color,#ee7777)}.chip.warn,.warn{color:var(--warning-color,#eeae57)}.chip.ok,.ok{color:var(--success-color,#52bd98)}.quick{padding:0 16px 15px}.quick button{width:100%;font-size:12px}.summary{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--secondary-text-color,#9aaabc)}.empty{padding:25px 0;color:var(--secondary-text-color,#9aaabc)}
 .overlay{position:fixed;inset:0;background:#0007;z-index:8}.drawer::backdrop{background:#0007}.drawer{margin:0;max-width:100%;max-height:none;position:fixed;inset:0 0 0 auto;width:min(720px,100%);height:100dvh;background:var(--card-background-color,#17212d);color:var(--primary-text-color,#e5edf5);border:0;border-left:1px solid var(--divider-color,#344251);padding:0;z-index:9;display:flex;flex-direction:column;box-shadow:-12px 0 50px #0003}.drawer header{padding:22px 24px 16px;border-bottom:1px solid var(--divider-color,#344251)}.drawer h2{font-size:22px;margin:0 0 6px;overflow-wrap:anywhere}.drawer .tabs{gap:4px;flex-wrap:nowrap;overflow:auto;padding:10px 20px;border-bottom:1px solid var(--divider-color,#344251)}.tabs button{white-space:nowrap;border:0}.tabs [aria-selected=true]{color:var(--primary-color,#40a9c9);background:color-mix(in srgb,var(--primary-color,#40a9c9) 12%,transparent)}.body{padding:22px 24px 40px;overflow-y:auto;flex:1}.panel{border:1px solid var(--divider-color,#344251);border-radius:13px;padding:16px;margin:16px 0}.panel h3{font-size:15px;margin-bottom:10px}.row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--divider-color,#344251);font-size:13px}.row:last-child{border:0}.row>span:last-child{text-align:right;overflow-wrap:anywhere}.notice{font-size:13px;line-height:1.5;background:var(--secondary-background-color,#1a2734);border-radius:10px;padding:12px;margin:14px 0}.setpoint{justify-content:center;margin:25px 0}.setpoint input{width:100px;text-align:center;font-size:23px}.modes{display:flex;flex-wrap:wrap;gap:7px;margin:14px 0}.modes .active{border-color:var(--primary-color,#40a9c9);color:var(--primary-color,#40a9c9)}.settings{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field label{display:block;font-size:13px;margin:0 0 6px}.field input,.field select{width:100%}.field details{font-size:12px;color:var(--secondary-text-color,#9aaabc);margin:6px 0}.field summary{cursor:pointer}.peer{border-top:1px solid var(--divider-color,#344251);padding:13px 0}.peer .actions{margin-top:9px}.linkbutton{border:0;padding:0;min-height:24px;color:var(--primary-color,#40a9c9)}.toast{padding:12px;border:1px solid var(--divider-color,#344251);border-radius:10px;margin:12px 0;font-size:13px}.risk{color:var(--error-color,#ee7777)}
 @container(max-width:550px){.cards{grid-template-columns:1fr}.toolbar{gap:7px}.toolbar input{flex-basis:100%}.current{font-size:32px}}@media(max-width:550px){.drawer header,.drawer .body{padding:18px}.drawer .tabs{padding:8px}.settings{grid-template-columns:1fr}.tabs button{padding:9px;font-size:13px}}
`;

export class MaxDevicePanel extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this.filter='all';this.query='';this.tab='control';this.forms=new Map();this.targets=new Map();this.closed=new Set();this.order=[];this._keyHandler=e=>{if(e.key==='Escape'&&this.selected){e.preventDefault();this.close();}};}
  connectedCallback(){document.addEventListener('keydown',this._keyHandler);}
  disconnectedCallback(){document.removeEventListener('keydown',this._keyHandler);}
  dispose(){this.close();document.removeEventListener('keydown',this._keyHandler);}
  update(hass,model){
    this.hass=hass;this.model=model;
    if(this.key!==model.cubeId){this.key=model.cubeId;try{const saved=JSON.parse(localStorage.getItem('max-cube-layout:'+this.key+':'+(hass.user?.id||'local'))||'{}');this.order=Array.isArray(saved.order)?saved.order:[];this.closed=new Set(Array.isArray(saved.closed)?saved.closed:[]);}catch(_){}}
    if(this.schedule)this.schedule.update(hass,model,this.selected);
    if(this.selected&&!this.device())this.close();
    let focused=this.host?.shadowRoot.activeElement||this.shadowRoot.activeElement;while(focused?.shadowRoot?.activeElement)focused=focused.shadowRoot.activeElement;
    if(!focused?.matches('input,select,textarea,[data-handle]')&&!this.schedule?.drag){this.render();this.renderDrawer();}
  }
  persist(){try{localStorage.setItem('max-cube-layout:'+this.key+':'+(this.hass.user?.id||'local'),JSON.stringify({order:this.order,closed:[...this.closed]}));}catch(_){this.message='Browser layout preferences could not be saved.';}}
  device(address=this.selected){return this.model.devices.find(d=>d.address===address);}
  state(d,key){return this.hass.states[d.entities[key]?.entity_id];}
  hidden(key){return this.hass.states[this.model.rootEntities[key]?.entity_id]?.state!=='off';}
  admin(){return this.hass.user?.is_admin===true;}
  enabled(d,key){const e=d.entities[key],s=this.state(d,key);return this.model.connected&&this.hass.connected!==false&&e&&!e.disabled_by&&s&&s.state!=='unavailable';}
  row(name,value){return h('div',{class:'row'},h('span',{},name),h('span',{},value??'Unknown'));}
  bars(value){const r=numeric(value),level=r===null?0:r>=-60?4:r>=-70?3:r>=-80?2:r>=-90?1:0;return h('span',{class:'bars','aria-hidden':'true'},[1,2,3,4].map(i=>h('i',{class:i<=level?'on':'',style:`height:${i*3}px`})))}
  ago(d){const seconds=numeric(d.attributes.age_seconds);if(seconds===null)return 'Last report unknown';return seconds<60?Math.floor(seconds)+' s ago':seconds<3600?Math.floor(seconds/60)+' min ago':Math.floor(seconds/3600)+' h ago';}
  request(d,key,domain,service,data,confirm,title,description){
    const current=this.device(d.address);
    const network=['link','unlink','group_id','remove_group','factory_reset','forget'].includes(key),advanced=['config_temperatures','config_valve','display_mode','time'].includes(key);
    if(!current||!this.enabled(current,key)||network&&this.hidden('hide_advanced_settings')||advanced&&this.hidden('hide_device_settings')||(network||advanced)&&!this.admin()){this.message='This control is unavailable, hidden, or requires an administrator.';this.renderDrawer();return;}
    this.dispatchEvent(new CustomEvent('max-cube-action',{detail:{confirm,action:{address:d.address,domain,service,data:{entity_id:current.entities[key].entity_id,...data},title:title||('Update '+d.name+'?'),description:description||'The reported value changes only after radio confirmation.'}},bubbles:true,composed:true}));
  }
  render(){
    if(!this.model)return;
    const devices=this.model.devices.filter(d=>(d.name+' '+d.address+' '+(d.areaName||'')+' '+(d.attributes.serial_number||'')).toLowerCase().includes(this.query.toLowerCase())).filter(d=>this.filter==='all'||this.filter==='offline'&&d.status!=='Online'||this.filter==='attention'&&(d.status!=='Online'||this.state(d,'battery')?.state==='on'||this.state(d,'rf_error')?.state==='on'||failure.has(d.attributes.command_status)));
    const areas=groupAreas(devices,this.order),allAreas=groupAreas(this.model.devices,this.order);
    const search=h('input',{type:'search',placeholder:'Search name, room, serial or address…','aria-label':'Search MAX devices',value:this.query,oninput:e=>{this.query=e.target.value;const start=e.target.selectionStart,end=e.target.selectionEnd;this.render();const next=this.shadowRoot.querySelector('input');next.focus();next.setSelectionRange(start,end);}});
    const select=h('select',{'aria-label':'Device filter',onchange:e=>{this.filter=e.target.value;this.render();}},[['all','All devices'],['attention','Needs attention'],['offline','Unavailable']].map(([v,name])=>h('option',{value:v,selected:this.filter===v},name)));
    this.shadowRoot.replaceChildren(h('style',{},CSS),h('div',{},h('div',{class:'toolbar'},search,select,h('button',{'aria-pressed':String(!!this.arrange),onclick:()=>{this.arrange=!this.arrange;this.render();}},this.arrange?'Done arranging':'Arrange rooms')),
      h('div',{class:'summary'},h('span',{},devices.length+' devices'),h('span',{},this.model.devices.filter(d=>d.status==='Online').length+' online'),h('span',{},'Queue '+fmt(this.model.info.radio_queue)+' / '+fmt(this.model.info.radio_queue_capacity)),h('span',{},'Credit checks '+(this.model.info.radio_credit_checks||'unknown'))),
      !this.model.connected?h('p',{class:'notice'},'Cube unavailable. Measurements are last reported values; commands are disabled.'):null,
      areas.length?areas.map(area=>h('section',{class:'area'},h('div',{class:'areahead'},h('button',{'aria-expanded':String(!this.closed.has(area.id)),onclick:()=>{this.closed.has(area.id)?this.closed.delete(area.id):this.closed.add(area.id);this.persist();this.render();}},h('h2',{},this.closed.has(area.id)?'▸ ':'▾ ',area.name),h('small',{},area.devices.length+' devices')),
        this.arrange?[-1,1].map(dir=>h('button',{'aria-label':'Move '+area.name+(dir<0?' up':' down'),disabled:dir<0?allAreas[0]?.id===area.id:allAreas.at(-1)?.id===area.id,onclick:()=>{this.order=moveKey(allAreas.map(a=>a.id),area.id,dir);this.persist();this.render();}},dir<0?'↑':'↓')):null),
        this.closed.has(area.id)?null:h('div',{class:'cards'},area.devices.map(d=>this.card(d))))):h('p',{class:'empty'},'No devices match this filter.')));
  }
  card(d){
    const a=d.state?.attributes||{},meta=d.attributes,type=TYPES[meta.device_type]||(d.entities.button?TYPES[5]:d.entities.window?TYPES[4]:[d.entities.climate?'Thermostat':'MAX! device',d.entities.climate?'mdi:thermostat':'mdi:access-point']);
    const battery=this.state(d,'battery')?.state,rf=this.state(d,'rf_error')?.state,valve=numeric(this.state(d,'valve_position')?.state),rssi=numeric(this.state(d,'rssi')?.state),command=meta.command_status;
    const alerts=[battery==='on'?badge('Low battery','bad'):null,rf==='on'?badge('Radio error','bad'):null,failure.has(command)?badge(command.replaceAll('_',' '),'bad'):null,pending.has(command)?badge(command==='sent'?'Sending':'Queued','warn'):null];
    const heating=valve!==null?valve>0:a.hvac_action==='heating';
    const peers=Array.isArray(meta.partners)?meta.partners:[];
    return h('article',{class:'device '+(heating?'heating ':'')+(alerts.some(Boolean)?'alert ':'')+(d.status!=='Online'?'offline':'')},h('button',{class:'open','aria-label':'Open '+d.name,onclick:()=>this.open(d.address)},
      h('div',{class:'heading'},h('span',{class:'deviceicon'},icon(a.icon||type[1])),h('div',{class:'grow'},h('div',{class:'devname'},d.name),h('div',{class:'muted'},type[0])),badge(d.status,d.status==='Online'?'ok':'warn')),
      d.entities.climate?h('div',{},h('div',{class:'temperature'},h('span',{class:'current'},fmt(a.current_temperature),h('small',{},' °C')),h('span',{class:'target'},'→ '+fmt(a.temperature,' °C'))),h('div',{class:'statusline'},badge(d.state?.state==='heat'?'Manual':d.state?.state==='auto'?'Auto':d.state?.state==='off'?'Off':d.status),a.preset_mode&&a.preset_mode!=='none'?badge(a.preset_mode):null),d.entities.valve_position?h('div',{class:'meter'},'Valve',h('div',{class:'track'},h('div',{class:'fill',style:`width:${Math.max(0,Math.min(100,valve||0))}%`})),fmt(valve,'%')):null):h('div',{class:'temperature'},icon(a.icon||(d.state?.state==='on'?'mdi:window-open-variant':type[1])),h('span',{class:'target'},d.entities.window?(d.state?.state==='on'?'Open':d.state?.state==='off'?'Closed':'Unknown'):d.state?.state||'Unknown')),
      h('div',{class:'statusline'},alerts),h('div',{class:'foot'},h('span',{class:battery==='on'?'bad':'',title:'Battery state'},icon(battery==='on'?'mdi:battery-alert-variant-outline':battery==='off'?'mdi:battery-high':'mdi:battery-unknown'),battery==='on'?'Low':battery==='off'?'OK':'Unknown'),h('span',{title:'Signal strength'},this.bars(rssi),fmt(rssi,' dBm')),h('span',{},icon('mdi:clock-outline'),this.ago(d)),!this.hidden('hide_advanced_settings')?h('span',{},icon('mdi:link-variant'),peers.filter(p=>p.configured).length+' configured'):null)),
      h('div',{class:'quick'},h('button',{onclick:()=>this.open(d.address,d.entities.climate?'control':'links')},d.entities.climate?'Adjust temperature':'View device')));
  }
  open(address,tab='control'){
    this.returnFocus=this.shadowRoot.activeElement;this.selected=address;this.tab=tab;this.message='';this.renderDrawer();this.host?.shadowRoot.querySelector('[data-close]')?.focus();
  }
  close(){this.schedule?.stop();this.selected=null;this.host?.remove();this.host=null;this.returnFocus?.focus();this.returnFocus=null;}
  renderDrawer(){
    if(!this.selected||!this.model)return;
    const d=this.device();if(!d)return this.close();
    const previous=this.host?.shadowRoot.querySelector('.body')?.scrollTop||0;
    if(!this.host){this.host=h('div');this.host.attachShadow({mode:'open'});document.body.append(this.host);}
    const tabs=[['control','Device'],...(d.entities.climate?[['schedule','Schedule']]:[]),['links','Partners'],['settings','Settings']];
    if(!tabs.some(([key])=>key===this.tab))this.tab='control';
    const body=h('div',{class:'body'}),close=h('button',{'data-close':'','aria-label':'Close device details',onclick:()=>this.close()},'✕');
    const drawer=h('dialog',{class:'drawer',role:'dialog','aria-modal':'true','aria-label':d.name,oncancel:e=>{e.preventDefault();this.close();}},h('header',{},h('div',{class:'heading'},h('div',{class:'grow'},h('h2',{},d.name),h('div',{class:'muted'},(d.areaName||'No area')+' · '+d.address+' · Serial '+(d.attributes.serial_number||'unknown'))),close)),h('div',{class:'tabs',role:'tablist','aria-label':'Device details'},tabs.map(([key,name])=>h('button',{role:'tab','aria-selected':String(this.tab===key),onclick:()=>{if(this.tab==='schedule')this.schedule?.stop();this.tab=key;this.message='';this.renderDrawer();}},name))),body);
    this.host.shadowRoot.replaceChildren(h('style',{},CSS),h('div',{class:'overlay',onclick:()=>this.close()}),drawer);
    if(this.message)body.append(h('p',{class:'toast',role:'status'},this.message));

    if(this.tab==='control')this.control(body,d);
    else if(this.tab==='schedule'){
      if(this.hidden('hide_week_profiles'))body.append(h('p',{class:'notice'},'Turn Hide Schedule OFF in Maintenance to show schedules and vacation controls.'));
      else if(!this.admin())body.append(h('p',{class:'notice'},'Schedule editing on this dashboard requires an administrator.'));
      else{this.schedule ||= document.createElement('max-schedule-editor-vc9470aed3d3d');this.schedule.update(this.hass,this.model,d.address);body.append(this.schedule);this.native(body,d,['vacation','vacation_until']);}
    }else if(this.tab==='links')this.links(body,d);else this.settings(body,d);
    drawer.showModal();
    body.scrollTop=previous;
  }
  control(body,d){
    const a=d.state?.attributes||{},meta=d.attributes;
    body.append(h('div',{class:'statusline'},badge(d.status,d.status==='Online'?'ok':'warn'),badge(meta.command_status||'Command status unknown',failure.has(meta.command_status)?'bad':pending.has(meta.command_status)?'warn':'')));
    if(d.entities.climate){
      body.append(h('div',{class:'temperature'},h('span',{class:'current'},fmt(a.current_temperature),h('small',{},' °C')),h('span',{class:'target'},'Current temperature')));
      const target=h('input',{type:'number','aria-label':'Target temperature',min:a.min_temp??4.5,max:a.max_temp??30.5,step:.5,value:this.targets.has(d.address)?this.targets.get(d.address):numeric(a.temperature)===null?'':String(a.temperature),disabled:!this.enabled(d,'climate'),oninput:e=>this.targets.set(d.address,e.target.value)});
      const apply=()=>{const value=numeric(target.value),min=numeric(a.min_temp)??4.5,max=numeric(a.max_temp)??30.5;if(value===null||value<min||value>max||!Number.isInteger(value*2)){this.message='Enter '+min+'–'+max+' °C in 0.5 °C steps.';return this.renderDrawer();}this.request(d,'climate','climate','set_temperature',{temperature:value},false);this.targets.delete(d.address);};
      const adjust=delta=>{if(numeric(target.value)===null)return;target.value=String(Math.max(numeric(a.min_temp)??4.5,Math.min(numeric(a.max_temp)??30.5,Number(target.value)+delta)));this.targets.set(d.address,target.value);};
      body.append(h('div',{class:'setpoint'},h('button',{'aria-label':'Lower target',disabled:!this.enabled(d,'climate'),onclick:()=>adjust(-.5)},'−'),target,h('button',{'aria-label':'Raise target',disabled:!this.enabled(d,'climate'),onclick:()=>adjust(.5)},'+'),h('button',{class:'primary',disabled:!this.enabled(d,'climate'),onclick:apply},'Apply target')));
      body.append(h('p',{class:'muted'},'Changing a field sends nothing until Apply. Reported values update after radio acknowledgement.'),h('div',{class:'modes'},(a.hvac_modes||[]).map(mode=>h('button',{class:d.state?.state===mode?'active':'',disabled:!this.enabled(d,'climate'),onclick:()=>this.request(d,'climate','climate','set_hvac_mode',{hvac_mode:mode},false)},mode==='heat'?'Manual':mode==='auto'?'Auto':mode==='off'?'Off':mode))),h('div',{class:'modes'},(a.preset_modes||[]).filter(p=>['eco','comfort','boost','none','Window Open'].includes(p)).map(preset=>h('button',{class:a.preset_mode===preset?'active':'',disabled:!this.enabled(d,'climate')||['eco','comfort','Window Open'].includes(preset)&&!meta.config_temperatures,onclick:()=>this.request(d,'climate','climate','set_preset_mode',{preset_mode:preset},false)},preset==='none'?'Clear preset':preset))));
    }
    body.append(h('div',{class:'panel'},h('h3',{},'Last reported'),this.row('Radio address',d.address),this.row('Group',meta.group_id??'Unknown'),this.row('Battery',this.state(d,'battery')?.state==='on'?'LOW':this.state(d,'battery')?.state==='off'?'OK':'Unknown'),this.row('RSSI',fmt(this.state(d,'rssi')?.state,' dBm')),this.row('Valve',fmt(this.state(d,'valve_position')?.state,'%')),this.row('Last report',this.ago(d)),this.row('Command',meta.command||'None'),this.row('Command status',meta.command_status||'Unknown')));
    body.append(h('button',{onclick:()=>this.dispatchEvent(new CustomEvent('hass-more-info',{detail:{entityId:d.main?.entity_id},bubbles:true,composed:true}))},'Open Home Assistant entity'));
  }
  links(body,d){
    if(this.hidden('hide_advanced_settings')){body.append(h('p',{class:'notice'},'Turn Hide Network Settings OFF in Maintenance to show groups and partners.'));return;}
    const peers=Array.isArray(d.attributes.partners)?d.attributes.partners:[];
    body.append(h('p',{class:'muted'},'A radio group, observed communication and a configured link are different facts. Links are directional; this view does not assume the reverse direction is configured.'));
    this.group(body,d);
    const sameGroup=this.model.devices.filter(p=>p.address!==d.address&&numeric(d.attributes.group_id)!==null&&Number(d.attributes.group_id)>0&&p.attributes.group_id===d.attributes.group_id);
    const combined=[...peers,...sameGroup.filter(p=>!peers.some(peer=>peer.address===p.address)).map(p=>({address:p.address,same_group:true}))];
    if(!combined.length)body.append(h('p',{class:'empty'},'No known partners or confirmed group members.'));
    for(const peer of combined){const other=this.device(peer.address),source=partnerStatus(peer);body.append(h('div',{class:'peer'},h('div',{class:'heading'},h('div',{class:'grow'},h('strong',{},other?.name||peer.name||peer.address),h('div',{class:'muted'},peer.address)),badge(source,source.includes('unconfirmed')?'warn':peer.configured?'ok':'')),other?h('button',{class:'linkbutton',onclick:()=>this.open(other.address,'links')},'View partner'):null,this.admin()&&this.enabled(d,'unlink')&&(peer.observed||peer.configured||peer.requested)?h('button',{onclick:()=>this.request(d,'unlink','text','set_value',{value:peer.address+(peer.type>=1&&peer.type<=5?':'+peer.type:'')},true,'Remove partner from '+d.name+'?','Remove the directional link to '+(other?.name||peer.address)+' ('+peer.address+'). The reciprocal link is separate.')},'Remove link…'):null));}
    if(!this.admin()){body.append(h('p',{class:'notice'},'Link and group changes require an administrator on this dashboard.'));return;}
    this.manualLink(body,d);
    const candidates=this.model.devices.filter(other=>other.address!==d.address&&!peers.some(p=>p.address===other.address&&p.configured)&&Number.isInteger(other.attributes.device_type)&&other.attributes.device_type>=1&&other.attributes.device_type<=5);
    const select=h('select',{'aria-label':'New partner'},h('option',{value:''},'Select a known device…'),candidates.map(p=>h('option',{value:p.address},p.name+' · '+p.address)));
    body.append(h('div',{class:'panel'},h('h3',{},'Add a directional partner'),select,h('button',{disabled:!this.enabled(d,'link'),onclick:()=>{const other=this.device(select.value);if(!other)return;this.request(d,'link','text','set_value',{value:other.address+':'+other.attributes.device_type},true,'Add partner to '+d.name+'?','Add '+other.name+' ('+other.address+') as a directional partner. The reciprocal link is separate.');}},'Review link…'),h('p',{class:'muted'},'Sleeping contacts and buttons may need a new radio transmission before a queued command can complete.')));
  }
  manualLink(body,d){
    const id=d.address+':manual-link';let draft=this.forms.get(id);if(!draft){draft={address:'',type:''};this.forms.set(id,draft);}
    const address=h('input',{'aria-label':'Manual partner RF address',placeholder:'Six hexadecimal digits',value:draft.address,disabled:!this.enabled(d,'link'),oninput:e=>{draft.address=e.target.value;}}),type=h('select',{'aria-label':'Manual partner device type',disabled:!this.enabled(d,'link'),onchange:e=>{draft.type=e.target.value;}},h('option',{value:''},'Choose device type…'),Object.entries(TYPES).map(([key,[name]])=>h('option',{value:key,selected:draft.type===key},name)));
    const error=h('p',{class:'bad',role:'alert'});
    body.append(h('details',{'data-section':'manual-link'},h('summary',{},'Advanced: add a partner by radio address'),h('p',{class:'muted'},'Enter the partner RF address and its device type. A directional link requires review before sending.'),address,type,error,h('button',{'data-link-manual':'',disabled:!this.enabled(d,'link'),onclick:()=>{const rf=draft.address.trim().toUpperCase(),kind=Number(draft.type);if(!/^[0-9A-F]{6}$/.test(rf)||['000000','FFFFFF'].includes(rf)||rf===d.address||!Number.isInteger(kind)||kind<1||kind>5){error.textContent='Enter another valid six-digit RF address and choose a device type.';return;}this.request(d,'link','text','set_value',{value:rf+':'+kind},true,'Add partner to '+d.name+'?','Add '+rf+' ('+TYPES[kind][0]+') as a directional partner of '+d.name+' ('+d.address+'). The reciprocal link is separate.');}},'Review manual link…')));
  }
  group(body,d){
    const group=numeric(d.attributes.group_id),members=this.model.devices.filter(p=>p.address!==d.address&&group>0&&numeric(p.attributes.group_id)===group);
    const panel=h('div',{class:'panel'},h('h3',{},'Radio group'),this.row('Current group',group>0?'Group '+group:group===0?'No group':'Not known yet'),h('p',{class:'muted','data-group-members':''},group>0?(members.length?'Other known members: '+members.map(p=>p.name+' · '+p.address).join(', '):'No other known devices in this group.'):'Group members appear once a radio group is known.'));
    if(this.admin()){
      const id=d.address+':group';let draft=this.forms.get(id);if(!draft){draft={preset:'',value:''};this.forms.set(id,draft);}
      const groups=[...new Set(this.model.devices.map(p=>numeric(p.attributes.group_id)).filter(g=>Number.isInteger(g)&&g>0&&g<=255))].sort((a,b)=>a-b);
      const custom=h('div',{'data-custom-group':'',hidden:draft.preset!=='custom'},h('label',{for:'group'},'Custom group ID (1–255)'),h('input',{id:'group',type:'number',min:1,max:255,step:1,'aria-label':'Custom group ID',value:draft.value,disabled:!this.enabled(d,'group_id'),oninput:e=>{draft.value=e.target.value;}}));
      const select=h('select',{id:'group-preset','aria-label':'Group to join',disabled:!this.enabled(d,'group_id'),onchange:e=>{draft.preset=e.target.value;custom.hidden=draft.preset!=='custom';}},h('option',{value:''},'Choose a group…'),groups.map(g=>h('option',{value:String(g),selected:draft.preset===String(g)},'Group '+g+' · '+this.model.devices.filter(p=>numeric(p.attributes.group_id)===g).map(p=>p.name).join(', '))),h('option',{value:'custom',selected:draft.preset==='custom'},'Custom group ID…'));
      const error=h('p',{class:'bad',role:'alert'});
      panel.append(h('details',{'data-section':'group-change'},h('summary',{},'Change group'),h('p',{class:'muted'},'Choose an existing group or enter a custom ID. Only this device changes.'),h('label',{for:'group-preset'},'Group to join'),select,custom,error,h('div',{class:'actions'},h('button',{'data-group':'',disabled:!this.enabled(d,'group_id'),onclick:()=>{const value=numeric(draft.preset==='custom'?draft.value:draft.preset);if(!Number.isInteger(value)||value<1||value>255){error.textContent='Choose a group ID from 1 to 255. Use Leave group to remove membership.';return;}this.request(d,'group_id','number','set_value',{value},true,'Change group for '+d.name+'?','Join radio group '+value+'. Only '+d.name+' ('+d.address+') changes. Reported membership changes after radio confirmation.');}},'Review group change…'))),h('div',{class:'actions'},h('button',{'data-danger':'group',disabled:!this.enabled(d,'remove_group'),onclick:()=>this.request(d,'remove_group','button','press',{},true,'Leave group for '+d.name+'?','Remove radio group membership from '+d.name+' ('+d.address+'). Other devices and directional links stay unchanged.')},'Leave group…')));
    }
    panel.append(h('details',{'data-section':'group-details'},h('summary',{},'Technical details'),this.row('Radio group ID',group),this.row('Group learned from',d.attributes.group_source)));
    body.append(panel);
  }
  settings(body,d){
    if(!this.admin()){body.append(h('p',{class:'notice'},'Configuration changes require an administrator on this dashboard.'));return;}
    this.native(body,d,['name','room']);
    if(this.hidden('hide_device_settings'))body.append(h('p',{class:'notice'},'Turn Hide Advanced Settings OFF in Maintenance to show temperature and valve configuration.'));
    else {
    body.append(h('p',{class:'muted'},'The device accepts complete configuration blocks. Review all fields before sending; no unknown value is replaced with an assumed default.'));
    if(d.entities.config_temperatures)this.block(body,d,'temperature',TEMPERATURES,'config_temperatures','Temperature settings');
    if(d.entities.config_valve)this.block(body,d,'valve',VALVE,'config_valve','Valve settings');
    this.native(body,d,['display_mode','time']);
    }
    if(this.hidden('hide_advanced_settings'))body.append(h('p',{class:'notice'},'Turn Hide Network Settings OFF in Maintenance to show reset and removal controls.'));
    else body.append(h('div',{class:'panel risk','data-section':'danger'},h('h3',{},'Reset & removal'),h('p',{class:'muted'},'Forget removes the gateway and Home Assistant entry. Factory reset erases the physical device configuration. Each action requires confirmation.'),h('div',{class:'actions'},[['forget','forget','Forget device…','Remove this device from the gateway and Home Assistant. Its physical settings stay intact. It can be discovered again if the admission filter allows it.'],['reset','factory_reset','Factory reset…','Erase the physical device configuration. It may need pairing and configuration again. This does not forget its Home Assistant entry.']].map(([hook,key,label,description])=>h('button',{'data-danger':hook,disabled:!this.enabled(d,key),onclick:()=>this.request(d,key,'button','press',{},true,label.replace('…','')+' '+d.name+'?',description)},label)))));
  }
  block(body,d,kind,fields,key,title){
    const id=d.address+':'+kind;let draft=this.forms.get(id);if(!draft){draft={};this.forms.set(id,draft);}
    const values=Object.fromEntries(fields.map(([k])=>[k,Object.hasOwn(draft,k)?draft[k]:d.attributes[k]??d.backup?.values[k]??'']));
    const panel=h('div',{class:'panel'},h('h3',{},title),h('p',{class:'muted'},d.attributes[key]?'Base: last acknowledged configuration':d.backup?'Backup values are marked with an information icon. Enter missing fields before sending.':'Base unknown · enter every field explicitly'));
    const grid=h('div',{class:'settings'});
    for(const [field,name,min,max,step,unit,help,options] of fields){
      const input=options?h('select',{'aria-label':name},h('option',{value:''},'Unknown — choose…'),options.map(value=>h('option',{value:String(value),selected:String(values[field])===String(value)},String(value)))):h('input',{type:'number',min,max,step,value:String(values[field]),placeholder:'Unknown','aria-label':name});
      input.addEventListener('input',()=>{draft[field]=input.value;});input.addEventListener('change',()=>{draft[field]=input.value;});
      const fromBackup=!Object.hasOwn(draft,field)&&d.attributes[field]==null&&Object.hasOwn(d.backup?.values||{},field);
      grid.append(h('div',{class:'field'},h('label',{},name+(unit?' · '+unit:''),fromBackup?backupIndicator():null),input,h('details',{},h('summary',{},'What does this do?'),help)));
    }
    const error=h('p',{class:'bad',role:'alert'});
    panel.append(grid,error,h('div',{class:'actions'},h('button',{onclick:()=>{this.forms.delete(id);this.renderDrawer();}},'Discard edits'),h('button',{class:'primary',disabled:!this.enabled(d,key),onclick:()=>{try{const current=Object.fromEntries(fields.map(([k])=>[k,Object.hasOwn(draft,k)?draft[k]:d.attributes[k]??d.backup?.values[k]??'']));const payload=configurationPayload(kind,current);this.request(d,key,'text','set_value',{value:payload},true,'Send '+title.toLowerCase()+' to '+d.name+'?',fields.map(([k,n])=>n+': '+current[k]).join(' · ')+'. The complete block is sent and stored only after radio acknowledgement.');}catch(e){error.textContent=e.message;}}},'Review and send…')));body.append(panel);
  }
  async native(body,d,keys){
    const entries=keys.filter(key=>d.entities[key]).map(key=>[key,d.entities[key]]);
    body.append(entityControls(this.hass,entries,(key,domain,service,data)=>{
      if(!this.admin()||(['vacation','vacation_until'].includes(key)&&this.hidden('hide_week_profiles'))){this.message='This control is hidden or requires an administrator.';this.renderDrawer();return;}
      const {entity_id,...parameters}=data;
      this.request(d,key,domain,service,parameters,false);
    },{backupValues:d.backup?.values}));
  }
}
if(!customElements.get('max-device-panel-vc9470aed3d3d'))customElements.define('max-device-panel-vc9470aed3d3d',MaxDevicePanel);
import {entityControls,backupIndicator} from './max-entity-controls.js?v=c9470aed3d3d';
