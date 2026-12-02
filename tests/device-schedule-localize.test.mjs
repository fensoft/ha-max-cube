import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDay,canonicalizeDay} from '../frontend/max-schedule-profile.js';
import {configurationPayload} from '../frontend/max-device-configuration.js';
const t=(message,values={})=>'XX '+message.replace(/\{(\w+)\}/g,(_,key)=>values[key]);
test('schedule helper validation uses supplied translator without changing wire values',()=>{
 assert.throws(()=>validateDay([],t),{message:'XX Use 1–13 periods per day.'});
 assert.throws(()=>canonicalizeDay('bad',t),{message:'XX Invalid schedule temperature'});
 assert.equal(canonicalizeDay('17,06:00,21',t),'17,06:00,21');
});
test('configuration validation accepts a translator while preserving complete block payload',()=>{
 assert.throws(()=>configurationPayload('bad',{},t),{message:'XX Unsupported configuration block.'});
 assert.throws(()=>configurationPayload('temperature',{},t),/XX Enter/);
 const values={comfort_temp:21,eco_temp:17,max_temp:30,min_temp:5,measurement_offset:0,window_open_temp:12,window_open_duration:5};
 assert.equal(configurationPayload('temperature',values,t),'21,17,30,5,0,12,5');
});
