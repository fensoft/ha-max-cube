import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeRecoverySnapshot,recoveryReason,crc16} from '../frontend/max-device-recovery.js';
const record={address:'088036',serial:'KEQ0369837',kind:3,name:'Thermostat Salon',room:'Salon'};
const model=()=>({connected:true,cubeId:'cube',cubeCount:1,info:{firmware:'maxcube2ha-mqtt-12',identity_valid:true,max_radio_address:'1810B9',serial_number:'NKF0015744',known_devices:14,device_capacity:64}});
test('native v3 identity snapshot has firmware offsets and no invented settings or observations',()=>{
 const b=Buffer.from(encodeRecoverySnapshot(record),'hex');
 assert.equal(b.length,291);assert.deepEqual([...b.subarray(0,6)],[3,8,128,54,2,0]);
 assert.ok(b.subarray(6,275).every(x=>x===0));assert.equal(b[275],3);assert.equal(b[276],0);
 assert.equal(b.subarray(277,287).toString(),'KEQ0369837');assert.equal(b[287],0);assert.equal(b[288],0);
 assert.equal(crc16(new TextEncoder().encode('123456789')),0x29B1);
 // Independent bit-stream CRC implementation checks the packed bytes.
 let crc=65535;for(const byte of b.subarray(0,289))for(let bit=7;bit>=0;bit--){const top=(crc>>>15)^((byte>>>bit)&1);crc=(crc<<1)&65535;if(top)crc^=4129;}
 assert.equal(b.readUInt16BE(289),crc);
});
test('rejects invalid identities and unsupported types',()=>{
 for(const patch of [{address:'000000'},{address:'FFFFFF'},{serial:'bad'},{kind:254},{kind:0}])assert.throws(()=>encodeRecoverySnapshot({...record,...patch}));
 for(const [kind,encoded] of [[1,1],[2,1],[3,2],[4,3],[5,4]])assert.equal(Buffer.from(encodeRecoverySnapshot({...record,kind}),'hex')[4],encoded);
});
test('recovery requires live unambiguous compatible Cube, original identity and spare capacity',()=>{
 assert.equal(recoveryReason(record,model()),'');
 for(const change of [m=>m.connected=false,m=>m.cubeCount=2,m=>m.info.firmware='future',m=>m.info.identity_valid=false,m=>m.info.identity_conflict=true,m=>m.info.identity_scan_pending=true,m=>m.info.device_capacity=14,m=>delete m.info.known_devices,m=>m.info.max_radio_address=record.address]){const m=model();change(m);assert.ok(recoveryReason(record,m));}
});

 test('unchanged native registry format supports the RX recovery firmware v13',()=>{const m=model();m.info.firmware='maxcube2ha-mqtt-13';assert.equal(recoveryReason(record,m),'');});

test('temperature evidence protocol preserves native registry recovery compatibility',()=>{const m=model();m.info.firmware_protocol='maxcube2ha-mqtt-14';assert.equal(recoveryReason(record,m),'');});

test('build versions use explicit protocol compatibility and keep unknown protocols blocked',()=>{
 for(const version of ['11','v11-dev-42','1.32.0-rc.1']){const m=model();m.info.firmware=version;m.info.firmware_protocol='maxcube2ha-mqtt-13';assert.equal(recoveryReason(record,m),'');}
 const m=model();m.info.firmware='maxcube2ha-mqtt-13';m.info.firmware_protocol='maxcube2ha-mqtt-99';assert.equal(recoveryReason(record,m),'Unsupported recovery firmware');
});
