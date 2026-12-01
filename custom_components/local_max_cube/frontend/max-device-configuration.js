const numeric=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
export const TEMPERATURES=[
  ['comfort_temp','Comfort temperature',4.5,30.5,.5,'°C','Temperature used by the Comfort preset.'],
  ['eco_temp','Eco temperature',4.5,30.5,.5,'°C','Temperature used by the Eco preset.'],
  ['max_temp','Maximum temperature',4.5,30.5,.5,'°C','Highest target allowed by the device.'],
  ['min_temp','Minimum temperature',4.5,30.5,.5,'°C','Lowest target allowed by the device.'],
  ['measurement_offset','Measurement offset',-3.5,3.5,.5,'°C','Correction applied to the thermostat sensor.'],
  ['window_open_temp','Window-open temperature',4.5,30.5,.5,'°C','Target used during window-open handling.'],
  ['window_open_duration','Window-open duration',0,255,5,'min','Duration of the thermostat’s own temperature-drop detection.']
];
export const VALVE=[
  ['boost_duration','Boost duration',0,60,1,'min','How long boost stays active.',[0,5,10,15,20,25,30,60]],
  ['boost_valve_position','Boost valve position',0,100,5,'%','Valve opening while boost is active.'],
  ['decalc_day','Decalcification day',null,null,null,'','Weekly exercise to prevent the valve sticking.',['saturday','sunday','monday','tuesday','wednesday','thursday','friday']],
  ['decalc_hour','Decalcification hour',0,23,1,'h','Local hour for the weekly valve exercise.'],
  ['max_valve_setting','Maximum valve opening',0,100,1,'%','Limits this radiator’s maximum opening.'],
  ['valve_offset','Valve offset',0,100,1,'%','Mechanical compensation for the valve opening.']
];
export function configurationPayload(kind,values) {
  const fields=kind==='temperature'?TEMPERATURES:kind==='valve'?VALVE:null;
  if(!fields)throw Error('Unsupported configuration block.');
  const normalized=fields.map(([key,name,min,max,step,,,options])=>{
    const raw=values[key];if(raw===undefined||raw===null||String(raw).trim()==='')throw Error('Enter '+name.toLowerCase()+'. Unknown values are never filled with defaults.');
    if(options){const match=options.find(v=>String(v)===String(raw));if(match===undefined)throw Error('Invalid '+name.toLowerCase()+'.');return match;}
    const value=numeric(raw);if(value===null||value<min||value>max||Math.abs(value/step-Math.round(value/step))>1e-6)throw Error(name+' must be '+min+'–'+max+' in steps of '+step+'.');return value;
  });
  if(kind==='temperature'){
    const [comfort,eco,max,min,,window]=normalized;
    if(min>max||[comfort,eco,window].some(t=>t<min||t>max))throw Error('Comfort, Eco and window temperatures must fit the minimum/maximum limits.');
  }
  return normalized.join(',');
}
