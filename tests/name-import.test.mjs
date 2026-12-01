import test from 'node:test';
import assert from 'node:assert/strict';
import {backupFixture} from './name-backup-fixture.mjs';

import * as parser from '../frontend/max-name-backup.js';

const settingsFor=(device={},options={})=>parser.parseNameBackup(backupFixture({devices:[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve',...device}],...options}),{includeSettings:true})[0].settings;
test('settings import is opt-in and topology merging retains parsed settings',()=>{
  const bytes=backupFixture();
  assert.deepEqual(parser.parseNameBackup(bytes),[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve',room:'Living room'}]);
  assert.deepEqual(parser.parseNameBackup(bytes,{includeSettings:false}),parser.parseNameBackup(bytes));
  const settings=settingsFor();
  assert.deepEqual(settings.temperatures,{comfort_temp:21,eco_temp:17,max_temp:30.5,min_temp:4.5,measurement_offset:0,window_open_temp:12,window_open_duration:15});
  assert.equal(settings.week_profiles.monday,'21');
  assert.match(settings.warnings.join(' '),/negative.*offset/i);
});
test('settings decode backup durations in minutes, ratios and Monday-based decalcification',()=>{
  const settings=settingsFor({settings:{offset:5,windowMinutes:130,boostMinutes:60,boost:204,decalc:5*32+12,maxValve:153,valveOffset:51},days:{0:[{temp:17,until:390},{temp:21.5,until:1440}]}});
  assert.equal(settings.temperatures.measurement_offset,2.5);
  assert.equal(settings.temperatures.window_open_duration,130);
  assert.deepEqual(settings.valve,{boost_duration:60,boost_valve_position:80,decalc_day:'saturday',decalc_hour:12,max_valve_setting:60,valve_offset:20});
  assert.equal(settings.week_profiles.monday,'17,06:30,21.5');
});
test('legacy wall variants preserve missing fields without adding defaults or valve settings',()=>{
  for(const wallVersion of [3,255,254]) {
    const s=settingsFor({kind:3},{wallVersion});
    assert.equal('measurement_offset' in s.temperatures,wallVersion!==3);
    assert.equal('window_open_temp' in s.temperatures,wallVersion===254);
    assert.equal('window_open_duration' in s.temperatures,false);
    assert.equal('valve' in s,false);
  }
});
test('empty, unfinished, unordered and invalid-temperature profiles are omitted independently',()=>{
  const s=settingsFor({days:{0:[],1:[{temp:20,until:1435}],2:[{temp:20,until:600},{temp:21,until:300},{temp:21,until:1440}],3:[{temp:31,until:1440}],4:[{word:42*512+300}]}});
  assert.deepEqual(s.week_profiles,{saturday:'21',sunday:'21'});
  assert.ok(s.warnings.length>=5);
});
test('invalid configuration blocks warn without preventing safe identity import',()=>{
  for(const settings of [{boost:130},{boostMinutes:35},{decalc:7*32},{decalc:24}]) {
    const s=settingsFor({settings});assert.equal('valve' in s,false);assert.ok(s.warnings.some(w=>/valve/i.test(w)));
  }
  const bytes=backupFixture({devices:[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve',settings:{offset:8}}]});
  const record=parser.parseNameBackup(bytes,{includeSettings:true})[0];
  assert.equal(record.address,'ABCDEF');assert.deepEqual(record.settings.temperatures,{});assert.match(record.settings.warnings.join(' '),/temperature/i);
  for(const settings of [{windowMinutes:16},{windowMinutes:260},{comfort:62},{min:50,max:40}]) {
    assert.deepEqual(settingsFor({settings}).temperatures,{});
  }
});
test('radiator plus uses the same backup settings and topology-only contacts have none',()=>{
  assert.deepEqual(settingsFor({kind:2}),settingsFor({kind:1}));
  const devices=[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve'},{address:'123456',serial:'TEST000002',kind:4,name:'Window'}];
  const records=parser.parseNameBackup(backupFixture({devices}),{includeSettings:true});
  assert.ok(records[0].settings);assert.equal('settings' in records[1],false);
});
test('settings parsing enforces framing for truncated backups too',()=>{
  const bytes=backupFixture({metadata:false});
  for(let i=0;i<bytes.length;i++)assert.throws(()=>parser.parseNameBackup(bytes.slice(0,i),{includeSettings:true}));
});

test('binary parser is available', () => assert.equal(typeof parser.parseNameBackup, 'function'));
test('reads exact address, serial, accented name and room from structured records', () => {
  const bytes=backupFixture({devices:[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Étage vanne',roomId:1}],room:'Séjour'});
  assert.deepEqual(parser.parseNameBackup(bytes),[{address:'ABCDEF',serial:'TEST000001',kind:1,name:'Étage vanne',room:'Séjour'}]);
});
test('HA import accepts backup names longer than the former firmware byte limit',()=>{
  const name='É'.repeat(80);
  assert.equal(parser.parseNameBackup(backupFixture({devices:[{address:'ABCDEF',serial:'TEST000001',kind:1,name,roomId:1}]}))[0].name,name);
});
test('reads old backups without metadata and every wall serialization variant', () => {
  for (const wallVersion of [3,254,255]) for (const metadata of [false,true]) {
    const result=parser.parseNameBackup(backupFixture({devices:[{address:'102030',serial:'TEST000002',kind:3,name:'Wall',roomId:1}],metadata,wallVersion}));
    assert.equal(result.length,1); assert.equal(result[0].name,'Wall'); assert.equal(result[0].address,'102030');
  }
});
test('topology includes contacts as well as radiator plus models', () => {
  const devices=[{address:'102030',serial:'TEST000001',kind:2,name:'Plus'},{address:'203040',serial:'TEST000002',kind:4,name:'Window'},{address:'304050',serial:'TEST000003',kind:5,name:'Eco'}];
  assert.deepEqual(parser.parseNameBackup(backupFixture({devices})).map(d=>d.name),['Plus','Window','Eco']);
});
test('rejects every truncated prefix, appended garbage and unknown formats', () => {
  const bytes=backupFixture();
  for(let i=0;i<bytes.length;i++) assert.throws(()=>parser.parseNameBackup(bytes.slice(0,i)),undefined,'prefix '+i);
  assert.throws(()=>parser.parseNameBackup(Uint8Array.from([...bytes,0])));
  for(const offset of [0,1,4]) {const invalid=bytes.slice();invalid[offset]=127;assert.throws(()=>parser.parseNameBackup(invalid));}
  assert.throws(()=>parser.parseNameBackup(new Uint8Array(1024*1024+1)));
});
test('rejects duplicate addresses, unsupported names and malformed UTF-8', () => {
  const device={address:'ABCDEF',serial:'TEST000001',kind:1,name:'Valve'};
  assert.throws(()=>parser.parseNameBackup(backupFixture({devices:[device,device]})));
  for(const name of ['', 'x'.repeat(256), 'é'.repeat(128), 'A\nB']) assert.throws(()=>parser.parseNameBackup(backupFixture({devices:[{...device,name}]})));
  const invalid=backupFixture({metadata:false}); invalid[invalid.indexOf(86)]=255;
  assert.throws(()=>parser.parseNameBackup(invalid));
});
test('rejects contradictory topology records and structurally invalid metadata', () => {
  const conflicting=backupFixture();conflicting[21]=90; // Thermostat name becomes Zalve; topology remains Valve.
  assert.throws(()=>parser.parseNameBackup(conflicting),/Conflicting device records/);
  const badSchedule=backupFixture();badSchedule[30]=14;
  assert.throws(()=>parser.parseNameBackup(badSchedule),/schedule length/);
  const badRoom=backupFixture();badRoom[badRoom.length-2]=2;
  assert.throws(()=>parser.parseNameBackup(badRoom),/Unknown room/);
  const badMarker=backupFixture();badMarker[badMarker.length-1]=0;
  assert.throws(()=>parser.parseNameBackup(badMarker),/end marker/);
  // Topology-only backup, two room descriptors carrying the same room ID.
  const duplicateRooms=[86,2,2,1,1,82,171,205,239,1,1,83,171,205,239,0,1];
  assert.throws(()=>parser.parseNameBackup(Uint8Array.from([0,201,190,53,duplicateRooms.length,...duplicateRooms])),/Duplicate room/);
});
