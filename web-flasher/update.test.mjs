import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probeUpdateCube,enterUpdateBootloader,validateApplication} from './update.js';
function serial(mac='00:80:41:61:06:E6'){
 const sent=[];let bytes=[];return {sent,send:async command=>{sent.push(command);if(command==='qmshow\n')bytes.push(...new TextEncoder().encode('MQTT pending ip=192.168.1.2 port=1883 user=set pass=set stored=yes; qmsave to apply\r\n'));if(command==='V\n')bytes.push(...new TextEncoder().encode('V 1.31 a-culfw CUBe (F-Band: 868MHz)\r\n'));if(command==='Rim\n')bytes.push(...new TextEncoder().encode(mac+'\r\n'));},read:async()=>{if(!bytes.length)throw Error('timeout');return new Uint8Array([bytes.shift()]);}};
}
test('update probes only qmshow and Rim, then requires exact reviewed MAC before B01',async()=>{
 const io=serial(),cube=await probeUpdateCube(io);assert.equal(cube.mac,'00:80:41:61:06:E6');assert.deepEqual(io.sent,['qmshow\n','V\n','Rim\n']);
 await assert.rejects(enterUpdateBootloader(io,cube.mac,'00:80:41:00:00:00'),/identity/);assert.equal(io.sent.length,3);
 await enterUpdateBootloader(io,cube.mac,cube.mac);assert.equal(io.sent.at(-1),'B01\n');assert.equal(io.sent.filter(x=>x==='B01\n').length,1);
});
test('unsupported firmware, malformed MAC and swapped Cube never enter bootloader',async()=>{
 for(const change of [io=>io.read=async()=>{throw Error('timeout');},io=>io.send=async()=>{}]){const io=serial();change(io);await assert.rejects(probeUpdateCube(io));assert.ok(!io.sent.includes('B01\n'));}
 await assert.rejects(probeUpdateCube(serial('not a mac')));
 const io=serial('00:80:41:00:00:01');await assert.rejects(enterUpdateBootloader(io,'00:80:41:61:06:E6','00:80:41:61:06:E6'),/identity/);assert.ok(!io.sent.includes('B01\n'));
});
test('normal update accepts only a standard Cube application and size, never bootloader/x4/ZIP',()=>{
 const bytes=new Uint8Array(256);bytes.set([0x6c,0,0x9f,0xe5,0x6c,0xf0,0x9f,0xe5]);new DataView(bytes.buffer).setUint32(120,0x104008,true);validateApplication(bytes,'CUBE_BL.bin');
 for(const name of ['bootloader_CUBE.bin','CUBEx4_BL.bin','firmware.zip'])assert.throws(()=>validateApplication(bytes,name));
 assert.throws(()=>validateApplication(new Uint8Array(245761),'CUBE_BL.bin'));new DataView(bytes.buffer).setUint32(120,0x100008,true);assert.throws(()=>validateApplication(bytes,'CUBE_BL.bin'),/application/);
});

test('stopping during the fresh identity probe prevents the bootloader request',async()=>{const io=serial();await assert.rejects(enterUpdateBootloader(io,'00:80:41:61:06:E6','00:80:41:61:06:E6',()=>false),/stopped/);assert.ok(!io.sent.includes('B01\n'));});
