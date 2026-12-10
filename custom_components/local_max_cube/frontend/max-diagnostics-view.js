import {english} from './max-localize.js?v=905a5f4bb274';
import {INTEGRATION_VERSION} from './build-info.js?v=905a5f4bb274';
/* Read-only presentation. Keep the download privacy boundary in max-diagnostics.js. */
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = value => (typeof value === 'number' || typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)) && Number.isFinite(Number(value)) ? Number(value) : null;
const count = value => num(value) !== null && num(value) >= 0 ? num(value) : null;
const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 17h3l3-10 4 14 3-10h3M3 3v18h18"/></svg>`;

export function renderDiagnostics(model = {}, hass = {}, {expanded = new Set(),localizer} = {}) {
  const t=localizer?.t||english,format=new Intl.NumberFormat(localizer?.language||'en');
const shown = value => value === undefined || value === null || value === '' || value === 'unknown' || value === 'unavailable' ? t('Unknown') : String(value);
const bool = (value, yes = 'Yes', no = 'No') => value === true ? t(yes) : value === false ? t(no) : t('Unknown');
const amount = (value, unit = '') => count(value) === null ? t('Unknown') : `${format.format(count(value))}${unit}`;
const duration = value => {
  const seconds = count(value);
  if (seconds === null) return t('Unknown');
  if (seconds < 60) return t('{count} s',{count:format.format(Math.floor(seconds))});
  if (seconds < 3600) return t('{count} min',{count:format.format(Math.floor(seconds/60))});
  if (seconds < 86400) return t('{hours} h {minutes} min',{hours:format.format(Math.floor(seconds/3600)),minutes:format.format(Math.floor(seconds%3600/60))});
  return t('{days} d {hours} h',{days:format.format(Math.floor(seconds/86400)),hours:format.format(Math.floor(seconds%86400/3600))});
};
const row = (label, value, note = '') => `<div class="diag-row"><dt>${esc(t(label))}${note ? `<small>${esc(t(note))}</small>` : ''}</dt><dd>${esc(value)}</dd></div>`;
const rows = items => `<dl class="diag-rows">${items.map(item => row(...item)).join('')}</dl>`;

  const info = model.info || {};
  const clockSources={unset:'Not synchronized',ntp:'NTP',mqtt:'MQTT',console:'Console'};
  const queue = count(info.radio_queue), capacity = count(info.radio_queue_capacity);
  const known=count(info.known_devices),online=count(info.online_devices);
  const offline=known===null||online===null?null:Math.max(0,known-online);
  const identity = info.identity_conflict === true ? 'Conflict' : info.identity_scan_pending === true ? 'Scanning' : info.identity_valid === false ? 'Invalid' : info.identity_valid === true ? 'Verified' : 'Unknown';
  const fold = (key, title, description, body, extra = '') => `<details class="diag-card diag-fold ${extra}" data-section="${key}"${expanded.has(key) ? ' open' : ''}><summary><span><strong>${esc(t(title))}</strong><small>${esc(t(description))}</small></span><svg class="diag-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="diag-fold-body">${body}</div></details>`;
  const status = (key, label, value, tone = '', note = '') => `<div class="diag-status ${tone}" data-diagnostic-status="${key}"><span class="diag-label">${esc(t(label))}</span><strong class="diag-value">${esc(value)}</strong>${note?`<small>${esc(note)}</small>`:''}</div>`;
  const last = typeof model.anchor?.last_updated === 'string' && Number.isFinite(Date.parse(model.anchor.last_updated)) ? new Date(model.anchor.last_updated).toLocaleString(localizer?.language||hass.locale?.language||hass.language) : null;
  const deviceRows = (Array.isArray(model.devices) ? model.devices : []).map(device => {
    const attrs = device.attributes || {};
    const state = key => hass.states?.[device.entities?.[key]?.entity_id]?.state;
    const rssi = num(state('rssi'));
    const values = [t(shown(device.status)), device.battery?.state === 'on' ? t('Low') : device.battery?.state === 'off' ? t('OK') : t('Unknown'), state('rf_error') === 'on' ? t('Error') : state('rf_error') === 'off' ? t('No error reported') : t('Unknown'), rssi === null ? t('Unknown') : `${format.format(rssi)} dBm`, duration(attrs.age_seconds), t(shown(attrs.command_status).replaceAll('_', ' '))];
    return `<tr><th scope="row"><strong>${esc(shown(device.name))}</strong><small>${esc(shown(device.address))}</small></th>${values.map(v => `<td>${esc(v)}</td>`).join('')}<td><button class="diag-more" data-more="${esc(device.main?.entity_id || '')}"${device.main?.entity_id ? '' : ' disabled'} aria-label="${esc(t('More information about {name}',{name:shown(device.name)}))}">${esc(t("Details"))}</button></td></tr>`;
  }).join('');
  return `<section lang="${esc(localizer?.language||'en')}" dir="${localizer?.direction||'ltr'}" class="diagnostics-page" aria-label="${esc(t("Cube diagnostics"))}">
    <style>
      .diagnostics-page{--diag-border:var(--divider-color,#dce1e6);color:var(--primary-text-color,#20252a);display:grid;gap:18px;min-width:0;font-size:14px;line-height:1.5}
      .diagnostics-page *{box-sizing:border-box}.diagnostics-page .diag-toolbar{display:flex;align-items:flex-start;justify-content:space-between;gap:18px}.diagnostics-page p{margin:0}.diagnostics-page .diag-intro{font-size:15px;max-width:580px}.diagnostics-page .diag-muted,.diagnostics-page small{color:var(--secondary-text-color,#68727c)}
      .diagnostics-page button{font:inherit;cursor:pointer;border:1px solid var(--diag-border);border-radius:var(--ha-border-radius-md,10px);padding:10px 14px;background:var(--card-background-color,#fff);color:var(--primary-color,#03a9f4);min-height:44px}.diagnostics-page button:focus-visible,.diagnostics-page summary:focus-visible,.diagnostics-page .diag-table-scroll:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:3px}.diagnostics-page button:disabled{opacity:.5;cursor:default}
      .diagnostics-page .diag-summary{border:1px solid var(--diag-border);border-radius:var(--ha-card-border-radius,16px);background:var(--ha-card-background,var(--card-background-color,#fff));padding:20px}.diagnostics-page .diag-summary-heading{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:600;margin-bottom:16px}.diagnostics-page svg{width:22px;height:22px;color:var(--primary-color,#03a9f4)}.diagnostics-page .diag-status-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.diagnostics-page .diag-status{min-width:0}.diagnostics-page .diag-label{display:block;color:var(--secondary-text-color,#68727c);font-size:12px;margin-bottom:5px}.diagnostics-page .diag-value{display:block;font-size:16px;line-height:1.4;overflow-wrap:anywhere;font-weight:600}.diagnostics-page .diag-status{border-inline-start:3px solid transparent;padding-inline-start:10px}.diagnostics-page .diag-positive{border-inline-start-color:var(--success-color,#238148)}.diagnostics-page .diag-warning{border-inline-start-color:var(--warning-color,#a66400)}.diagnostics-page .diag-meta{display:flex;gap:8px 20px;flex-wrap:wrap;border-top:1px solid var(--diag-border);padding-top:15px;margin-top:18px;font-size:12px;color:var(--secondary-text-color,#68727c)}
      .diagnostics-page .diag-notice{border-inline-start:3px solid var(--warning-color,#a66400);padding:10px 14px;background:var(--secondary-background-color,#f5f6f7);border-radius:4px;font-size:13px}.diagnostics-page .diag-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;min-width:0}.diagnostics-page .diag-card{border:1px solid var(--diag-border);border-radius:var(--ha-card-border-radius,16px);background:var(--ha-card-background,var(--card-background-color,#fff));min-width:0;overflow:hidden}.diagnostics-page .diag-card-header{padding:18px 20px 4px}.diagnostics-page h2{margin:0 0 3px;font-size:16px;font-weight:600}.diagnostics-page .diag-card-header p{font-size:12px;color:var(--secondary-text-color,#68727c)}.diagnostics-page .diag-rows{margin:0;padding:4px 20px 12px}.diagnostics-page .diag-row{display:flex;justify-content:space-between;gap:20px;padding:12px 0;border-bottom:1px solid var(--diag-border)}.diagnostics-page .diag-row:last-child{border-bottom:0}.diagnostics-page dt{color:var(--secondary-text-color,#68727c);min-width:0}.diagnostics-page dd{margin:0;text-align:end;font-weight:500;max-width:60%;overflow-wrap:anywhere}.diagnostics-page small{display:block;font-size:12px;font-weight:400}.diagnostics-page summary{display:flex;justify-content:space-between;align-items:center;gap:12px;cursor:pointer;padding:18px 20px;list-style:none}.diagnostics-page summary::-webkit-details-marker{display:none}.diagnostics-page summary strong{font-size:15px;font-weight:600}.diagnostics-page summary small{margin-top:3px}.diagnostics-page .diag-chevron{width:20px;height:20px;flex-shrink:0;color:var(--secondary-text-color,#68727c);transition:transform 160ms ease;transform-origin:center}.diagnostics-page details{margin:0}.diagnostics-page details[open] .diag-chevron{transform:rotate(180deg)}.diagnostics-page .diag-fold-body{border-top:1px solid var(--diag-border)}.diagnostics-page .diag-full{grid-column:1/-1}.diagnostics-page .diag-history-note{padding:16px 20px 0;color:var(--secondary-text-color,#68727c);font-size:12px}.diagnostics-page .diag-table-scroll{overflow-x:auto;max-width:100%}.diagnostics-page table{border-collapse:collapse;min-width:900px;width:100%;text-align:start;font-size:13px}.diagnostics-page th,.diagnostics-page td{padding:13px 18px;border-bottom:1px solid var(--diag-border);white-space:nowrap}.diagnostics-page thead th{font-weight:500;color:var(--secondary-text-color,#68727c);background:var(--secondary-background-color,#f5f6f7)}.diagnostics-page tbody th{font-weight:500}.diagnostics-page .diag-empty{padding:20px;color:var(--secondary-text-color,#68727c)}.diagnostics-page .diag-export-note{font-size:12px;color:var(--secondary-text-color,#68727c);max-width:850px}
      @media(prefers-reduced-motion:reduce){.diagnostics-page .diag-chevron{transition:none}}
      @media(max-width:700px){.diagnostics-page .diag-grid{grid-template-columns:minmax(0,1fr)}.diagnostics-page .diag-status-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 16px}.diagnostics-page .diag-toolbar{flex-direction:column;gap:12px}.diagnostics-page .diag-summary{padding:18px}.diagnostics-page .diag-row{gap:12px}.diagnostics-page .diag-value{font-size:15px}}
      @container(max-width:700px){.diagnostics-page .diag-grid{grid-template-columns:minmax(0,1fr)}.diagnostics-page .diag-status-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 16px}.diagnostics-page .diag-toolbar{flex-direction:column;gap:12px}.diagnostics-page .diag-summary{padding:18px}.diagnostics-page .diag-row{gap:12px}.diagnostics-page .diag-value{font-size:15px}}
    </style>
    <div class="diag-toolbar"><p class="diag-intro">${esc(t("A read-only view of your Cube’s latest reported health, radio activity and connection details."))}</p><button data-download-diagnostics>${esc(t("Download diagnostics (JSON)"))}</button></div>
    <div class="diag-summary"><h2 class="diag-summary-heading">${icon}<span>${esc(t("Cube health"))}</span></h2><div class="diag-status-grid">
      ${status('connection','Connection',bool(model.connected,'Receiving telemetry','Unavailable'),model.connected === true ? 'diag-positive' : '')}
      ${status('identity','Radio identity',t(identity),identity === 'Conflict' || identity === 'Invalid' ? 'diag-warning' : '')}
      ${status('clock','Clock',bool(info.clock_synchronized,'Synchronized','Not synchronized'),info.clock_synchronized === false ? 'diag-warning' : '')}
      ${status('devices','Known devices',amount(known),'',t('{online} online · {offline} offline',{online:amount(online),offline:amount(offline)}))}
      ${status('batteries','Low batteries',amount(info.low_battery_devices),count(info.low_battery_devices)>0?'diag-warning':'',t('Battery unknown: {count}',{count:amount(info.battery_unknown_devices)}))}
      ${status('queue','Radio queue',queue === null || capacity === null ? t('Unknown') : `${format.format(queue)} / ${format.format(capacity)}`)}
    </div><div class="diag-meta"><span data-hacs-version>${esc(t('HACS version: {version}',{version:INTEGRATION_VERSION}))}</span><span>${esc(t('Cube firmware: {version}',{version:shown(info.firmware)}))}</span><span data-diagnostic-uptime>${count(info.uptime) === null ? esc(t('Uptime not reported')) : esc(t('Uptime: {duration}',{duration:duration(info.uptime)}))}</span><span>${esc(t('Last report: {time}',{time:last||t('Not reported')}))}</span></div></div>
    <p class="diag-export-note">${esc(t('Battery counts use received radio flags. Zero low-battery alerts does not mean all batteries are known.'))}</p>
    ${model.connected === false ? `<p class="diag-notice">${esc(t("The Cube is unavailable. Values below are last reported and may be out of date."))}</p>` : ''}
    ${identity === 'Conflict' ? `<p class="diag-notice">${esc(t("The last reported radio identity has a conflict. Review the firmware and identity details."))}</p>` : identity === 'Invalid' ? `<p class="diag-notice">${esc(t("The last reported radio identity is invalid. Review the firmware and identity details."))}</p>` : ''}
    ${info.clock_synchronized === false ? `<p class="diag-notice">${esc(t("The Cube clock was last reported as not synchronized. Some time-dependent commands may be unavailable until synchronization."))}</p>` : ''}
    <div class="diag-grid">
      <article class="diag-card" data-diagnostic-section="radio"><div class="diag-card-header"><h2>${esc(t("Radio activity"))}</h2><p>${esc(t("Traffic, queue and airtime budget"))}</p></div>${rows([['Received frames',amount(info.rx_frames),'Since boot'],['Queued commands',queue === null || capacity === null ? t('Unknown') : `${format.format(queue)} / ${format.format(capacity)}`],['Radio credit',amount(info.radio_credit_seconds,' s')],['Credit checks',info.radio_credit_checks === 'enabled' ? t('Enabled') : info.radio_credit_checks === 'disabled' ? t('Disabled') : t('Unknown')]])}</article>
      <article class="diag-card" data-diagnostic-section="mqtt"><div class="diag-card-header"><h2>${esc(t("MQTT connection"))}</h2><p>${esc(t("Last reported broker and transport settings"))}</p></div>${rows([['Broker',shown(info.mqtt_broker)],['Settings source',shown(info.mqtt_settings_source)],['Transport',bool(info.mqtt_tls,'TLS','Plaintext')],['Reconnect delay',amount(info.mqtt_reconnect_delay_seconds,' s')],['Broker acknowledgements',amount(info.mqtt_persistent_acks),'Since boot']])}</article>
      ${fold('diagnostics-firmware','Firmware & identity','Build information and Cube radio identity',rows([['Firmware',shown(info.firmware)],['Build',shown(info.build)],['Build date',shown(info.build_date)],['Firmware protocol',shown(info.firmware_protocol)],['Radio address',shown(info.max_radio_address)],['Serial number',shown(info.serial_number)],['Identity record offset',amount(info.identity_record_offset)],['Identity valid',bool(info.identity_valid)],['Identity conflict',bool(info.identity_conflict)],['Identity scan pending',bool(info.identity_scan_pending)]]))}
      ${fold('diagnostics-network','Network details','Local addressing and network configuration',rows([['IP address',shown(info.ip_address)],['MAC address',shown(info.mac_address)],['Subnet mask',shown(info.netmask)],['Gateway',shown(info.gateway)],['DHCP',bool(info.dhcp,'Enabled','Disabled')],['TCP port',amount(info.tcp_port)]]))}
      ${fold('diagnostics-clock','Clock & time zone','Synchronization and daylight saving rule',rows([['Clock synchronized',bool(info.clock_synchronized)],['Clock source',clockSources[info.clock_source]?t(clockSources[info.clock_source]):t('Unknown')],['Last synchronization age',duration(info.clock_sync_age_seconds)],['UTC offset',num(info.utc_offset_minutes) === null ? t('Unknown') : t('{count} min',{count:format.format(num(info.utc_offset_minutes))})],['European daylight saving rule',bool(info.eu_dst,'Enabled','Disabled')]]))}
      ${fold('diagnostics-history','Connection history since boot','Cumulative counters, reset when the Cube restarts',`<p class="diag-history-note">${esc(t("Historical totals describe past events; they do not indicate a current connection failure."))}</p>${rows([['Connection attempts',amount(info.mqtt_connection_attempts)],['Disconnects',amount(info.mqtt_disconnects)],['Authentication failures',amount(info.mqtt_authentication_failures)],['Protocol errors',amount(info.mqtt_protocol_errors)],['Acknowledgement timeouts',amount(info.mqtt_puback_timeouts)]])}`)}
      ${fold('diagnostics-devices','Device health',t('{count} devices · last reported radio and battery status',{count:format.format(Array.isArray(model.devices)?model.devices.length:0)}),deviceRows ? `<div class="diag-table-scroll" tabindex="0" role="region" aria-label="${esc(t("Device diagnostics table, scroll horizontally for more columns"))}"><table><thead><tr>${['Device / RF address','Status','Battery','Radio flag','Signal','Report age','Command status',''].map(label => `<th scope="col">${label ? esc(t(label)) : `<span aria-label="${esc(t("Actions"))}"></span>`}</th>`).join('')}</tr></thead><tbody>${deviceRows}</tbody></table></div>` : `<p class="diag-empty">${esc(t("No devices reported."))}</p>`,'diag-full')}
    </div>
    <p class="diag-export-note">${esc(t("The JSON export includes versions, counters and device health using report-local aliases. Network addresses, identities, names, credentials and raw packet data are excluded. Review the report before sharing."))}</p>
  </section>`;
}

export const MESSAGES=[
  "Clock source", "Last synchronization age", "NTP", "MQTT", "Console",
  "A read-only view of your Cube’s latest reported health, radio activity and connection details.",
  "Acknowledgement timeouts",
  "Actions",
  "Authentication failures",
  "Battery",
  "Broker",
  "Broker acknowledgements",
  "Build",
  "Build date",
  "Build information and Cube radio identity",
  "Clock",
  "Clock & time zone",
  "Clock synchronized",
  "Command status",
  "Conflict",
  "Connection",
  "Connection attempts",
  "Connection history since boot",
  "Credit checks",
  "Cube diagnostics",
  "Cube health",
  "Cumulative counters, reset when the Cube restarts",
  "DHCP",
  "Details",
  "Device / RF address",
  "Device diagnostics table, scroll horizontally for more columns",
  "Device health",
  "Disabled",
  "Disconnects",
  "Download diagnostics (JSON)",
  "Enabled",
  "Error",
  "European daylight saving rule",
  "Firmware",
  "Firmware & identity",
  "Firmware protocol",
  "Gateway",
  "Historical totals describe past events; they do not indicate a current connection failure.",
  "IP address",
  "Identity conflict",
  "Identity record offset",
  "Identity scan pending",
  "Identity valid",
  "Invalid",
  "Last reported broker and transport settings",
  "Local addressing and network configuration",
  "Low",
  "MAC address",
  "MQTT connection",
  "Network details",
  "No",
  "No devices reported.",
  "No error reported",
  "Not reported",
  "Not synchronized",
  "OK",
  "Plaintext",
  "Protocol errors",
  "Queued commands",
  "Radio activity",
  "Radio address",
  "Radio credit",
  "Radio flag",
  "Radio identity",
  "Radio queue",
  "Received frames",
  "Receiving telemetry",
  "Reconnect delay",
  "Report age",
  "Scanning",
  "Serial number",
  "Settings source",
  "Signal",
  "Since boot",
  "Status",
  "Subnet mask",
  "Synchronization and daylight saving rule",
  "Synchronized",
  "TCP port",
  "TLS",
  "The Cube clock was last reported as not synchronized. Some time-dependent commands may be unavailable until synchronization.",
  "The Cube is unavailable. Values below are last reported and may be out of date.",
  "The JSON export includes versions, counters and device health using report-local aliases. Network addresses, identities, names, credentials and raw packet data are excluded. Review the report before sharing.",
  "The last reported radio identity has a conflict. Review the firmware and identity details.",
  "The last reported radio identity is invalid. Review the firmware and identity details.",
  "Traffic, queue and airtime budget",
  "Transport",
  "UTC offset",
  "Unavailable",
  "Unknown",
  "Uptime not reported",
  "Verified",
  "Yes"
];
