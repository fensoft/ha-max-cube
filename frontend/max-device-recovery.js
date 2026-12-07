// Native registry v3. Protocol compatibility is independent of the build version.
export function crc16(bytes) {
  let crc=0xffff;
  for(const byte of bytes){crc^=byte<<8;for(let i=0;i<8;i++)crc=((crc<<1)^((crc&0x8000)?0x1021:0))&0xffff;}
  return crc;
}
export function encodeRecoverySnapshot(record) {
  if(!/^[0-9A-F]{6}$/.test(record.address)||['000000','FFFFFF'].includes(record.address)||! /^[A-Z0-9]{10}$/.test(record.serial)||![1,2,3,4,5].includes(record.kind))throw Error('Unsupported backup device identity');
  const bytes=new Uint8Array(291),address=parseInt(record.address,16);
  bytes.set([3,address>>>16,(address>>>8)&255,address&255,[0,1,1,2,3,4][record.kind],0]);
  bytes[275]=record.kind;bytes.set(new TextEncoder().encode(record.serial),277);
  const crc=crc16(bytes.subarray(0,289));bytes[289]=crc>>>8;bytes[290]=crc&255;
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function recoveryReason(record,model,{requireCapacity=true}={}) {
  try{encodeRecoverySnapshot(record);}catch(error){return error.message;}
  const a=model.info||{};
  if(!model.connected)return 'Recovery requires a connected Cube';
  if(model.cubeCount!==1)return 'Recovery requires one unambiguous Cube';
  if(!['maxcube2ha-mqtt-12','maxcube2ha-mqtt-13','maxcube2ha-mqtt-14'].includes(a.firmware_protocol??a.firmware))return 'Unsupported recovery firmware';
  if(a.identity_valid!==true||a.identity_conflict||a.identity_scan_pending||!/^[0-9A-F]{6}$/i.test(a.max_radio_address||'')||['000000','FFFFFF',record.address].includes(a.max_radio_address.toUpperCase())||!a.serial_number)return 'Original Cube identity must be verified';
  if(requireCapacity&&(!Number.isInteger(a.known_devices)||!Number.isInteger(a.device_capacity)||a.known_devices<0||a.device_capacity<=a.known_devices))return 'No confirmed free device capacity';
  return '';
}

// Canonical helper messages, translated only at the presentation boundary.
export const MESSAGES = [
  "No confirmed free device capacity",
  "Original Cube identity must be verified",
  "Recovery requires a connected Cube",
  "Recovery requires one unambiguous Cube",
  "Unsupported backup device identity",
  "Unsupported recovery firmware"
];
