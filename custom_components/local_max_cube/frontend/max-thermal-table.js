/* Persistent historical thermal reporting. History is never current evidence or control. */
const metrics=[['heating_rate','Heating (°C/h)','Heating'],['cooling_rate','Cooling (°C/h)','Cooling'],['reaction_minutes','Reaction (min)','Reaction'],['residual_rise','Residual rise (°C)','Residual rise']];
export const MESSAGES=['Outdoor now: {temperature}','Indoor − outdoor','Current band','Observed temperature bands','Without outdoor context','Observed indoor','Observed outdoor','No observations'];
MESSAGES.push('Other radiators: {open}/{total} · openings: {opening}%','Room valves: {open}/{total} · mean opening: {opening}%','Return water: {temperature}','Without network context','Network context unavailable');
MESSAGES.push('View details','Advanced details','Observed heating','Observed cooling','{change} °C in one hour','Not enough measurements yet','Learning paused','Waiting for complete network data','Missing valve data: {rooms}','Room valves: {opening}% · Other radiators: {open}/{total}','Starts warming after','Rise after heating stops','Learning in progress');
MESSAGES.push(...["Similar observations", "Global history — different conditions", "Historical observations — context unavailable", "{count} observations", "Observation summary", "Observed influences", "Data limitations", "Observed range", "History", "More open room valves", "More radiators open elsewhere", "Warmer return water", "Larger indoor–outdoor gap", "Influence undetermined", "Heating change: {change} °C/h", "Cooling change: {change} °C/h", "Compared levels: {low} / {high}", "{count} comparable groups", "Saved completed observations, not live measurements.", "Observed range describes the central historical values, not a prediction interval.", "Historical associations, not causes or a prediction. Unmeasured conditions may differ."]);
const el=(tag,text)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;return item;};
const number=value=>typeof value==='number'&&Number.isFinite(value);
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
.thermal-context [data-current-profile] > td:nth-child(n+3):nth-child(-n+6){font-size:20px;font-variant-numeric:tabular-nums}
.thermal-context [data-current-profile] > td:last-child{grid-column:1/-1;font-size:12px;color:var(--secondary-text-color);padding-top:10px;border-top:1px solid var(--divider-color,#455)}
.thermal-context [data-current-profile] > td:first-child::before,.thermal-context [data-current-profile] > td:nth-child(2)::before,.thermal-context [data-current-profile] > td:last-child::before,.thermal-context .thermal-detail-table td:first-child::before{display:none}
.thermal-context .thermal-summary-table > tbody > .thermal-history-row{display:block;padding:0 12px;margin-bottom:12px;border:1px solid var(--divider-color,#455);border-top:0;border-radius:0 0 12px 12px;background:var(--secondary-background-color,rgba(127,127,127,.06))}
.thermal-context .thermal-summary-table .thermal-detail-cell{padding:0}
.thermal-context .thermal-history-row summary{min-height:44px;padding:11px 0;font-size:13px;line-height:1.6}
.thermal-context .thermal-history h3{font-size:14px;line-height:1.5;overflow-wrap:anywhere}
.thermal-context .thermal-detail-table > tbody > tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px 0;border-bottom:1px solid var(--divider-color,#455)}
.thermal-context .thermal-detail-table td:first-child{grid-column:1/-1;font-weight:600}
`;
export const THERMAL_TABLE_STYLE=`.thermal-context{min-width:0;container:thermal-profiles / inline-size}.thermal-context .scroll{max-width:100%;overflow:auto}.thermal-context table{width:100%;border-collapse:collapse}.thermal-context details{margin:0;padding:0;border:0}.thermal-context summary:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}.thermal-context .thermal-history{padding:10px 0}.thermal-context td:last-child{min-width:0}.thermal-context [data-current-profile] td:nth-child(2){white-space:pre-line}${NARROW_STYLE}
.thermal-context [data-current-profile] > td:nth-child(5),.thermal-context [data-current-profile] > td:nth-child(6){display:none!important}
.thermal-context [data-current-profile] > td:nth-child(7){border:0;padding-top:0}
.thermal-context [data-current-profile] > td:nth-child(3),.thermal-context [data-current-profile] > td:nth-child(4){font-size:18px;font-weight:600;line-height:1.55}
.thermal-context [data-current-profile] > td:nth-child(3),.thermal-context [data-current-profile] > td:nth-child(4){display:flex;flex-direction:column;justify-content:flex-start}
.thermal-context [data-current-profile] > td:nth-child(3)::before,.thermal-context [data-current-profile] > td:nth-child(4)::before{min-height:2.8em}
.thermal-context .thermal-primary-unknown{font-size:14px!important;font-weight:400!important;color:var(--secondary-text-color)}
.thermal-context [data-thermal-notice]{margin:0 0 16px;padding:12px 14px;border:1px solid var(--divider-color,#455);border-inline-start:3px solid var(--warning-color,#e9aa45);border-radius:8px;font-size:14px;line-height:1.6;overflow-wrap:anywhere}
.thermal-context [data-thermal-notice][hidden]{display:none}
.thermal-context [data-thermal-notice] a{color:var(--primary-color);margin-inline-start:10px}
.thermal-context [data-thermal-support]{display:block;margin-top:6px;color:var(--secondary-text-color);font-size:12px;font-weight:400;line-height:1.55}.thermal-context .thermal-influences{padding-inline-start:20px;margin:12px 0;line-height:1.7;font-size:13px;overflow-wrap:anywhere}.thermal-context .thermal-influences li{margin:10px 0}.thermal-context [data-learning-empty][hidden]{display:none}.thermal-context .thermal-secondary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:0 0 14px;font-size:14px;line-height:1.6}
.thermal-context .thermal-secondary span{display:block;color:var(--secondary-text-color);font-size:12px}
.thermal-context [data-thermal-advanced]{border-top:1px solid var(--divider-color,#455);padding-top:4px}
.thermal-context .thermal-technical{font-size:12px;color:var(--secondary-text-color);white-space:pre-line;overflow-wrap:anywhere;line-height:1.6}
@container thermal-profiles (min-width:700px){
.thermal-context .thermal-detail-table{display:table;table-layout:auto}
.thermal-context .thermal-detail-table > thead{display:table-header-group;position:static;width:auto;height:auto;clip-path:none;white-space:normal}
.thermal-context .thermal-detail-table > tbody{display:table-row-group}
.thermal-context .thermal-detail-table > tbody > tr{display:table-row;padding:0}
.thermal-context .thermal-detail-table td{display:table-cell;padding:10px 8px;font-size:13px;border-bottom:1px solid var(--divider-color)}
.thermal-context .thermal-detail-table td::before{display:none}
}
`;

export class ThermalTable{
  constructor(host){
    this.host=host;host.classList.add('thermal-context');this.rooms=new Map();
    this.outdoor=el('div');this.outdoor.dataset.thermalNotice='';this.outdoor.setAttribute('role','status');this.noticeText=el('span');this.noticeLink=el('a');this.noticeLink.href='/local-max-cube/devices';this.outdoor.append(this.noticeText,this.noticeLink);this.scroll=el('div');this.scroll.className='scroll';
    this.table=el('table');this.table.className='thermal-summary-table';this.head=el('tr');const thead=el('thead');thead.append(this.head);this.body=el('tbody');this.table.append(thead,this.body);this.scroll.append(this.table);host.append(this.outdoor,this.scroll);
  }
  reset(){this.body.replaceChildren();this.rooms.clear();}
  format(value,unit=''){return number(value)?value.toLocaleString(this.lang,{maximumFractionDigits:2})+(unit?' '+unit:''):'—';}
  rate(value){return number(value)?this.t('{change} °C in one hour',{change:(value>0?'+':value<0?'−':'')+this.format(Math.abs(value))}):'—';}
  count(profile,key){const aliases={heating_rate:'heating',cooling_rate:'cooling',reaction_minutes:'reaction',residual_rise:'residual'};return profile?.sample_counts?.[key]??profile?.sample_counts?.[aliases[key]]??0;}
  confidence(profile){return this.t(({high:'High',medium:'Medium',low:'Low'})[profile?.confidence]||'Not enough evidence');}
  cells(row,values,tag='td',labels=[]){while(row.children.length<values.length)row.append(el(tag));values.forEach((value,i)=>{const cell=row.children[i];if(cell.textContent!==value)cell.textContent=value;if(tag==='th')cell.scope='col';else if(labels[i]!==undefined&&cell.dataset.label!==labels[i])cell.dataset.label=labels[i];});}
  summaryMetric(room,key){
    if(room.observed_summary?.metrics?.[key])return room.observed_summary.metrics[key];
    for(const [profile,scope] of [[room,'global'],[room.current_profile,'legacy'],[room.unconditioned_profile,'global']]){
      if(number(profile?.[key]))return {value:profile[key],count:this.count(profile,key),scope,confidence:profile.confidence||'low',lower:null,upper:null};
    }
    return {value:null,count:0,scope:'none',confidence:'insufficient',lower:null,upper:null};
  }
  scope(metric){return this.t(metric.scope==='comparable'?'Similar observations':metric.scope==='global'?'Global history — different conditions':'Historical observations — context unavailable');}
  metricInfo(metric){return number(metric.value)?this.t('{count} observations',{count:metric.count})+' · '+this.confidence(metric)+' · '+this.scope(metric):'';}
  metricRange(metric,unit){return number(metric.lower)&&number(metric.upper)?this.format(metric.lower)+'–'+this.format(metric.upper)+(unit?' '+unit:''):'—';}
  metricSupport(cell,metric){if(!number(metric.value))return;const info=el('small',this.metricInfo(metric));info.dataset.thermalSupport='';cell.append(info);}
  historySummary(record,room){
    if(!record.balance){
      record.balanceTitle=el('h3');record.influenceTitle=el('h3');record.limitTitle=el('h3');record.limits=el('p');record.limits.className='thermal-technical';
      const scroll=el('div');scroll.className='scroll';scroll.tabIndex=0;record.balance=el('table');record.balance.className='thermal-detail-table';const head=el('thead'),body=el('tbody');record.balanceHead=el('tr');head.append(record.balanceHead);record.balanceRows=metrics.map(()=>{const row=el('tr');body.append(row);return row;});record.balance.append(head,body);scroll.append(record.balance);
      record.influences=el('ul');record.influences.className='thermal-influences';record.influenceRows=Array.from({length:4},()=>{const li=el('li');record.influences.append(li);return li;});record.unknownInfluences=el('p');record.unknownInfluences.className='thermal-technical';
      record.history.append(record.balanceTitle,scroll,record.influenceTitle,record.influences,record.unknownInfluences,record.limitTitle,record.limits,record.technical);
    }
    record.balanceTitle.textContent=this.t('Observation summary');record.influenceTitle.textContent=this.t('Observed influences');record.limitTitle.textContent=this.t('Data limitations');
    const labels=['',this.t('Value'),this.t('Observed range'),this.t('Samples'),this.t('History')];this.cells(record.balanceHead,labels,'th');
    for(const [i,[key,label]] of metrics.entries()){
      const metric=this.summaryMetric(room,key),unit=key==='reaction_minutes'?'min':key==='residual_rise'?'°C':'°C/h';
      this.cells(record.balanceRows[i],[this.t(label),this.format(metric.value,unit),this.metricRange(metric,unit),String(metric.count),number(metric.value)?this.scope(metric):'—'],'td',labels);
    }
    const factors=[['own_valves','More open room valves'],['other_radiators','More radiators open elsewhere'],['return_temperature','Warmer return water'],['outdoor_gap','Larger indoor–outdoor gap']];
    const unknown=[];
    for(const [i,[factor,label]] of factors.entries()){
      const effect=room.observed_summary?.influences?.find(value=>value.factor===factor);
      let text=this.t('Influence undetermined');
      if(effect?.status==='observed'&&number(effect.change)){
        const change=(effect.change>0?'+':effect.change<0?'−':'')+this.format(Math.abs(effect.change));
        const unit=factor==='other_radiators'?'':factor==='own_valves'?'%':'°C',step=factor==='own_valves'?25:factor==='return_temperature'?10:factor==='outdoor_gap'?5:0;
        const level=value=>this.format(value)+(step?'–'+this.format(Math.min(factor==='own_valves'?100:Infinity,value+step)):'')+(unit?' '+unit:'');
        text=this.t(effect.metric==='cooling_rate'?'Cooling change: {change} °C/h':'Heating change: {change} °C/h',{change})+' · '+this.t('Compared levels: {low} / {high}',{low:level(effect.lower),high:level(effect.upper)})+' · '+this.t('{count} observations',{count:effect.low_count+effect.high_count})+' · '+this.t('{count} comparable groups',{count:effect.strata});
      }
      const observed=effect?.status==='observed'&&number(effect.change);record.influenceRows[i].hidden=!observed;
      if(observed)record.influenceRows[i].textContent=this.t(label)+' · '+text;else unknown.push(this.t(label));
    }
    record.influences.hidden=unknown.length===factors.length;record.unknownInfluences.hidden=!unknown.length;record.unknownInfluences.textContent=this.t('Influence undetermined')+' : '+unknown.join(' · ');
    record.limits.textContent=this.t('Saved completed observations, not live measurements.')+' '+this.t('Observed range describes the central historical values, not a prediction interval.')+' '+this.t('Historical associations, not causes or a prediction. Unmeasured conditions may differ.');
  }
  update(thermal,{t,lang,sources,statuses}){
    this.t=t;this.lang=lang;
    const rooms=thermal?.rooms||[],missing=rooms.filter(room=>room.status==='incomplete_coverage').map(room=>room.name),blocked=rooms.some(room=>room.network_context_required&&!room.current_network),paused=thermal?.settings?.enabled===false;
    this.outdoor.hidden=!paused&&!blocked;this.noticeText.textContent=paused?t('Learning paused'):t('Waiting for complete network data')+(missing.length?' · '+t('Missing valve data: {rooms}',{rooms:missing.join(', ')}):'');this.noticeLink.textContent=t('Devices');this.noticeLink.hidden=paused||!missing.length;
    const labels=['Room','Temperature / source','Observed heating','Observed cooling','Starts warming after','Rise after heating stops','Status'].map(message=>t(message));this.cells(this.head,labels,'th');for(const i of [4,5])this.head.children[i].hidden=true;
    const present=new Set();
    for(const room of thermal?.rooms||[]){
      present.add(room.key);let record=this.rooms.get(room.key);
      if(!record){const row=el('tr');row.dataset.currentProfile='';const detailRow=el('tr'),cell=el('td');detailRow.className='thermal-history-row';cell.colSpan=7;cell.className='thermal-detail-cell';const details=el('details');details.dataset.thermalRoomDetails=room.key;const summary=el('summary'),history=el('div'),advanced=el('details'),advancedSummary=el('summary'),technical=el('p'),secondary=el('div');advanced.dataset.thermalAdvanced='';technical.className='thermal-technical';secondary.className='thermal-secondary';const secondaryLabels=[],secondaryValues=[];for(let i=0;i<2;i++){const field=el('div'),label=el('span'),value=el('strong');field.append(label,value);secondary.append(field);secondaryLabels.push(label);secondaryValues.push(value);}const empty=el('p');empty.dataset.learningEmpty='';advanced.append(advancedSummary,history);details.append(summary,empty,secondary,advanced);cell.append(details);detailRow.append(cell);this.body.append(row,detailRow);record={row,detailRow,details,summary,history,advanced,advancedSummary,technical,empty,secondaryLabels,secondaryValues};this.rooms.set(room.key,record);}
      record.row.hidden=false;record.detailRow.hidden=false;
      const observations=Object.fromEntries(metrics.map(([key])=>[key,this.summaryMetric(room,key)])),current=Object.fromEntries(metrics.map(([key])=>[key,observations[key].value]));
      const source=sources[room.temperature_source]?t(sources[room.temperature_source]):room.temperature_source||t('Unavailable');
      const hasEvidence=Object.values(observations).some(metric=>number(metric.value));
      this.cells(record.row,[room.name,this.format(room.temperature,'°C'),this.rate(current?.heating_rate),this.rate(current?.cooling_rate),'','',paused?t('Learning paused'):['observing','insufficient_data','insufficient','waiting'].includes(room.status)?t('Learning in progress'):t(statuses[room.status]||'Unavailable')],'td',labels);
      for(const [index,key] of [[2,'heating_rate'],[3,'cooling_rate']]){record.row.children[index].dataset.label=t(index===2?'Observed heating':'Observed cooling');record.row.children[index].classList.toggle('thermal-primary-unknown',!number(current?.[key]));this.metricSupport(record.row.children[index],observations[key]);}
      for(const i of [4,5])record.row.children[i].hidden=true;
      record.summary.textContent=t('View details');record.summary.setAttribute('aria-label',t('View details')+' · '+room.name);record.advancedSummary.textContent=t('Advanced details');record.advancedSummary.setAttribute('aria-label',t('Advanced details')+' · '+room.name);
      record.secondaryLabels[0].textContent=t('Starts warming after');record.secondaryLabels[1].textContent=t('Rise after heating stops');record.secondaryValues[0].textContent=number(current?.reaction_minutes)?this.format(current.reaction_minutes,'min'):'—';record.secondaryValues[1].textContent=number(current?.residual_rise)?this.format(current.residual_rise,'°C'):'—';
      record.empty.textContent=t('Learning in progress');record.empty.hidden=hasEvidence;
      this.metricSupport(record.secondaryValues[0],observations.reaction_minutes);this.metricSupport(record.secondaryValues[1],observations.residual_rise);
      record.technical.textContent=source+' · '+t('Outdoor now: {temperature}',{temperature:this.format(thermal?.outdoor_temperature,'°C')});
      this.historySummary(record,room);

    }
    for(const [key,record] of this.rooms)if(!present.has(key)){
      const retained=record.details.open||record.details.matches(':focus-within');
      if(retained){this.cells(record.row,[t('Unavailable'),'—',...metrics.map(()=>'—'),'—'],'td',labels);}
      else{record.row.remove();record.detailRow.remove();this.rooms.delete(key);}
    }
  }
}
