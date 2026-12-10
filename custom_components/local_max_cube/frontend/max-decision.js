/** Persistent draft-only decision rule editor. All decisions come from Python. */
const el=(tag,text,attrs={})=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);return node;};
export const RULE_DEFAULTS={criterion:'auto',room_combine:'and',valve_on:10,valve_off:5,gap_on:.2,gap_off:0};
const defaults={use_rooms:true,aggregation:'any',min_rooms:1,use_sum:false,sum_on:1.2,sum_off:.3,combine:'or',on_delay:120,off_delay:120,min_on:180,min_off:180};
const roomDefaults={...RULE_DEFAULTS,delay_seconds:120,stale_seconds:900};
const fields={delay_seconds:['Room demand stability (seconds)',0,3600],stale_seconds:['Stale after (seconds)',30,86400],criterion:['Room criterion',{auto:'Automatic wall priority',valve:'Valve opening',temperature:'Missing degrees',both:'Valve and temperature'}],room_combine:['Room combination',{and:'AND',or:'OR'}],valve_on:['Valve ON (%)',0,100],valve_off:['Valve OFF (%)',0,100],gap_on:['Missing degrees ON (°C)',0,30],gap_off:['Missing degrees OFF (°C)',0,30],use_rooms:['Use room decisions','check'],aggregation:['Room aggregation',{any:'Any room',count:'At least N rooms',all:'All selected rooms'}],min_rooms:['Required rooms',1,64],use_sum:['Use total missing degrees','check'],sum_on:['Total deficit ON (°C cumulative)',0,1920],sum_off:['Total deficit OFF (°C cumulative)',0,1920],combine:['Global combination',{and:'AND',or:'OR'}],on_delay:['ON stability (seconds)',0,86400],off_delay:['OFF stability (seconds)',0,86400],min_on:['Minimum ON (seconds)',0,86400],min_off:['Minimum OFF (seconds)',0,86400]};
export const MESSAGES=[...Object.values(fields).flatMap(([label,options])=>[label,...(options&&typeof options==='object'?Object.values(options):[])]),'Rules and timing','Per-room overrides','Custom room rule','Inherited defaults','Uncertain: output OFF','Apply saves simulation','Enable simulation','Suspend output control','Relay or helper','Activate saved output','Output disabled','Simulation','Active','Heat requested','Rooms idle','Stop requested, not confirmed','Target unavailable','Waiting for stability or minimum duration','Decision configuration changed','Decision output','Total deficit','Partial sum','Confirmed relay state','Desired output','Check decision rules','Target or rules changed','Reapply before activation','Output disabled without relay command','No samples yet','Independent decision rules','Rule','Cube unavailable','Remaining'];

export class DecisionRulesEditor{
  constructor(host,{t,changed},roomEditor=false){
    this.t=t;this.changed=changed;this.roomEditor=roomEditor;this.defaults=roomEditor?roomDefaults:defaults;this.scope=roomEditor?'demand':'decision';this.rows=new Map();this.inputs={};
    this.host=el('details',undefined,{['data-'+this.scope+'-rules']:''});const summaryMessage=roomEditor?'Demand settings':'Rules and timing';this.host.append(el('summary',t(summaryMessage),{'data-message':summaryMessage}));host.append(this.host);
    this.fields=el('div',undefined,{class:'fields'});this.host.append(this.fields);
    for(const key of Object.keys(this.defaults))this.inputs[key]=this.field(this.fields,key,this.defaults[key]);
    this.overrideHost=el('div');this.overrideTitle=el('h3',t('Per-room overrides'));this.overrideTitle.dataset.message='Per-room overrides';if(roomEditor)this.host.append(this.overrideTitle,this.overrideHost);
    this.host.addEventListener('change',()=>this.layout());
  }
  field(host,key,value,room=false){
    const [label,options,max]=fields[key],wrapper=el('label'),caption=el('span',this.t(label));caption.dataset.message=label;wrapper.append(caption);
    let input;
    if(options&&typeof options==='object'){
      input=el('select');for(const [value,name] of Object.entries(options)){const option=el('option',this.t(name),{value});option.dataset.message=name;input.append(option);}
    }else if(options==='check')input=el('input',undefined,{type:'checkbox'});
    else input=el('input',undefined,{type:'number',min:options,max,step:['min_rooms','on_delay','off_delay','min_on','min_off','delay_seconds','stale_seconds'].includes(key)?'1':'any'});
    input.name=key;if(!room)input.dataset[this.scope+'Field']=key;
    this.set(input,value);for(const event of ['input','change'])input.addEventListener(event,()=>this.changed());
    wrapper.append(input);host.append(wrapper);return input;
  }
  set(input,value){if(input.type==='checkbox')input.checked=!!value;else input.value=value;}
  get(input){return input.type==='checkbox'?input.checked:input.type==='number'?(input.value.trim()===''?NaN:Number(input.value)):input.value;}
  values(){
    for(const input of [...Object.values(this.inputs),...[...this.rows.values()].filter(row=>row.override.checked).flatMap(row=>Object.values(row.inputs))])if(!input.checkValidity()||(input.tagName==='SELECT'&&!input.value))throw Error('Check decision rules');
    const settings=Object.fromEntries(Object.entries(this.inputs).map(([key,input])=>[key,this.get(input)]));if(this.roomEditor)settings.room_rules=Object.create(null);
    for(const [key,row] of this.rows)if(row.override.checked)settings.room_rules[key]=Object.fromEntries(Object.entries(row.inputs).map(([key,input])=>[key,this.get(input)]));
    for(const rule of this.roomEditor?[settings,...Object.values(settings.room_rules)]:[])if(!Number.isFinite(rule.valve_on)||!Number.isFinite(rule.valve_off)||rule.valve_off>=rule.valve_on||!Number.isFinite(rule.gap_on)||!Number.isFinite(rule.gap_off)||rule.gap_off>=rule.gap_on)throw Error('Check decision rules');
    if(Object.values(settings).some(value=>typeof value==='number'&&!Number.isFinite(value))||(!this.roomEditor&&(settings.sum_off>=settings.sum_on||(!settings.use_rooms&&!settings.use_sum))))throw Error('Check decision rules');
    return settings;
  }
  reset(){for(const row of this.rows.values())row.host.remove();this.rows.clear();for(const [key,value] of Object.entries(this.defaults))this.set(this.inputs[key],value);}
  layout(){if(!this.roomEditor)this.inputs.min_rooms.closest('label').hidden=this.inputs.aggregation.value!=='count';}
  update(settings,rooms,draft){
    const saved={...this.defaults,...settings};if(!draft)for(const [key,input] of Object.entries(this.inputs))this.set(input,saved[key]);
    if(!this.roomEditor){this.layout();return;}
    const known=new Map(rooms.map(room=>[room.key,room.name]));for(const key of Object.keys(settings.room_rules||{}))if(!known.has(key))known.set(key,key+' · '+this.t('Unavailable'));
    for(const [key,row] of this.rows)if(!known.has(key)){if(draft&&row.override.checked)known.set(key,key+' · '+this.t('Unavailable'));else{row.host.remove();this.rows.delete(key);}}
    for(const [key,name] of known){
      let row=this.rows.get(key);
      if(!row){
        const host=el('details',undefined,{'data-demand-room':key}),summary=el('summary',name),label=el('label'),override=el('input',undefined,{type:'checkbox','data-demand-override':key}),caption=el('span',this.t('Custom room rule'));caption.dataset.message='Custom room rule';label.append(override,caption);const body=el('div',undefined,{class:'fields'});host.append(summary,label,body);this.overrideHost.append(host);
        row={host,summary,override,body,inputs:{}};this.rows.set(key,row);
        for(const [ruleKey,value] of Object.entries(RULE_DEFAULTS))row.inputs[ruleKey]=this.field(body,ruleKey,this.get(this.inputs[ruleKey])??value,true);
        override.addEventListener('change',()=>{body.hidden=!override.checked;this.changed();});
      }
      row.summary.textContent=name;
      if(!draft){row.override.checked=!!settings.room_rules?.[key];for(const [ruleKey,input] of Object.entries(row.inputs))this.set(input,settings.room_rules?.[key]?.[ruleKey]??saved[ruleKey]);}
      row.body.hidden=!row.override.checked;
    }
    this.layout();
  }
}

/** Shared room criteria editor: no global or relay fields. */
export class RoomDemandEditor extends DecisionRulesEditor {
  constructor(host,options){super(host,options,true);}
}
