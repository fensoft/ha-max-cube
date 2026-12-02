import {english} from './max-localize.js?v=c411667d0fb3';
/* Standalone entity editors: no dependency on Lovelace having been loaded. */
export function backupIndicator(t=english){
  const note=document.createElement('span');note.dataset.backupIndicator='';note.title=t('Imported backup · not radio-confirmed');note.setAttribute('aria-label',note.title);note.setAttribute('role','img');note.tabIndex=0;
  note.style.cssText='display:inline-flex;align-items:center;color:var(--secondary-text-color);cursor:help;border-radius:50%;vertical-align:middle';
  const icon=document.createElement('ha-icon');icon.setAttribute('icon','mdi:information-outline');icon.setAttribute('aria-hidden','true');icon.style.setProperty('--mdc-icon-size','16px');note.append(icon);return note;
}
export function entityControls(hass,entries,submit,{backupValues={},t=english}={}){
  const container=document.createElement('div');container.dataset.entityControls='';
  const style=document.createElement('style');style.textContent=`
    [data-entity-controls] form{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--divider-color)}
    [data-entity-controls] label{flex:1;min-width:120px}[data-entity-controls] input,[data-entity-controls] select{max-width:50%;min-width:0}
    [data-backup-indicator]{display:inline-flex;align-items:center;color:var(--secondary-text-color);cursor:help;border-radius:50%}
    [data-backup-indicator] ha-icon{--mdc-icon-size:16px}
    [data-backup-indicator]:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}
  `;container.append(style);
  for(const [key,entry] of entries){
    const id=entry.entity_id,state=hass.states[id],domain=id.split('.')[0];
    if(!state||entry.disabled_by||!['number','text','select','button'].includes(domain))continue;
    const attributes=state.attributes||{},row=document.createElement('form');
    const fromBackup=['unknown','unavailable','',undefined,null].includes(state.state)&&Object.hasOwn(backupValues,key);
    const displayValue=fromBackup?backupValues[key]:state.state;
    const label=document.createElement('label');label.textContent=attributes.friendly_name||t(ENTITY_LABELS[key]||key.replaceAll('_',' '));
    const input=document.createElement(domain==='select'?'select':'input');input.id='native-'+id;label.htmlFor=input.id;
    input.disabled=state.state==='unavailable';
    let service='set_value',field='value';
    if(domain==='select'){
      service='select_option';field='option';
      for(const value of attributes.options||[]){const option=document.createElement('option');option.value=value;option.textContent=t(OPTION_LABELS[value]||value);input.append(option);}
      input.value=displayValue;
    }else{
      input.type=domain==='number'?'number':'text';input.value=['unknown','unavailable',undefined,null].includes(displayValue)?'':displayValue;
      if(domain==='number')for(const attr of ['min','max','step']){if(attributes[attr]!==undefined)input.setAttribute(attr,attributes[attr]);}
      if(domain==='number'&&attributes.step===undefined)input.step='any';
      if(domain==='text'){input.minLength=attributes.min??0;input.maxLength=attributes.max??255;if(attributes.pattern)input.pattern=attributes.pattern;}
    }
    const apply=document.createElement('button');apply.textContent=domain==='button'?t('Run'):t('Apply');apply.type='submit';apply.disabled=input.disabled||fromBackup;
    row.append(label);if(domain!=='button')row.append(input);row.append(apply);
    if(fromBackup){row.append(backupIndicator(t));apply.title=t('Use the complete temperature/valve form in the device Settings to review a physical change.');}
    row.onsubmit=event=>{
      event.preventDefault();if(!row.reportValidity()||input.disabled||fromBackup)return;
      const value=domain==='number'?Number(input.value):input.value;
      if(domain==='number'&&input.value==='')return;
      submit(key,domain,domain==='button'?'press':service,{entity_id:id,...(domain==='button'?{}:{[field]:value})});
    };
    container.append(row);
  }
  return container;
}

const ENTITY_LABELS={name:'Name',room:'Room',vacation:'Vacation',vacation_until:'Vacation until',display_mode:'Display mode',time:'Synchronize time'};
const OPTION_LABELS={Actual:'Actual temperature',Target:'Target temperature'};
export const MESSAGES=['Name','Room','Vacation','Vacation until','Display mode','Synchronize time','Actual temperature','Target temperature'];
