/* Privacy boundary: only the fields and value formats below may leave the model.
 * Never spread model objects or export free-form attributes, IDs or error text. */
const COUNTERS = [
  'uptime', 'mqtt_connection_attempts', 'mqtt_disconnects',
  'mqtt_authentication_failures', 'mqtt_protocol_errors', 'mqtt_puback_timeouts',
  'mqtt_persistent_acks', 'mqtt_reconnect_delay_seconds', 'rx_frames',
  'radio_queue', 'radio_queue_capacity', 'radio_credit_seconds',
];
const STATUSES = new Set(['Online', 'Offline', 'Unknown', 'Cube unavailable']);
const COMMANDS = new Set(['idle', 'requested', 'queued', 'pending', 'sent', 'waiting_credits', 'acknowledged',
  'confirmed', 'success', 'rejected', 'timeout', 'queue_full', 'invalid',
  'configuration_unknown', 'queue_expired', 'identity_unavailable', 'clock_unset']);
const version = value => typeof value === 'string' && /^\d{1,4}\.\d{1,2}\.\d{1,3}(?:(?:b|dev|rc)\d{1,3})?$/.test(value) ? value : null;
const firmware = value => typeof value === 'string' && value.length<=64 && /^(?:maxcube2ha-mqtt-\d{1,4}|v?\d{1,4}(?:\.\d{1,6}){0,2}(?:-(?:rc|alpha|beta)[.-]\d{1,9})?(?:-dev-\d{1,9})?)$/.test(value) ? value : null;
const boolean = value => typeof value === 'boolean' ? value : null;
const binary = value => value === 'on' ? true : value === 'off' ? false : null;
function numeric(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value))) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
}
const choice = (value, allowed) => allowed.has(value) ? value : null;
const COMMAND_TYPES=new Set(['rename','set_group','remove_group','add_link','remove_link','factory_reset','reset','forget','vacation','sync_clock','time','set_temperature','week_profile','config_temperatures','config_valve','link','unlink','group_id','display_mode','time_sync','device_command']);
const WAIT_REASONS=new Set(['queued','transmitting','wake_ack','retry','credits']);
const CLOCK_SOURCES=new Set(['unset','ntp','mqtt','console']);
const COMMAND_SOURCES=new Set(['ha','mqtt','device','radio','restore','panel']);

/** Build a detached, JSON-safe report. Aliases apply only within this report. */
export function buildDiagnostics(model = {}, hass = {}, cardVersion, runtime = {}) {
  const info = model.info || {};
  const cube = {connected: boolean(model.connected)};
  for (const key of COUNTERS) cube[key] = numeric(info[key]);
  cube.radio_credit_checks = choice(info.radio_credit_checks, new Set(['enabled', 'disabled']));
  cube.clock_source=choice(runtime.cube?.clock_source??info.clock_source,CLOCK_SOURCES);
  cube.clock_sync_age_seconds=numeric(runtime.cube?.clock_sync_age_seconds??info.clock_sync_age_seconds);
  const devices=Array.isArray(model.devices)?model.devices:[];
  const aliases=new Map(devices.map((device,index)=>[typeof device.address==='string'?device.address.toUpperCase():null,`device_${String(index+1).padStart(2,'0')}`]).filter(([address])=>address));
  let nextAlias=devices.length+1;
  const alias=address=>{if(typeof address!=='string'||!/^[\da-f]{6}$/i.test(address))return null;const key=address.toUpperCase();if(!aliases.has(key))aliases.set(key,`device_${String(nextAlias++).padStart(2,'0')}`);return aliases.get(key);};
  const queue=Array.isArray(runtime.queue)?runtime.queue:Array.isArray(info.radio_queue_items)?info.radio_queue_items:[];
  const journal=Array.isArray(runtime.journal)?runtime.journal:[];
  const entityState = (device, key) => hass.states?.[device.entities?.[key]?.entity_id]?.state;
  return {
    schema_version: 1,
    versions: {firmware: firmware(info.firmware), card: version(cardVersion), home_assistant: version(hass.config?.version)},
    cube,
    queue:queue.slice(0,200).filter(item=>item&&typeof item==='object').map(item=>({alias:alias(item.address),command:choice(item.command,COMMAND_TYPES),sequence:numeric(item.sequence),age_seconds:numeric(item.age_seconds),attempts:numeric(item.attempts),wait_reason:choice(item.wait_reason,WAIT_REASONS)})),
    journal:journal.slice(-200).filter(item=>item&&typeof item==='object').map(item=>({alias:alias(item.address),command:choice(item.command,COMMAND_TYPES),sequence:numeric(item.sequence),status:choice(item.status,COMMANDS),source:choice(item.source,COMMAND_SOURCES)})),
    devices: (Array.isArray(model.devices) ? model.devices : []).map((device, index) => {
      const attributes = device.attributes || {};
      const type = numeric(attributes.device_type, 1, 5);
      return {
        alias: `device_${String(index + 1).padStart(2, '0')}`,
        type: Number.isInteger(type) ? type : null,
        status: choice(device.status, STATUSES),
        age_seconds: numeric(attributes.age_seconds),
        battery_low: binary(device.battery?.state),
        radio_error: binary(entityState(device, 'rf_error')),
        rssi_dbm: numeric(entityState(device, 'rssi'), -200, 0),
        command_status: choice(attributes.command_status, COMMANDS),
      };
    }),
  };
}
