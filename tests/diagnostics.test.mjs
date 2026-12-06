import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDiagnostics} from '../frontend/max-diagnostics.js';

const fixture = () => ({
  connected:true, name:'Private Cube', cubeId:'private-ha-device',
  info:{firmware:'maxcube2ha-mqtt-13',build:'Private workstation',uptime:120,
    mqtt_connection_attempts:3,mqtt_disconnects:2,mqtt_authentication_failures:1,
    mqtt_protocol_errors:0,mqtt_puback_timeouts:4,mqtt_persistent_acks:12,
    mqtt_reconnect_delay_seconds:5,rx_frames:42,radio_queue:2,radio_queue_capacity:16,
    radio_credit_seconds:30,radio_credit_checks:8,identity_valid:true,
    mqtt_broker:'192.168.10.8',mqtt_username:'Private user',mqtt_password:'private-password',
    ip_address:'192.168.10.9',mac_address:'00:12:34:56:78:9A',max_radio_address:'ABC123',serial_number:'SERIAL1234',
    future_field:{raw_packet:'private-packet'}},
  devices:[{address:'ABC123',name:'Private radiator',areaName:'Private bedroom',id:'private-ha-device',
    status:'Online',attributes:{device_type:1,age_seconds:14,command_status:'timeout',serial_number:'SERIAL1234',raw_packet:'private-packet'},
    battery:{state:'on'},entities:{rf_error:{entity_id:'binary_sensor.private_rf'},rssi:{entity_id:'sensor.private_rssi'}}}],
});
const hass = {config:{version:'2026.11.3'},states:{'binary_sensor.private_rf':{state:'off'},'sensor.private_rssi':{state:'-72'}}};

test('exports useful versions, counters and aliased device health without private identity or arbitrary fields',()=>{
  const model=fixture();
  const report=buildDiagnostics(model,hass,'1.8.0');
  assert.deepEqual(report.versions,{firmware:'maxcube2ha-mqtt-13',card:'1.8.0',home_assistant:'2026.11.3'});
  assert.equal(report.cube.connected,true);
  assert.equal(report.cube.uptime,120);
  assert.equal(report.cube.rx_frames,42);
  assert.equal(report.cube.mqtt_authentication_failures,1);
  assert.equal(report.cube.mqtt_puback_timeouts,4);
  assert.equal(report.cube.radio_queue_capacity,16);
  assert.deepEqual(report.devices,[{alias:'device_01',type:1,status:'Online',age_seconds:14,battery_low:true,radio_error:false,rssi_dbm:-72,command_status:'timeout'}]);
  const json=JSON.stringify(report);
  for(const secret of ['Private','private-','private_','192.168.','00:12:34:56:78:9A','ABC123','SERIAL1234','mqtt_broker','mqtt_password','raw_packet','future_field','areaName','entity_id']) assert.ok(!json.includes(secret),secret);
  assert.equal(model.devices[0].address,'ABC123');
});

test('missing and malformed values stay unknown, while genuine zero and false survive',()=>{
  for(const value of [undefined,null,'',' ',false,'unknown','unavailable',NaN,Infinity,{},[]]) {
    const report=buildDiagnostics({connected:value,info:{uptime:value,rx_frames:value},devices:[{attributes:{age_seconds:value,device_type:value},battery:{state:value}}]}, {}, value);
    assert.equal(report.cube.uptime,null);
    assert.equal(report.cube.rx_frames,null);
    assert.equal(report.cube.connected,value===false?false:null);
    assert.equal(report.devices[0].age_seconds,null);
    assert.equal(report.devices[0].type,null);
    assert.equal(report.devices[0].battery_low,null);
    assert.equal(report.versions.card,null);
  }
  const report=buildDiagnostics({connected:false,info:{uptime:0,rx_frames:'0'},devices:[{attributes:{age_seconds:0},battery:{state:'off'}}]});
  assert.equal(report.cube.uptime,0);assert.equal(report.cube.rx_frames,0);
  assert.equal(report.cube.connected,false);assert.equal(report.devices[0].battery_low,false);
});

test('untrusted strings in otherwise permitted fields cannot become exported identity',()=>{
  const model=fixture();
  model.info.firmware='maxcube2ha-mqtt-13 Private Cube';
  model.info.rx_frames='192.168.10.8';
  Object.assign(model.devices[0],{status:'Private status'});
  Object.assign(model.devices[0].attributes,{device_type:'Private type',command_status:'private-password'});
  const report=buildDiagnostics(model,{config:{version:'192.168.10.8'}},'1.8.0-private-host');
  assert.deepEqual(report.versions,{firmware:null,card:null,home_assistant:null});
  assert.equal(report.cube.rx_frames,null);assert.equal(report.devices[0].status,null);
  assert.equal(report.devices[0].type,null);assert.equal(report.devices[0].command_status,null);
});

test('multiple devices use sequential report-local aliases and do not export entity states wholesale',()=>{
  const model=fixture();model.devices.push({...model.devices[0],address:'DEF456',name:'Other private name'});
  const report=buildDiagnostics(model,hass,'1.8.0');
  assert.deepEqual(report.devices.map(d=>d.alias),['device_01','device_02']);
  assert.equal(buildDiagnostics().devices.length,0);
  assert.equal(buildDiagnostics().cube.connected,null);
});

test('radio-credit enforcement is a safe enum, not a numeric counter',()=>{
  for(const value of ['enabled','disabled'])assert.equal(buildDiagnostics({info:{radio_credit_checks:value}}).cube.radio_credit_checks,value);
  for(const value of ['private-password',null,8])assert.equal(buildDiagnostics({info:{radio_credit_checks:value}}).cube.radio_credit_checks,null);
});

test('clock, queue and journal export only safe enums and report-local aliases',()=>{
 const model=fixture();Object.assign(model.info,{clock_source:'mqtt',clock_sync_age_seconds:9});
 const runtime={queue:[{address:'ABC123',command:'set_temperature',sequence:1,age_seconds:3,attempts:2,wait_reason:'credits',raw_packet:'private-packet'}],journal:[{address:'ABC123',command:'set_temperature',status:'acknowledged',source:'ha',sequence:1,requested_value:'private-password',label:'Private radiator',created_at:'Private workstation'}]};
 const report=buildDiagnostics(model,hass,'1.8.0',runtime);
 assert.equal(report.cube.clock_source,'mqtt');assert.equal(report.cube.clock_sync_age_seconds,9);
 assert.deepEqual(report.queue,[{alias:'device_01',command:'set_temperature',sequence:1,age_seconds:3,attempts:2,wait_reason:'credits'}]);
 assert.equal(report.journal[0].alias,'device_01');assert.equal(report.journal[0].status,'acknowledged');
 const json=JSON.stringify(report);for(const secret of ['ABC123','Private','private-','raw_packet','requested_value','created_at'])assert.ok(!json.includes(secret),secret);
 runtime.queue[0].command='private-password';runtime.queue[0].wait_reason='192.168.10.8';runtime.journal[0].source='Private username';
 model.info.clock_source='private-password';
 const hostile=buildDiagnostics(model,hass,'1.8.0',runtime);assert.equal(hostile.queue[0].command,null);assert.equal(hostile.queue[0].wait_reason,null);assert.equal(hostile.journal[0].source,null);assert.equal(hostile.cube.clock_source,null);
});

test('exports release and source-tag development versions without permitting arbitrary identity',()=>{
 for(const firmware of ['11','v11-dev-42','1.32.0','1.32.0-rc.1','v1.32.0-rc.1-dev-42'])assert.equal(buildDiagnostics({info:{firmware}}).versions.firmware,firmware);
 for(const firmware of ['v11-dev-42 Private Cube','v11-dev-private-password','person@example.com','192.168.10.8'])assert.equal(buildDiagnostics({info:{firmware}}).versions.firmware,null);
});
