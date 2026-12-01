/* Independent reader for MAX! home automation's .max format.
 * Format references: Dmitry Kazakov's MAX_Cube_Configuration.Read,
 * ELV_MAX_Cube_Client.Stream_IO and Topology.Get_Topology (version 5.0):
 * https://www.dmitry-kazakov.de/ada/max_home_automation.htm
 * Settings are exposed only when explicitly requested by the caller. */
export const MAX_BACKUP_BYTES = 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
const encoder = new TextEncoder();
export function validateImportName(name) {
  if (typeof name !== 'string' || !name.length || encoder.encode(name).length > 255 || /[\u0000-\u001f\u007f-\u009f]/u.test(name)) throw Error('Names must contain 1–255 UTF-8 bytes and no control characters.');
  return name;
}
class Reader {
  constructor(bytes) { this.bytes=bytes; this.position=0; }
  take(length) {
    if (!Number.isInteger(length) || length < 0 || this.position + length > this.bytes.length) throw Error('Truncated .max backup.');
    const result=this.bytes.subarray(this.position,this.position+length); this.position+=length; return result;
  }
  byte() { return this.take(1)[0]; }
  natural() {
    let value=0;
    for(let i=0;i<5;i++) {const b=this.byte();value+=(b & 127)*2**(i*7);if(value>0x7fffffff) break;if(b<128)return value;}
    throw Error('Invalid .max integer.');
  }
  text(length) { try {return decoder.decode(this.take(length));} catch(error) {throw Error('Invalid or truncated UTF-8 text in .max backup.',{cause:error});} }
  address() { const value=[...this.take(3)].map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase(); if(value==='000000'||value==='FFFFFF')throw Error('Invalid device address.'); return value; }
  serial() { const value=this.text(10); if(!/^[A-Z0-9]{10}$/.test(value))throw Error('Invalid device serial number.'); return value; }
  end() { if(this.position!==this.bytes.length)throw Error('Unexpected trailing data in .max backup.'); }
}
function addUnique(map, record) {
  if(map.has(record.address))throw Error('Duplicate device address in .max backup: '+record.address);
  map.set(record.address,record);
}
function topology(bytes) {
  const r=new Reader(bytes),rooms=new Map([[0,'']]),devices=new Map();
  if(r.byte()!==86 || r.byte()!==2)throw Error('Unsupported .max topology version.');
  // Upstream permits an empty V2 topology.
  if(r.position===bytes.length)return devices;
  const count=r.byte();
  for(let i=0;i<count;i++) {
    const id=r.byte(),name=r.text(r.byte()); r.take(3); // Master address is context only.
    if(rooms.has(id))throw Error('Duplicate room in .max topology.'); rooms.set(id,name);
  }
  const deviceCount=r.position===bytes.length ? 0 : r.byte();
  for(let i=0;i<deviceCount;i++) {
    const kind=r.byte();if(kind<1||kind>5)throw Error('Unsupported .max topology device type.');
    const address=r.address(),serial=r.serial(),name=validateImportName(r.text(r.byte())),roomId=r.byte();
    if(!rooms.has(roomId))throw Error('Unknown room in .max topology.');
    addUnique(devices,{address,serial,kind,name,room:rooms.get(roomId)});
  }
  if(r.byte()!==1)throw Error('Invalid .max topology end marker.');
  r.end();return devices;
}
const DAYS=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const validTemperature=value=>value>=4.5&&value<=30.5;
// The .max serialization uses different units/order from RF configuration.
function readSettings(r,kind,storedKind,includeSettings) {
  const temperatures={comfort_temp:r.byte()/2,eco_temp:r.byte()/2,max_temp:r.byte()/2,min_temp:r.byte()/2};
  const week_profiles={},warnings=[];
  for(const day of DAYS) {
    const count=r.byte();if(count>13)throw Error('Invalid .max schedule length.');
    const slots=[];
    for(let i=0;i<count;i++) {const word=r.byte()*256+r.byte();slots.push({temp:(word>>9)/2,until:(word&511)*5});}
    if(includeSettings) {
      let previous=0;
      const valid=slots.length>0&&slots.every(slot=>{
        const increasing=slot.until>previous;previous=slot.until;
        return increasing&&slot.until<=1440&&validTemperature(slot.temp);
      })&&previous===1440;
      if(valid) week_profiles[day]=slots.map((slot,i)=>String(slot.temp)+(i<slots.length-1?','+String(Math.floor(slot.until/60)).padStart(2,'0')+':'+String(slot.until%60).padStart(2,'0'):'')).join(',');
      else warnings.push('The '+day+' profile is empty or invalid and was omitted.');
    }
  }
  let valve;
  if(kind<=2) {
    temperatures.measurement_offset=r.byte()/2;
    temperatures.window_open_temp=r.byte()/2;
    temperatures.window_open_duration=r.natural();
    const boost_duration=r.natural(),boost_valve_position=Math.round(r.byte()*100/255),decalc=r.byte();
    valve={boost_duration,boost_valve_position,decalc_day:DAYS[decalc>>5],decalc_hour:decalc&31,max_valve_setting:Math.round(r.byte()*100/255),valve_offset:Math.round(r.byte()*100/255)};
    if(![0,5,10,15,20,25,30,60].includes(boost_duration)||boost_valve_position%5||!valve.decalc_day||valve.decalc_hour>23) {
      valve=undefined;warnings.push('Valve settings are unsupported or invalid and were omitted.');
    }
  } else {
    if(storedKind===254||storedKind===255)temperatures.measurement_offset=r.byte()/2;
    if(storedKind===254)temperatures.window_open_temp=r.byte()/2;
  }
  if(!includeSettings)return;
  if('measurement_offset' in temperatures)warnings.push('The upstream backup writer loses negative measurement offsets; a stored zero cannot recover a negative offset.');
  const {min_temp:min,max_temp:max}=temperatures;
  const valid=Object.entries(temperatures).every(([key,value])=>key==='measurement_offset'?value>=-3.5&&value<=3.5:key==='window_open_duration'?value>=0&&value<=255&&value%5===0:validTemperature(value))&&min<=max&&[temperatures.comfort_temp,temperatures.eco_temp,temperatures.window_open_temp].filter(value=>value!==undefined).every(value=>value>=min&&value<=max);
  if(!valid)warnings.push('Temperature settings are unsupported or invalid and were omitted.');
  return {temperatures:valid?temperatures:{},...(valve?{valve}:{}),week_profiles,warnings};
}
export function parseNameBackup(input,{includeSettings=false}={}) {
  const bytes=input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  if(!(bytes instanceof Uint8Array) || bytes.length>MAX_BACKUP_BYTES)throw Error('Choose a .max backup smaller than 1 MiB.');
  const r=new Reader(bytes),count=r.natural(),cookie=r.natural(),devices=new Map();
  if(count>100000 || ![count+231261,count+876361].includes(cookie))throw Error('Unsupported .max backup header.');
  for(let i=0;i<count;i++) {
    const storedKind=r.byte(),kind=storedKind>=254 ? 3 : storedKind;
    if(kind<1||kind>3)throw Error('Unsupported .max thermostat type.');
    const nameLength=r.byte(),roomLength=r.byte();r.byte(); // Room ID; name follows settings.
    const address=r.address(),serial=r.serial(),name=validateImportName(r.text(nameLength));
    const settings=readSettings(r,kind,storedKind,includeSettings);
    const room=r.text(roomLength);addUnique(devices,{address,serial,kind,name,room,...(includeSettings?{settings}:{})});
  }
  if(cookie===count+876361) {
    const records=topology(r.take(r.natural()));
    for(const record of records.values()) {
      const previous=devices.get(record.address);
      if(previous && (previous.serial!==record.serial || previous.kind!==record.kind || previous.name!==record.name || previous.room!==record.room))throw Error('Conflicting device records in .max backup: '+record.address);
      devices.set(record.address,{...previous,...record});
    }
  }
  r.end();return [...devices.values()];
}
