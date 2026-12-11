import {MaxDevicePanel,groupAreas} from './max-device-panel.js?v=cd38c78ae888';

const number=value=>value===null||value===undefined||value===''||!Number.isFinite(Number(value))?null:Number(value);
const node=(tag,className='',text)=>{const el=document.createElement(tag);el.className=className;if(text!==undefined)el.textContent=text;return el;};
const icon=name=>{const el=node('ha-icon');el.setAttribute('icon',name);el.setAttribute('aria-hidden','true');return el;};
const STYLE=`
 :host{display:block;color:var(--primary-text-color);font-family:var(--paper-font-body1_-_font-family,system-ui)}*{box-sizing:border-box}
 .rooms{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,350px),1fr));gap:12px;margin-top:16px;align-items:start}
 .room{min-width:0;border:1px solid var(--divider-color);border-radius:12px;overflow:hidden;background:var(--card-background-color)}
 header{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 10px;padding:10px 12px;background:color-mix(in srgb,var(--primary-text-color) 4%,transparent);border-bottom:1px solid var(--divider-color)}
 h2{margin:0;font-size:14px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.temperature{white-space:nowrap;font-size:15px;font-variant-numeric:tabular-nums}.target{font-size:12px;color:var(--secondary-text-color)}
 .demand{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--secondary-text-color);white-space:nowrap}.demand.on{color:var(--state-climate-heat-color,#ef9858)}.count{font-size:11px;color:var(--secondary-text-color);text-align:end}
 ha-icon{display:inline-flex;flex:none;--mdc-icon-size:16px}.device-row{display:flex;align-items:center;gap:7px;width:100%;height:36px;min-width:0;padding:0 10px;border:0;border-bottom:1px solid var(--divider-color);background:transparent;color:inherit;font:inherit;font-size:12px;text-align:start;cursor:pointer;white-space:nowrap;overflow:hidden}
 .device-row:last-child{border-bottom:0}.device-row:hover{background:color-mix(in srgb,var(--primary-color) 9%,transparent)}.device-row:focus-visible{outline:2px solid var(--primary-color);outline-offset:-2px}.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reading{flex:none;font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}.alerts{display:flex;flex:none;gap:3px}.warn{color:var(--warning-color,#eeae57)}.offline{color:var(--secondary-text-color)}.device-row>ha-icon{color:var(--primary-color)}.notice,.empty{font-size:12px;color:var(--secondary-text-color);margin:12px 0}
 @media(max-width:400px){.rooms{gap:10px}header{padding:9px 10px}.device-row{gap:5px;padding:0 8px}}
`;

// Reuse the complete, permission-checked device drawer, not a second control path.
export class MaxRoomsPanel extends MaxDevicePanel {
  render(){
    if(!this.model)return;
    if(!this._rooms){
      const style=node('style','',STYLE);this._notice=node('p','notice');this._rooms=node('div','rooms');this._empty=node('p','empty');
      this.shadowRoot.append(style,this._notice,this._rooms,this._empty);this._roomNodes=new Map();
    }
    this._notice.textContent=this.t('Cube unavailable. Measurements are last reported values; commands are disabled.');this._notice.hidden=this.model.connected;
    const areas=groupAreas(this.model.devices,this.order),keys=new Set(areas.map(area=>area.id));
    for(const [key,room] of this._roomNodes)if(!keys.has(key)){room.section.remove();this._roomNodes.delete(key);}
    let previous=null;
    for(const area of areas){
      let room=this._roomNodes.get(area.id);
      if(!room){
        const section=node('section','room');section.dataset.room=area.id;
        const header=node('header'),name=node('h2'),temperature=node('div','temperature'),demand=node('span','demand'),count=node('span','count'),list=node('div');
        demand.dataset.demand='';header.append(name,temperature,demand,count);section.append(header,list);
        room={section,name,temperature,demand,count,list,rows:new Map()};this._roomNodes.set(area.id,room);
      }
      // Do not reappend existing nodes: that drops focus in native browsers.
      const next=previous?previous.nextElementSibling:this._rooms.firstElementChild;
      if(next!==room.section)this._rooms.insertBefore(room.section,next);previous=room.section;
      room.name.textContent=area.id==='__none'?this.t('No area'):area.name;room.name.title=room.name.textContent;
      room.count.textContent=this.t('{count} devices',{count:area.devices.length});
      this._summary(area,room);
      const addresses=new Set(area.devices.map(d=>d.address));
      for(const [address,row] of room.rows)if(!addresses.has(address)){row.remove();room.rows.delete(address);}
      let prior=null;
      for(const d of area.devices){
        let row=room.rows.get(d.address);
        if(!row){row=node('button','device-row');row.type='button';row.dataset.device=d.address;row.append(icon('mdi:access-point'),node('span','name'),node('span','reading'),node('span','alerts'));row.addEventListener('click',()=>this.open(d.address));room.rows.set(d.address,row);}
        const nextRow=prior?prior.nextElementSibling:room.list.firstElementChild;if(nextRow!==row)room.list.insertBefore(row,nextRow);prior=row;
        this._row(d,row);
      }
    }
    this._empty.hidden=areas.length>0;this._empty.textContent=this.t('No devices match this filter.');
  }
  _summary(area,room){
    const key=area.id==='__none'?'unassigned':area.id.startsWith('mqtt-room:')?'room:'+area.name:area.id;
    const entry=this.model.entityRegistry?.find(e=>e.platform==='local_max_cube'&&e.unique_id?.endsWith('_heating_demand')&&this.hass.states[e.entity_id]?.attributes?.room_key===key);
    const state=this.hass.states[entry?.entity_id],attrs=state?.attributes||{};
    // Native demand groups by device area, not entity area overrides. Do not
    // attribute its result to a visibly different collection of thermostats.
    const nativeKey=d=>{const areaId=this.model.deviceRegistry[d.id]?.area_id;if(areaId&&this.model.areas[areaId])return areaId;const room=this.state(d,'room');return room&&!['unknown','unavailable',''].includes(room.state)?'room:'+room.state:'unassigned';};
    const climates=area.devices.filter(d=>d.entities.climate),nativeDevices=this.model.devices.filter(d=>d.entities.climate&&nativeKey(d)===key);
    const membership=climates.length===nativeDevices.length&&climates.every(d=>nativeDevices.some(other=>other.address===d.address));
    const demand=this.model.connected&&membership&&['on','off'].includes(state?.state)?state.state:null;
    const demandText=this.t('Demand')+': '+this.t(demand==='on'?'On':demand==='off'?'Off':'Unavailable');
    room.demand.className='demand'+(demand==='on'?' on':'');room.demand.replaceChildren(icon('mdi:fire'),document.createTextNode(demandText));
    // Keep a known wall source selected even when stale; never fall back silently.
    const wall=climates.find(d=>Number(d.attributes.device_type)===3);
    const source=wall||(climates.length===1?climates[0]:null),fresh=source&&this.model.connected&&source.status==='Online'&&number(source.attributes.age_seconds)!==null&&number(source.attributes.age_seconds)<=(number(attrs.stale_seconds)??900);
    const nativeCurrent=this.model.connected&&membership?number(attrs.current_temperature):null,nativeTarget=this.model.connected&&membership?number(attrs.target_temperature):null;
    // A native null is intentional (freshness/coverage), not missing UI data.
    const current=entry?nativeCurrent:fresh?number(source.state?.attributes.current_temperature):null;
    const target=entry?nativeTarget:fresh?number(source.state?.attributes.temperature):null;
    room.temperature.replaceChildren(document.createTextNode(current===null?'—':this.number(current)+' °C'),node('span','target',' → '+(target===null?'—':this.number(target)+' °C')));
    room.temperature.title=this.t('Current temperature')+' → '+this.t('Target temperature');
  }
  _row(d,row){
    const climate=!!d.entities.climate,window=!!d.entities.window,type=Number(d.attributes.device_type),attrs=d.state?.attributes||{};
    row.className='device-row'+(d.status!=='Online'?' offline':'');row.setAttribute('aria-label',this.t('Open {name}',{name:d.name}));
    row.firstElementChild.setAttribute('icon',window?(d.state?.state==='on'?'mdi:window-open-variant':'mdi:window-closed-variant'):type===3?'mdi:thermostat':climate?'mdi:radiator':d.entities.button?'mdi:gesture-tap-button':'mdi:access-point');
    row.querySelector('.name').textContent=d.name;
    const value=v=>number(v)===null?'—':this.number(Number(v));
    const reading=climate?`${value(attrs.current_temperature)} → ${value(attrs.temperature)} °C`:window?this.t(d.state?.state==='on'?'Open':d.state?.state==='off'?'Closed':'Unknown'):this.t(d.status);
    row.querySelector('.reading').textContent=reading;
    const alerts=[];
    if(d.status!=='Online')alerts.push(['mdi:cloud-off-outline',this.t(d.status)]);
    if(this.state(d,'battery')?.state==='on')alerts.push(['mdi:battery-alert-variant-outline',this.t('Low battery')]);
    if(this.state(d,'rf_error')?.state==='on')alerts.push(['mdi:access-point-off',this.t('Radio error')]);
    if(d.attributes.command_status&&!['idle','confirmed','device_confirmed','acknowledged'].includes(d.attributes.command_status))alerts.push(['mdi:information-outline',this.t('Command status')]);
    row.querySelector('.alerts').replaceChildren(...alerts.map(([name,label])=>{const el=icon(name);el.className='warn';el.title=label;return el;}));
    row.title=[d.name,reading,this.t(d.status),...alerts.map(([,label])=>label)].join(' · ');
  }
}
if(!customElements.get('max-rooms-panel-vcd38c78ae888'))customElements.define('max-rooms-panel-vcd38c78ae888',MaxRoomsPanel);
