/** Backend-owned demand values, one persistent compact row per room. */
const node=(tag,text,attrs={})=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
const setText=(el,value)=>{const text=String(value??'—');if(el.textContent!==text)el.textContent=text;};
const columns=['Room','Demand','Current temperature','Target temperature','Missing degrees','Valve opening','Status','Details'];
const thresholds=[['valve_on','Valve ON (%)'],['valve_off','Valve OFF (%)'],['gap_on','Missing degrees ON (°C)'],['gap_off','Missing degrees OFF (°C)']];
export const MESSAGES=[...columns,...thresholds.map(([,label])=>label),'Close','Current','Source','Coverage','Rule','Criterion','No data','Data stale','Incomplete','Demand pending','Data unavailable','Valves + thermostat','Valves + temperature','Thermostat / valves','Valves AND temperature','Valves OR temperature','Valves AND thermostat','Valves OR thermostat','Thermostat → valves'];
function compactStatus(room,t){
 const flags=new Set([room.reason,...room.warnings||[]]);
 if(flags.has('Stale data'))return t('Data stale');
 if(flags.has('Device unavailable')||flags.has('Cube unavailable'))return t('Data unavailable');
 if(room.demand==null&&['current_temperature','target_temperature','temperature_deficit','valve_opening'].every(k=>room[k]==null))return t('No data');
 if(room.pending||room.reason==='Pending')return t('Demand pending');
 if(room.warnings?.length||typeof room.demand!=='boolean'||flags.has('Unknown valve')||flags.has('Waiting for data'))return t('Incomplete');
 return room.reason&&room.reason!=='Current'?t('Data unavailable'):'';
}
export const DEMAND_TABLE_STYLE=`
.room-table .demand-table{width:100%;border-collapse:collapse;min-width:0!important;table-layout:fixed!important}
.room-table .demand-table th:nth-child(n){width:auto;padding:10px 4px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.room-table .demand-table th:first-child{width:22%}
.room-table .demand-table td{height:52px;padding:8px 4px;line-height:1.3;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid var(--divider-color)}
.demand-name{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}.demand-flame{color:var(--state-binary_sensor-heat-active-color,#ed8b40);--mdc-icon-size:18px;display:inline-flex}.demand-value{display:block}.demand-status{color:var(--warning-color,#edbc73)}.demand-short-heading{display:none}
.demand-open,.demand-close{font:inherit;color:var(--primary-text-color);border:0;background:transparent;cursor:pointer;border-radius:6px}.demand-open{width:100%;min-height:36px;font-size:22px;padding:0}.demand-open:focus-visible,.demand-close:focus-visible{outline:2px solid var(--primary-color);outline-offset:-2px}
.demand-detail{box-sizing:border-box;width:min(440px,calc(100vw - 24px));max-height:85dvh;margin:auto;padding:20px;border:1px solid var(--divider-color,#556);border-radius:16px;background:var(--card-background-color,#17212d);color:var(--primary-text-color,#edf3fa);overflow:auto}.demand-detail::backdrop{background:rgba(0,0,0,.55)}
.demand-detail header{display:flex;align-items:center;gap:12px}.demand-detail h3{margin:0;flex:1;overflow-wrap:anywhere;font-size:18px}.demand-close{min-width:44px;min-height:44px}.demand-detail dl{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin:16px 0 0}.demand-detail dt{color:var(--secondary-text-color,#aab6c5)}.demand-detail dd{margin:0;overflow-wrap:anywhere}
@container(max-width:600px){
.room-table .scroll{overflow:visible}.room-table .demand-table,.room-table .demand-table thead,.room-table .demand-table tbody{display:block;width:100%;padding:0;margin:0;border:0;background:none}
.room-table .demand-table thead{position:static;height:auto;clip-path:none;overflow:visible}
.room-table .demand-table tr{display:grid!important;grid-template-columns:minmax(0,1fr) 14px 33px 33px 33px 30px 16px 24px;align-items:center;gap:3px;padding:0!important;border:0!important;background:none!important}
.room-table .demand-table th:nth-child(n),.room-table .demand-table td{display:block!important;box-sizing:border-box;min-width:0;max-width:none;width:auto!important;padding:0!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px!important}
.room-table .demand-table td{height:52px;align-content:center;grid-area:auto!important;line-height:1.3;border:0!important}.room-table .demand-table tbody{border-bottom:1px solid var(--divider-color)}.room-table .demand-table th{height:28px;align-content:center;font-size:11px!important;color:var(--secondary-text-color)}
.room-table .demand-table td::before{display:none!important}.demand-long-heading{display:none}.demand-short-heading{display:inline}.demand-flame{--mdc-icon-size:14px}
}
`;
export class RoomDemandTable{
 constructor(host){
  this.host=host;this.rows=new Map();this.headers=[];
  this.empty=node('p');this.scroll=node('div',undefined,{class:'scroll',tabindex:'0'});this.table=node('table',undefined,{class:'demand-table',role:'table','aria-colcount':columns.length});
  const head=node('tr',undefined,{role:'row'}),thead=node('thead',undefined,{role:'rowgroup'}),short=['','🔥','°','→ °','Δ °','%','⚠',''];
  columns.forEach((label,i)=>{const th=node('th',undefined,{scope:'col',role:'columnheader','aria-colindex':i+1}),full=node('span',undefined,{class:'demand-long-heading'});th.append(full,node('span',short[i],{class:'demand-short-heading','aria-hidden':'true'}));head.append(th);this.headers.push([th,full,label]);});
  thead.append(head);this.table.append(thead);this.scroll.append(this.table);
  this.dialog=node('dialog',undefined,{class:'demand-detail'});const header=node('header');this.heading=node('h3');this.closeButton=node('button','×',{type:'button',class:'demand-close'});header.append(this.heading,this.closeButton);this.facts=node('dl');this.detailFields=new Map();this.dialog.append(header,this.facts);
  this.closeButton.addEventListener('click',()=>this.close());this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});host.append(this.empty,this.scroll,this.dialog);
  this.dialog.addEventListener('click',event=>{
   if(event.target!==this.dialog)return;
   const bounds=this.dialog.getBoundingClientRect();
   if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)this.close();
  });
 }
 close(){this.selected=null;if(this.dialog.open)this.dialog.close();if(this.opener?.isConnected)this.opener.focus();this.opener=null;}
 reset(){this.close();for(const row of this.rows.values())row.group.remove();this.rows.clear();this.empty.hidden=false;this.scroll.hidden=true;}
 create(key){
  const el=node('tr',undefined,{role:'row','data-demand-row':key}),cells=new Map();
  columns.forEach((label,i)=>{const td=node('td',undefined,{role:'cell','data-column':label,'aria-colindex':i+1}),value=node('span',undefined,{class:'demand-value','data-demand-value':''});td.append(value);el.append(td);cells.set(label,{td,value});});
  cells.get('Room').value.classList.add('demand-name');cells.get('Room').td.dataset.demandFact='Criterion';cells.get('Status').td.classList.add('demand-status');
  const flame=node('ha-icon',undefined,{icon:'mdi:fire',class:'demand-flame','aria-hidden':'true'});cells.get('Demand').value.append(flame);
  const button=node('button','›',{type:'button',class:'demand-open','aria-haspopup':'dialog'});cells.get('Details').value.append(button);button.addEventListener('click',()=>{this.selected=key;this.opener=button;this.paintDetails();if(!this.dialog.open)this.dialog.showModal();this.closeButton.focus();});
  el.addEventListener('click',event=>{if(!button.contains(event.target))button.click();});
  const group=node('tbody',undefined,{role:'rowgroup','data-demand-group':key});group.append(el);this.table.append(group);const row={key,el,group,cells,flame,button};this.rows.set(key,row);return row;
 }
 paint(row,room,ctx){
  const {t,temperature,sourceLabel,ruleLabel,statusLabel}=ctx;row.room=room;row.ctx=ctx;
  row.explanation=[room.reason==='Current'?null:room.reason,...room.warnings||[]].filter((v,i,a)=>v&&a.indexOf(v)===i).map(statusLabel).join(' · ');row.status=compactStatus(room,t);
  const compact=value=>temperature(value).replace(/\s*°C$/u,'°'),values={Room:room.name,'Current temperature':compact(room.current_temperature),'Target temperature':compact(room.target_temperature),'Missing degrees':compact(room.temperature_deficit),'Valve opening':room.valve_opening==null?'—':`${room.valve_opening}%`,Status:row.status?'⚠':''};
  for(const [label,cell] of row.cells){cell.td.dataset.label=t(label);if(label!=='Demand'&&label!=='Details')setText(cell.value,values[label]);}
  row.flame.hidden=room.demand!==true;row.cells.get('Demand').td.setAttribute('aria-label',`${t('Demand')}: ${t(typeof room.demand!=='boolean'?'Unavailable':room.demand?'On':'Off')}`);
  row.cells.get('Room').td.title=`${room.name} · ${t('Source')}: ${sourceLabel(room)} · ${t('Rule')}: ${ruleLabel(room.rule)}`;
  row.cells.get('Status').td.title=[row.status,row.explanation].filter(Boolean).join(' · ');row.cells.get('Status').td.setAttribute('aria-label',row.status||t('Current'));row.button.setAttribute('aria-label',`${t('Details')}: ${room.name}`);
 }
 paintDetails(){
  const row=this.rows.get(this.selected);if(!row)return;const {room,ctx}=row,{t,temperature,criterionLabel,sourceLabel}=ctx;
  setText(this.heading,room.name);this.dialog.setAttribute('aria-label',`${t('Details')}: ${room.name}`);this.closeButton.setAttribute('aria-label',t('Close'));
  const values={'Current temperature':temperature(room.current_temperature),'Target temperature':temperature(room.target_temperature),'Missing degrees':temperature(room.temperature_deficit),'Valve opening':room.valve_opening==null?'—':`${room.valve_opening}%`,Criterion:criterionLabel(room),Source:sourceLabel(room),Coverage:`${room.known??'—'}/${room.total??'—'}`,Status:[row.status,row.explanation].filter(Boolean).join(' · ')||t('Current')};
  for(const [key,label] of thresholds)values[label]=room.rule?.[key]??'—';
  for(const [label,value] of Object.entries(values)){let field=this.detailFields.get(label);if(!field){const dt=node('dt'),dd=node('dd');this.facts.append(dt,dd);field={dt,dd};this.detailFields.set(label,field);}setText(field.dt,t(label));setText(field.dd,value);}
 }
 update(rooms,ctx){
  const current=new Set(rooms.map(r=>r.key));for(const [th,full,label] of this.headers){setText(full,ctx.t(label));th.title=ctx.t(label);th.setAttribute('aria-label',ctx.t(label));}setText(this.empty,ctx.t('Not reported'));
  for(const room of rooms){const row=this.rows.get(room.key)||this.create(room.key);this.paint(row,room,ctx);}
  for(const [key,row] of this.rows)if(!current.has(key)){row.group.remove();this.rows.delete(key);if(this.selected===key)this.close();}
  if(this.selected)this.paintDetails();this.empty.hidden=this.rows.size>0;this.scroll.hidden=!this.rows.size;
 }
}
