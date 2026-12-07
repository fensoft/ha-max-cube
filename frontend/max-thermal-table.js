/* Persistent read-only thermal results. Never infer current evidence from history. */
const metrics=[['heating_rate','Heating (°C/h)','Heating'],['cooling_rate','Cooling (°C/h)','Cooling'],['reaction_minutes','Reaction (min)','Reaction'],['residual_rise','Residual rise (°C)','Residual rise']];
export const MESSAGES=['Outdoor now: {temperature}','Indoor − outdoor','Current band','Observed temperature bands','Without outdoor context','Observed indoor','Observed outdoor','No observations'];
const el=(tag,text)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;return item;};
const number=value=>typeof value==='number'&&Number.isFinite(value);
let historyId=0;
const TABS_STYLE=`.thermal-context .thermal-band-caption{font-size:12px;color:var(--secondary-text-color);margin:12px 0 6px}.thermal-context .thermal-band-tabs{display:flex;flex-wrap:wrap;gap:6px;max-width:100%;margin:6px 0 12px}.thermal-context .thermal-band-tabs button{font:inherit;font-size:13px;line-height:1.35;min-height:44px;min-width:0;max-width:100%;padding:8px 10px;border:1px solid var(--divider-color,#455);border-radius:8px;white-space:normal;overflow-wrap:anywhere;cursor:pointer;background:transparent;color:var(--secondary-text-color)}.thermal-context .thermal-band-tabs button[aria-selected=true]{border-color:var(--primary-color,#40a9c9);box-shadow:inset 0 -2px 0 var(--primary-color,#40a9c9);font-weight:600;color:var(--primary-text-color)}.thermal-context .thermal-band-tabs button:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:2px}.thermal-context .thermal-band-panel[hidden]{display:none!important}`;
const NARROW_STYLE=`
.thermal-context > .scroll,.thermal-context .thermal-history .scroll{overflow:visible}
.thermal-context .thermal-summary-table,.thermal-context .thermal-detail-table{display:block;width:100%;min-width:0}
.thermal-context .thermal-summary-table > thead,.thermal-context .thermal-detail-table > thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.thermal-context .thermal-summary-table > tbody,.thermal-context .thermal-detail-table > tbody{display:block;width:100%}
.thermal-context .thermal-summary-table > tbody > [data-current-profile]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px;margin-top:12px;padding:14px 12px;border:1px solid var(--divider-color,#455);border-bottom:0;border-radius:12px 12px 0 0;background:var(--secondary-background-color,rgba(127,127,127,.06))}
.thermal-context .thermal-summary-table td,.thermal-context .thermal-detail-table td{display:block;min-width:0;max-width:none;width:auto;padding:0;border:0;white-space:normal;font-size:14px;line-height:1.5;overflow-wrap:anywhere}
.thermal-context [data-current-profile] > td::before,.thermal-context .thermal-detail-table td::before{content:attr(data-label);display:block;margin-bottom:4px;font-size:12px;font-weight:400;line-height:1.4;color:var(--secondary-text-color);white-space:normal;overflow-wrap:normal}
.thermal-context [data-current-profile] > td:first-child{grid-column:1/-1;font-size:18px;font-weight:600}
.thermal-context [data-current-profile] > td:nth-child(2){grid-column:1/-1;font-size:13px;color:var(--secondary-text-color);padding-bottom:10px;border-bottom:1px solid var(--divider-color,#455)}
.thermal-context [data-current-profile] > td:nth-child(n+3):nth-child(-n+6){display:grid;grid-template-rows:1fr auto;font-size:20px;font-variant-numeric:tabular-nums}
.thermal-context [data-current-profile] > td:last-child{grid-column:1/-1;font-size:12px;color:var(--secondary-text-color);padding-top:10px;border-top:1px solid var(--divider-color,#455)}
.thermal-context [data-current-profile] > td:first-child::before,.thermal-context [data-current-profile] > td:nth-child(2)::before,.thermal-context [data-current-profile] > td:last-child::before,.thermal-context .thermal-detail-table td:first-child::before{display:none}
.thermal-context .thermal-summary-table > tbody > .thermal-history-row{display:block;padding:0 12px;margin-bottom:12px;border:1px solid var(--divider-color,#455);border-top:0;border-radius:0 0 12px 12px;background:var(--secondary-background-color,rgba(127,127,127,.06))}
.thermal-context .thermal-summary-table .thermal-detail-cell{padding:0}
.thermal-context .thermal-history-row summary{min-height:44px;padding:11px 0;font-size:13px;line-height:1.6}
.thermal-context .thermal-history h3{font-size:14px;line-height:1.5;overflow-wrap:anywhere}
.thermal-context .thermal-detail-table > tbody > tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px 0;border-bottom:1px solid var(--divider-color,#455)}
.thermal-context .thermal-detail-table td:first-child{grid-column:1/-1;font-weight:600}
`;
export const THERMAL_TABLE_STYLE=`.thermal-context{min-width:0;container:thermal-profiles / inline-size}.thermal-context .scroll{max-width:100%;overflow:auto}.thermal-context table{min-width:660px}.thermal-context .thermal-detail-table{min-width:760px}.thermal-context details{margin:0;padding:0;border:0}.thermal-context summary:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}.thermal-context .thermal-context-line{font-size:11px;color:var(--secondary-text-color);display:block}.thermal-context .thermal-history{padding:10px 0}.thermal-context .thermal-outdoor{margin:0 0 12px;font-size:12px}.thermal-context td:last-child{min-width:0}.thermal-context [data-current-profile] td:nth-child(2){white-space:pre-line}.thermal-context .thermal-detail-cell{padding-top:0}${TABS_STYLE}@container thermal-profiles (max-width:760px){${NARROW_STYLE}}@supports not (container-type:inline-size){@media(max-width:760px){${NARROW_STYLE}}}`;

export class ThermalTable{
  constructor(host){
    this.host=host;host.classList.add('thermal-context');this.rooms=new Map();
    this.outdoor=el('p');this.outdoor.className='thermal-outdoor';this.scroll=el('div');this.scroll.className='scroll';this.scroll.tabIndex=0;
    this.table=el('table');this.table.className='thermal-summary-table';this.head=el('tr');const thead=el('thead');thead.append(this.head);this.body=el('tbody');this.table.append(thead,this.body);this.scroll.append(this.table);host.append(this.outdoor,this.scroll);
  }
  reset(){this.body.replaceChildren();this.rooms.clear();}
  format(value,unit=''){return number(value)?value.toLocaleString(this.lang,{maximumFractionDigits:2})+(unit?' '+unit:''):'—';}
  band(value){return number(value?.lower)&&number(value?.upper)?`${this.format(value.lower)}–${this.format(value.upper)} °C`:'—';}
  count(profile,key){const aliases={heating_rate:'heating',cooling_rate:'cooling',reaction_minutes:'reaction',residual_rise:'residual'};return profile?.sample_counts?.[key]??profile?.sample_counts?.[aliases[key]]??0;}
  confidence(profile){return this.t(({high:'High',medium:'Medium',low:'Low'})[profile?.confidence]||'Not enough evidence');}
  range(values){return Array.isArray(values)&&values.length===2&&values.every(number)?`${this.format(values[0])}–${this.format(values[1])} °C`:'—';}
  cells(row,values,tag='td',labels=[]){while(row.children.length<values.length)row.append(el(tag));values.forEach((value,i)=>{const cell=row.children[i];if(cell.textContent!==value)cell.textContent=value;if(tag==='th')cell.scope='col';else if(labels[i]!==undefined&&cell.dataset.label!==labels[i])cell.dataset.label=labels[i];});}
  evidence(profile){return metrics.map(([key,,label])=>`${this.t(label)}: ${this.count(profile,key)}`).join(' · ')+' · '+this.confidence(profile);}
  history(profile,block){
    if(!block){
      block=el('div');block.className='thermal-history';const evidence=el('p'),scroll=el('div'),table=el('table'),head=el('tr'),thead=el('thead'),body=el('tbody');scroll.className='scroll';scroll.tabIndex=0;table.className='thermal-detail-table';thead.append(head);table.append(thead,body);scroll.append(table);block.append(evidence,scroll);const rows=metrics.map(()=>{const row=el('tr');body.append(row);return row;});block._thermalHistory={evidence,scroll,head,rows};
    }
    const refs=block._thermalHistory,labels=['',this.t('Value'),this.t('Samples'),this.t('Observed indoor'),this.t('Observed outdoor')];
    this.cells(refs.head,labels,'th');refs.evidence.textContent=profile?this.evidence(profile):this.t('No observations');refs.scroll.hidden=!profile;
    for(const [i,[key,label]] of metrics.entries()){const range=profile?.ranges?.[key];this.cells(refs.rows[i],[this.t(label),this.format(profile?.[key]),String(this.count(profile,key)),this.range(range?.indoor),this.range(range?.outdoor)],'td',labels);}
    return block;
  }
  selectHistory(record,key){
    if(!record.tabs.has(key))return;record.selected=key;
    for(const [candidate,tab] of record.tabs){const selected=candidate===key;tab.button.setAttribute('aria-selected',String(selected));tab.button.tabIndex=selected?0:-1;tab.panel.hidden=!selected;}
  }
  historyKey(record,key,event){
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();const keys=record.order,index=keys.indexOf(key),rtl=getComputedStyle(record.tabList).direction==='rtl';
    const step=(event.key==='ArrowRight'?1:-1)*(rtl?-1:1);
    const next=event.key==='Home'?0:event.key==='End'?keys.length-1:(index+step+keys.length)%keys.length;
    this.selectHistory(record,keys[next]);record.tabs.get(keys[next]).button.focus();
  }
  historyTabs(record,room,legacy,locale){
    if(!record.tabs){record.tabs=new Map();record.caption=el('p');record.caption.className='thermal-band-caption';record.tabList=el('div');record.tabList.className='thermal-band-tabs';record.tabList.setAttribute('role','tablist');record.tabList.setAttribute('aria-orientation','horizontal');record.panels=el('div');record.history.append(record.caption,record.tabList,record.panels);}
    record.caption.textContent=this.t('Indoor − outdoor');record.tabList.setAttribute('aria-label',this.t('Indoor − outdoor')+' · '+room.name);
    const profiles=[...new Map((room.condition_profiles||[]).filter(p=>number(p.lower)&&number(p.upper)&&p.upper>p.lower).map(p=>[p.lower+':'+p.upper,p])).values()].sort((a,b)=>a.lower-b.lower||a.upper-b.upper);
    const items=profiles.map(profile=>({key:profile.lower+':'+profile.upper,title:this.band(profile),profile}));items.push({key:'legacy',title:this.t('Without outdoor context'),profile:legacy});
    const keys=new Set(items.map(item=>item.key)),active=record.tabList.getRootNode().activeElement;let restoreFocus=false;
    for(const [key,tab] of record.tabs)if(!keys.has(key)){restoreFocus ||= active===tab.button||tab.panel.contains(active);tab.button.remove();tab.panel.remove();record.tabs.delete(key);}
    for(const [index,item] of items.entries()){
      let tab=record.tabs.get(item.key);
      if(!tab){const id='thermal-band-'+(++historyId),button=el('button'),panel=el('div');button.type='button';button.id=id+'-tab';panel.id=id+'-panel';button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.className='thermal-band-panel';panel.hidden=true;button.addEventListener('click',()=>this.selectHistory(record,item.key));button.addEventListener('keydown',event=>this.historyKey(record,item.key,event));record.tabList.insertBefore(button,record.tabList.children[index]||null);record.panels.insertBefore(panel,record.panels.children[index]||null);tab={button,panel};record.tabs.set(item.key,tab);}
      tab.button.textContent=item.title;tab.button.title=this.t('Indoor − outdoor')+': '+item.title;
      const signature=JSON.stringify([locale,item.profile]);if(tab.signature!==signature){tab.signature=signature;tab.content=this.history(item.profile,tab.content);if(tab.content.parentElement!==tab.panel)tab.panel.append(tab.content);}
    }
    record.order=items.map(item=>item.key);
    if(!record.tabs.has(record.selected)){const current=room.current_condition?.lower+':'+room.current_condition?.upper;record.selected=record.tabs.has(current)?current:record.order[0];}
    this.selectHistory(record,record.selected);if(restoreFocus)record.tabs.get(record.selected).button.focus();
  }
  update(thermal,{t,lang,sources,statuses}){
    this.t=t;this.lang=lang;this.outdoor.textContent=t('Outdoor now: {temperature}',{temperature:this.format(thermal?.outdoor_temperature,'°C')});
    const labels=['Room','Temperature / source',...metrics.map(([,label])=>label),'Evidence / confidence'].map(message=>t(message));this.cells(this.head,labels,'th');
    const historyLocale=[lang,...MESSAGES.map(message=>t(message)),...metrics.flatMap(([,label,name])=>[t(label),t(name)]),...['Value','Samples','High','Medium','Low','Not enough evidence'].map(message=>t(message))];
    const present=new Set();
    for(const room of thermal?.rooms||[]){
      present.add(room.key);let record=this.rooms.get(room.key);
      if(!record){const row=el('tr');row.dataset.currentProfile='';const detailRow=el('tr'),cell=el('td');detailRow.className='thermal-history-row';cell.colSpan=7;cell.className='thermal-detail-cell';const details=el('details');details.dataset.thermalRoomDetails=room.key;const summary=el('summary'),history=el('div');details.append(summary,history);cell.append(details);detailRow.append(cell);this.body.append(row,detailRow);record={row,detailRow,details,summary,history};this.rooms.set(room.key,record);}
      record.row.hidden=false;record.detailRow.hidden=false;
      const current=number(thermal?.outdoor_temperature)&&room.current_condition?room.current_profile:null;
      const source=sources[room.temperature_source]?t(sources[room.temperature_source]):room.temperature_source||t('Unavailable');
      this.cells(record.row,[room.name,`${this.format(room.temperature,'°C')} · ${source}\n${t('Indoor − outdoor')}: ${this.format(number(thermal?.outdoor_temperature)?room.temperature_delta:null,'°C')} · ${t('Current band')}: ${this.band(number(thermal?.outdoor_temperature)?room.current_condition:null)}`,...metrics.map(([key])=>this.format(current?.[key])),`${this.evidence(current)} · ${t(statuses[room.status]||'Unavailable')}`],'td',labels);
      record.summary.textContent=t('Observed temperature bands')+' · '+room.name;
      const legacy=Object.hasOwn(room,'unconditioned_profile')?room.unconditioned_profile:Object.hasOwn(room,'current_profile')?null:room;
      this.historyTabs(record,room,legacy,historyLocale);
    }
    for(const [key,record] of this.rooms)if(!present.has(key)){
      const retained=record.details.open||record.details.matches(':focus-within');
      if(retained){this.cells(record.row,[t('Unavailable'),'—',...metrics.map(()=>'—'),'—'],'td',labels);}
      else{record.row.remove();record.detailRow.remove();this.rooms.delete(key);}
    }
  }
}
