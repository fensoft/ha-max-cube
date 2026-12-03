import {Localizer} from './max-localize.js?v=59a8d670dae9';
/* MAX! Cube native panel. No dependencies, tokens, or direct MQTT connections. */
import "./max-device-panel.js?v=59a8d670dae9";
import "./max-name-import.js?v=59a8d670dae9";
import "./max-cube-firmware.js?v=59a8d670dae9";
import { buildDiagnostics } from "./max-diagnostics.js?v=59a8d670dae9";
import {renderDiagnostics} from "./max-diagnostics-view.js?v=59a8d670dae9";
import {readBackupSettings} from './max-backup-settings.js?v=59a8d670dae9';
export const CARD_VERSION = "1.0.0";
const UNKNOWN = new Set(["unknown", "unavailable", "", undefined, null]);
const ROOT = "max_bridge_";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const number = (v) => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const live = (s) => !!s && !UNKNOWN.has(s.state);

export function buildModel(hass, registry, config = {}) {
  const roots = registry.filter((e) => e.platform === "mqtt" && e.unique_id?.startsWith(ROOT));
  const selected = config.cube_entity && roots.find((e) => e.entity_id === config.cube_entity);
  const deviceIds = [...new Set(roots.map((e) => e.device_id).filter(Boolean))];
  if (config.cube_entity && !selected) return { error: "The configured Cube entity was not found in the MQTT registry." };
  if (!selected && deviceIds.length > 1) return { error: "Choose this Cube with cube_entity in the card configuration." };
  const cubeId = selected?.device_id || deviceIds[0];
  if (!cubeId) return { error: "No MAX! Cube found. Check MQTT discovery and the Cube connection." };
  const cubeEntries = roots.filter((e) => e.device_id === cubeId);
  const rootEntities = Object.fromEntries(cubeEntries.map((e) => [e.unique_id.slice(ROOT.length), e]));
  const anchor = cubeEntries.map((e) => hass.states[e.entity_id]).find((s) => s?.attributes?.max_radio_address_source === "Cube DataFlash");
  const info = anchor?.attributes || {};
  const age = anchor?.last_updated ? (Date.now() - Date.parse(anchor.last_updated)) / 1000 : Infinity;
  const connected = hass.connected !== false && live(anchor) && age < 100;
  const grouped = new Map();
  for (const entry of registry) {
    const match = entry.platform === "mqtt" && /^max_([0-9a-f]{6})_(.+)$/i.exec(entry.unique_id || "");
    if (!match) continue;
    const address = match[1].toUpperCase();
    if (!grouped.has(address)) grouped.set(address, { address, entities: Object.create(null) });
    grouped.get(address).entities[match[2]] = entry;
  }
  const devices = [...grouped.values()].map((d) => {
    const entries = Object.values(d.entities);
    const id = entries.find((e) => e.device_id)?.device_id;
    const device = hass.devices?.[id];
    const main = d.entities.climate || d.entities.window || d.entities.button;
    const state = main && hass.states[main.entity_id];
    const attributes = entries.map((e) => hass.states[e.entity_id]?.attributes).find((a) => a && Object.hasOwn(a, "group_id")) || {};
    const battery = d.entities.battery && hass.states[d.entities.battery.entity_id];
    const roomState = d.entities.room && hass.states[d.entities.room.entity_id];
    const roomName = live(roomState) ? roomState.state : "";
    const haArea = main?.area_id || device?.area_id || entries.find(e => e.area_id)?.area_id;
    const areaId = haArea || (roomName ? "mqtt-room:" + roomName : undefined);
    const areaName = haArea ? hass.areas?.[haArea]?.name : roomName;
    const backupEntry=d.entities.backup_configuration;
    const backupState=hass.states[backupEntry?.entity_id];
    const backupSnapshot=backupState?.state==='Imported backup'?{...backupState.attributes,state:backupState.state}:null;
    const backupIdentity={address:d.address,kind:attributes.device_type,cubeRadio:info.max_radio_address};
    const backup=readBackupSettings(backupSnapshot,{...backupIdentity,serial:attributes.serial_number})&&readBackupSettings(backupSnapshot,{...backupIdentity,serial:device?.serial_number});
    return { ...d, id, main, attributes, battery, areaId, areaName, backup,
      name: device?.name_by_user || device?.name || `MAX! ${d.address}`,
      status: !connected ? "Cube unavailable" : !state || state.state === "unknown" ? "Unknown" : state.state === "unavailable" ? "Offline" : "Online",
      state,
      present: entries.some((e) => hass.states[e.entity_id]),
    };
  }).filter((d) => d.present).sort((a, b) => a.name.localeCompare(b.name));
  return { info, connected, anchor, rootEntities, devices, cubeId, cubeCount:deviceIds.length,
    entityRegistry: registry, deviceRegistry: hass.devices || {}, areas: hass.areas || {},
    name: hass.devices?.[cubeId]?.name_by_user || hass.devices?.[cubeId]?.name || "MAX! Cube" };
}

const STYLE = `
  :host{display:block;container-type:inline-size;color:var(--primary-text-color,#e5edf5);font-family:var(--paper-font-body1_-_font-family,system-ui)}
  *{box-sizing:border-box}ha-card{display:block;border-radius:var(--ha-card-border-radius,20px);background:var(--ha-card-background,var(--card-background-color,#17212d));overflow:hidden}
  .wrap{padding:24px}.top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.eyebrow{font-size:11px;font-weight:750;letter-spacing:.13em;text-transform:uppercase;color:var(--secondary-text-color,#9aaabc)}
  h1{font-size:26px;letter-spacing:-.035em;margin:5px 0 8px}h2{font-size:16px;margin:0 0 12px}h3{font-size:14px;margin:0 0 8px}p{line-height:1.55}.muted,.hint{color:var(--secondary-text-color,#9aaabc);font-size:13px}.hint{margin:10px 0 0}
  .badge{border-radius:24px;padding:7px 11px;font-size:12px;white-space:nowrap;background:color-mix(in srgb,var(--primary-color,#40a9c9) 13%,transparent)}.ok{color:var(--success-color,#52bd98)}.warn{color:var(--warning-color,#eeae57)}.bad{color:var(--error-color,#ee7777)}
  .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:20px 0}.metric,.panel{border:1px solid var(--divider-color,#344251);border-radius:14px;padding:16px;background:var(--secondary-background-color,#1a2734)}.metric .value{font-size:28px;font-weight:650;letter-spacing:-.04em;line-height:1.3;margin:5px 0}.label{font-size:12px;color:var(--secondary-text-color,#9aaabc)}
  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:11px 0;border-bottom:1px solid var(--divider-color,#344251)}.row:last-child{border:0}.row>span:last-child{text-align:end;overflow-wrap:anywhere}.name{font-weight:600;font-size:14px}.sub{font-size:12px;color:var(--secondary-text-color,#9aaabc);margin-top:4px}.notice{padding:12px 14px;border-radius:10px;border-inline-start:3px solid var(--warning-color,#eeae57);background:color-mix(in srgb,var(--warning-color,#eeae57) 9%,transparent);font-size:13px;margin:15px 0}
  button,select{font:inherit;color:inherit}button{cursor:pointer;border:1px solid var(--divider-color,#344251);border-radius:10px;padding:10px 13px;background:transparent;text-align:start}button:hover{background:color-mix(in srgb,var(--primary-color,#40a9c9) 10%,transparent)}button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:3px}button:disabled{cursor:not-allowed;opacity:.45}.danger{color:var(--error-color,#ee7777);border-color:color-mix(in srgb,var(--error-color,#ee7777) 50%,transparent)}.link{padding:0;border:0;background:none;color:var(--primary-color,#40a9c9)}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
  select{display:block;width:100%;padding:12px;border:1px solid var(--divider-color,#344251);border-radius:10px;background:var(--card-background-color,#17212d);margin:9px 0 15px}label{font-size:13px}input[type=checkbox]{width:20px;height:20px;accent-color:var(--primary-color,#40a9c9)}summary{cursor:pointer;padding:16px 0;font-size:15px;font-weight:600}details{border-top:1px solid var(--divider-color,#344251);margin-top:16px}.empty{padding:20px 0;color:var(--secondary-text-color,#9aaabc)}.toast{padding:12px;border-radius:10px;margin:12px 0;background:var(--secondary-background-color,#1a2734);font-size:13px}.tools{display:flex;gap:8px;align-items:center}
  dialog{color:var(--primary-text-color,#e5edf5);background:var(--card-background-color,#17212d);border:1px solid var(--divider-color,#344251);border-radius:18px;padding:24px;max-width:min(480px,calc(100vw - 32px))}dialog::backdrop{background:#0009}dialog h2{font-size:20px}dialog .actions{justify-content:flex-end}.address{font-family:var(--code-font-family,monospace);direction:ltr;unicode-bidi:isolate}
  .maintenance{display:grid;gap:20px;margin-top:16px}.maintenance>p{margin:0}.maintenance-actions{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:stretch}.maintenance-actions>[data-firmware]{min-width:0}
  .maintenance-card{min-width:0;padding:22px;border:1px solid var(--divider-color,#344251);border-radius:16px;background:var(--card-background-color,#17212d)}.maintenance-card h2{font-size:17px;margin:0 0 5px}.maintenance-card .hint{margin:0;line-height:1.55}.maintenance-head{display:flex;align-items:flex-start;gap:13px;margin-bottom:18px}.maintenance-head>div:last-child{min-width:0}.maintenance-icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:40px;height:40px;border-radius:12px;background:color-mix(in srgb,var(--primary-color,#40a9c9) 12%,transparent);color:var(--primary-color,#40a9c9)}.maintenance-icon svg{width:22px;height:22px}.maintenance .actions button{min-height:44px}.maintenance-pairing{display:flex;flex-direction:column;justify-content:space-between}.maintenance-pairing .actions{margin-top:20px}.maintenance-pairing button{display:inline-flex;align-items:center;gap:9px}.maintenance-pairing button svg{width:18px;height:18px}.maintenance .eyebrow{font-size:10px;margin-bottom:6px;letter-spacing:.1em}
  .preference-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.preference-grid .row{min-width:0;align-items:flex-start;border:1px solid var(--divider-color,#344251);padding:16px;border-radius:12px;background:var(--secondary-background-color,#1a2734);gap:12px}.preference-grid .row>span{min-width:0}.preference-grid .name{display:block;font-size:13px;line-height:1.4}.preference-grid .sub{line-height:1.5;margin-top:6px}.preference-grid input[type=checkbox]{appearance:none;position:relative;flex-shrink:0;width:38px;height:22px;margin:1px 0 0;border:0;border-radius:20px;background:var(--disabled-color,#6d7f8e);cursor:pointer;transition:background .15s}.preference-grid input[type=checkbox]::before{content:'';position:absolute;top:3px;inset-inline-start:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .15s}.preference-grid input:checked{background:var(--primary-color,#40a9c9)}.preference-grid input:checked::before{transform:translateX(16px)}.preference-grid input:disabled{opacity:.45;cursor:not-allowed}.preference-grid input:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:3px}.preference-note{margin-top:12px!important;font-size:12px!important}
  details.maintenance-fold{margin:0;border:1px solid var(--divider-color,#344251);border-radius:12px;background:var(--card-background-color,#17212d)}.maintenance-fold>summary{display:flex;align-items:center;gap:12px;list-style:none;padding:17px 18px;font-size:14px}.maintenance-fold>summary::-webkit-details-marker{display:none}.maintenance-fold>summary::after{content:'';width:8px;height:8px;border-right:2px solid var(--secondary-text-color,#9aaabc);border-bottom:2px solid var(--secondary-text-color,#9aaabc);transform:rotate(45deg);margin:0 3px 4px auto;flex-shrink:0;transition:transform .15s}.maintenance-fold[open]>summary::after{transform:rotate(225deg);margin-bottom:-4px}.summary-copy{display:grid;gap:5px;min-width:0}.summary-copy .sub{margin:0;font-weight:400;line-height:1.45}.maintenance-fold>.fold-body{padding:0 18px 18px}.maintenance-fold[open]>summary{padding-bottom:16px}.maintenance .notice{margin:0}.maintenance .badge{font-size:11px}
  @container(max-width:760px){.maintenance-actions,.preference-grid{grid-template-columns:1fr}.maintenance-card{padding:18px}.maintenance-fold>summary{padding:15px}.maintenance-fold>.fold-body{padding:0 15px 15px}.maintenance .actions{gap:8px}.maintenance .actions button{flex:1;justify-content:center}.maintenance .maintenance-head{gap:11px}.preference-grid .row{align-items:center}.maintenance{gap:16px}}
  :host([dir=rtl]) .preference-grid input:checked::before{transform:translateX(-16px)}
  .maintenance-actions.single{grid-template-columns:1fr}@media(prefers-reduced-motion:reduce){.preference-grid input[type=checkbox],.preference-grid input[type=checkbox]::before,.maintenance-fold>summary::after{transition:none}}
  @container(max-width:550px){.wrap{padding:18px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metrics .metric:last-child{grid-column:1/-1}.grid{grid-template-columns:1fr}.metric{padding:13px}h1{font-size:23px}.top{gap:10px}.badge{font-size:11px}.row{gap:10px}}
`;

export class MaxCubeCard extends HTMLElement {
  constructor() {
    super(); this.attachShadow({ mode: "open" });this._localizer=new Localizer();this._localeBindings=[]; this._registry = []; this._expanded = new Set(); this._subscriptions = [];
    this.shadowRoot.addEventListener('click',event=>{if(event.composedPath().some(node=>node instanceof Element&&node.matches('[data-download-diagnostics]')))this._downloadDiagnostics();});
    this.shadowRoot.addEventListener("focusout", () => setTimeout(() => this._schedule(), 0));
  }
  get localizer(){return this._localizer;}
  set localizer(value){
    this._externalLocalizer=!!value;if(value===this._localizer)return;
    this._unsubscribeLocale?.();this._localizer=value||new Localizer();this._subscribeLocale();
    for(const child of [this._devicePanel,this._nameImporter,this._firmwarePanel])if(child)child.localizer=this.localizer;
  }
  get t(){return this.localizer.t;}
  _subscribeLocale(){this._unsubscribeLocale?.();this._unsubscribeLocale=this.localizer.subscribe(()=>this._refreshLocale());this._refreshLocale();}
  _refreshLocale({diagnostics=true}={}){
    this.lang=this.localizer.language;this.dir=this.localizer.direction;
    // Bindings refer to authored messages, never matching or translating DOM text.
    for(const binding of this._localeBindings||[]){
      const node=this.shadowRoot.querySelector(`[data-max-i18n="${binding.id}"]`);
      if(node)node.textContent=binding.value?binding.value():this.t(binding.message,typeof binding.values==='function'?binding.values():binding.values);
    }
    for(const node of this.shadowRoot.querySelectorAll('[data-toggle-label]'))node.setAttribute('aria-label',this.t(node.dataset.toggleLabel));
    this.shadowRoot.querySelector('[data-refresh]')?.setAttribute('aria-label',this.t('Refresh registry'));
    if(this._dialogHost){this._dialogHost.lang=this.localizer.language;this._dialogHost.dir=this.localizer.direction;}
    this._refreshConfirmation?.();
    const diagnosticsHost=diagnostics&&this.shadowRoot.querySelector('[data-diagnostics-view]');
    if(diagnosticsHost&&this._model){
      for(const detail of diagnosticsHost.querySelectorAll('details[data-section]'))detail.open?this._expanded.add(detail.dataset.section):this._expanded.delete(detail.dataset.section);
      diagnosticsHost.innerHTML=renderDiagnostics(this._model,this._hass,{expanded:this._expanded,localizer:this.localizer});
      for(const detail of diagnosticsHost.querySelectorAll('details[data-section]'))detail.addEventListener('toggle',()=>detail.open?this._expanded.add(detail.dataset.section):this._expanded.delete(detail.dataset.section));
    }
  }
  text(message,values={}){
    const id=this._localeBindings.length;this._localeBindings.push({id,message,values});
    return `<span data-max-i18n="${id}">${esc(this.t(message,typeof values==='function'?values():values))}</span>`;
  }
  _value(value){
    if(value===null||value===undefined||value==='Unknown')return this.text('Unknown');
    if(typeof value==='object'&&value.message)return this.text(value.message,value.values);
    if(typeof value==='number'){
      const id=this._localeBindings.length,format=()=>new Intl.NumberFormat(this.localizer.language).format(value);
      this._localeBindings.push({id,value:format});return `<span data-max-i18n="${id}">${esc(format())}</span>`;
    }
    return esc(value);
  }
  _count(value){return number(value)===null?this.t('Unknown'):new Intl.NumberFormat(this.localizer.language).format(number(value));}
  setConfig(config) {
    if (!["overview", "devices", "maintenance", "diagnostics"].includes(config.view || "overview")) throw Error(this.t("view must be overview, devices, maintenance or diagnostics"));
    if (this._config && this._config.view !== (config.view || "overview")) { this._devicePanel?.dispose(); this._nameImporter?.stop(); this._firmwarePanel?.stop(); }
    this._config = { ...config, view: config.view || "overview" }; this._schedule();
  }
  set hass(hass) {
    const changed = !this._hass || this._hass.connection !== hass.connection;
    if (changed) {
      // A replacement HA connection owns a new registry subscription lifecycle.
      // Late results from the previous connection must not overwrite this one.
      this._generation = (this._generation || 0) + 1;
      for (const unsubscribe of this._subscriptions) unsubscribe();
      this._subscriptions = []; this._loading = false; this._loadToken = undefined;
    }
    this._hass = hass;if(!this._externalLocalizer)this.localizer.setLanguage(hass.locale?.language||hass.language||'en');
    if(this._firmwarePanel){const model=this._buildModel();if(this._config.view==='maintenance')this._firmwarePanel.update(hass,model);else this._firmwarePanel.stop();}
    if (this._nameImporter && this._registry.length) {
      const model = this._buildModel();
      if (!model.error) this._nameImporter.update(hass, model); else this._nameImporter.stop();
    }
    if (changed && this.isConnected) this._loadRegistry();
    if (this._devicePanel && this._registry.length) { const model = this._buildModel(); if (!model.error) this._devicePanel.update(hass, model); else this._devicePanel.dispose(); }
    const signature = this._registry.map((e) => hass.states[e.entity_id]);
    if (changed || signature.some((s, i) => s !== this._stateRefs?.[i]) || signature.length !== this._stateRefs?.length || this._devicesRef !== hass.devices || this._connected !== hass.connected || this._adminAccess !== hass.user?.is_admin) {
      this._stateRefs = signature; this._devicesRef = hass.devices; this._connected = hass.connected; this._adminAccess = hass.user?.is_admin; this._schedule();
    }
  }
  connectedCallback() {
    this._subscribeLocale();
    if (this._hass) this._loadRegistry(); this._schedule();
    clearInterval(this._freshnessTimer); this._freshnessTimer = setInterval(() => this._schedule(), 15000);
  }
  disconnectedCallback() {
    this._unsubscribeLocale?.();
    this._devicePanel?.dispose(); this._nameImporter?.stop(); this._firmwarePanel?.stop();
    this._generation = (this._generation || 0) + 1;
    this._loading = false; this._loadToken = undefined;
    for (const unsub of this._subscriptions) unsub(); this._subscriptions = []; clearTimeout(this._refreshTimer);
    clearInterval(this._freshnessTimer);
    this._dialog?.close(); this._dialogHost?.remove();
  }
  _schedule() {
    if (this._scheduled) return;
    this._scheduled = true;
    requestAnimationFrame(() => { this._scheduled = false; if (this.isConnected) this._render(); });
  }
  async _loadRegistry() {
    if (!this._hass || this._loading) return;
    this._loading = true; const token = this._loadToken = {}; const generation = this._generation || 0; const hass = this._hass;
    try {
      const results = await Promise.allSettled([hass.callWS({ type: "config/entity_registry/list" }), hass.callWS({ type: "config/device_registry/list" }), hass.callWS({ type: "config/area_registry/list" })]);
      if (!this.isConnected || generation !== (this._generation || 0)) return;
      if (results[0].status !== "fulfilled") throw results[0].reason;
      const registry = results[0].value;
      if (results[1].status === "fulfilled" && Array.isArray(results[1].value)) this._deviceRegistry = Object.fromEntries(results[1].value.filter(d=>d.id).map(d=>[d.id,d]));
      if (results[2].status === "fulfilled" && Array.isArray(results[2].value)) this._areaRegistry = Object.fromEntries(results[2].value.filter(a=>a.area_id).map(a=>[a.area_id,a]));
      this._registry = registry.filter((e) => e.platform === "mqtt" && /^max_(?:bridge_|[0-9a-f]{6}_)/i.test(e.unique_id || ""));
      this._error = "";
      if (!this._subscriptions.length && hass.connection?.subscribeEvents) {
        for (const event of ["entity_registry_updated", "device_registry_updated", "area_registry_updated"]) {
          const unsub = await hass.connection.subscribeEvents(() => {
            clearTimeout(this._refreshTimer); this._refreshTimer = setTimeout(() => this._loadRegistry(), 300);
          }, event);
          if (this.isConnected && generation === (this._generation || 0)) this._subscriptions.push(unsub); else unsub();
        }
      }
    } catch (_) { if (generation === (this._generation || 0)) this._error = "Could not read the entity registry. Check your HA connection and account permissions, then refresh."; }
    finally { if (this._loadToken === token) { this._loading = false; this._schedule(); } }
  }
  _buildModel() { return buildModel({ ...this._hass, devices: { ...this._deviceRegistry, ...this._hass.devices }, areas: { ...this._areaRegistry, ...this._hass.areas } }, this._registry, this._config); }
  _entryState(entry) { return entry && this._hass.states[entry.entity_id]; }
  _enabled(entry) { const state = this._entryState(entry); return !!entry && !entry.disabled_by && !!state && state.state !== "unavailable"; }
  _more(entry) {
    if (entry) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: entry.entity_id }, bubbles: true, composed: true }));
  }
  _metric(label, value, note, tone = "") { return `<div class="metric"><div class="label">${this.text(label)}</div><div class="value ${esc(tone)}">${this._value(value)}</div><div class="sub">${note}</div></div>`; }
  _row(label, value, cls = "") { return `<div class="row"><span>${this.text(label)}</span><span class="${esc(cls)}">${this._value(value)}</span></div>`; }
  _overview(m) {
    const a = m.info, known = number(a.known_devices), online = number(a.online_devices);
    const offline = known !== null && online !== null ? Math.max(0, known - online) : null;
    const identity = a.identity_scan_pending === true ? "Scanning" : a.identity_conflict === true ? "Conflict" : a.identity_valid === true ? "Verified" : a.identity_valid === false ? "Invalid" : "Unknown";
    return `${!m.connected ? `<div class="notice">${this.text("Cube unavailable or telemetry stale. Values below are last reported, not current device health.")}</div>` : ""}
      <div class="metrics">${this._metric("Known devices", known, this.text("{online} online · {offline} offline",()=>({online:this._count(online),offline:this._count(offline)})))}
      ${this._metric("Low batteries", number(a.low_battery_devices), this.text("Battery unknown: {count}",()=>({count:this._count(a.battery_unknown_devices)})), number(a.low_battery_devices) > 0 ? "warn" : "")}
      ${this._metric("Radio queue", number(a.radio_queue), this.text("{count} slots · credits {credits}",()=>({count:this._count(a.radio_queue_capacity),credits:a.radio_credit_checks||this.t("Unknown")})))}</div>
      <div class="grid"><div class="panel"><h2>${this.text("MQTT")}</h2>${this._row("Availability", {message:m.connected ? "Connected" : "Unavailable"}, m.connected ? "ok" : "bad")}${this._row("Broker", a.mqtt_broker)}${this._row("Confirmed saves", number(a.mqtt_persistent_acks))}${this._row("PUBACK timeouts since boot", number(a.mqtt_puback_timeouts))}</div>
      <div class="panel"><h2>${this.text("Cube identity")}</h2>${this._row("Original identity", {message:identity}, identity === "Verified" ? "ok" : identity === "Scanning" ? "" : "warn")}${this._row("MAX! address", a.max_radio_address, "address")}${this._row("Serial number", a.serial_number || "Unknown")}${this._row("Clock", {message:a.clock_synchronized === true ? "Synchronized" : a.clock_synchronized === false ? "Needs synchronization" : "Unknown"})}</div></div>
      <p class="hint">${this.text("Battery counts use received radio flags. Zero low-battery alerts does not mean all batteries are known.")}</p>
      <details data-section="attention" ${this._expanded.has("attention") ? "open" : ""}><summary>${this.text("Devices needing attention")}</summary>${this._deviceList(m, true)}</details>`;
  }
  _deviceList(m, attention = false) {
    const devices = m.devices.filter((d) => !attention || d.status !== "Online" || d.battery?.state === "on");
    if (!devices.length) return `<p class="empty">${this.text("No reported device alerts.")}</p>`;
    return devices.map((d) => `<div class="row"><div><button class="link name" data-more="${esc(d.main?.entity_id || "")}">${esc(d.name)}</button><div class="sub address">${esc(d.address)} · ${d.attributes.group_id === null || d.attributes.group_id === undefined ? this.text("Group unknown") : this.text("Group {group}",{group:d.attributes.group_id})}</div></div><div><span class="${d.status === "Online" ? "ok" : "warn"}">${this.text(d.status)}</span><div class="sub">${this.text("Battery: {state}",()=>({state:this.t(d.battery?.state === "on" ? "LOW" : d.battery?.state === "off" ? "OK" : "Unknown")}))}</div></div></div>`).join("");
  }
  _toggle(m, key, label, hint) {
    const entry = m.rootEntities[key], state = this._entryState(entry);
    return `<label class="row"><span><span class="name">${this.text(label)}</span><div class="sub">${this.text(hint)}</div></span><input type="checkbox" data-toggle="${esc(key)}" aria-label="${esc(this.t(label))}" data-toggle-label="${esc(label)}" ${state?.state === "on" ? "checked" : ""} ${this._enabled(entry) && m.connected ? "" : "disabled"}></label>`;
  }
  _maintenance(m) {
    const hidden = (key) => this._entryState(m.rootEntities[key])?.state !== "off";
    const network = !hidden("hide_advanced_settings");
    const icon=paths=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    const plus=icon(`<path d="M12 5v14M5 12h14"/>`);
    const sliders=icon(`<path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>`);
    const summary=(title,hint)=>`<span class="summary-copy"><span>${this.text(title)}</span><span class="sub">${this.text(hint)}</span></span>`;
    return `<div class="maintenance"><p class="hint">${this.text("Set up your Cube, choose visible controls and manage backups.")}</p>
      ${!m.connected?`<div class="notice" role="status">${this.text("Cube unavailable. Firmware and MQTT setup remain available; device actions need a fresh connection.")}</div>`:''}
      <div class="maintenance-actions ${this._hass.user?.is_admin===true?'':'single'}">${this._hass.user?.is_admin===true?`<div data-firmware></div>`:''}
      <section class="maintenance-card maintenance-pairing" aria-labelledby="pairing-title"><div><div class="maintenance-head"><span class="maintenance-icon">${plus}</span><div><div class="eyebrow">${this.text("EXPAND YOUR SYSTEM")}</div><h2 id="pairing-title">${this.text("Add a device")}</h2><p class="hint">${this.text("Open a 60-second pairing window, then put your thermostat or contact into pairing mode.")}</p></div></div></div><div><div class="actions"><button data-pair ${m.connected && this._enabled(m.rootEntities.pair) ? "" : "disabled"}>${plus}${this.text("Pair a device · 60 seconds")}</button></div>${!m.connected?`<p class="hint" style="margin-top:10px">${this.text("Available when the Cube is connected.")}</p>`:''}</div></section></div>
      <section class="maintenance-card" aria-labelledby="preferences-title"><div class="maintenance-head"><span class="maintenance-icon">${sliders}</span><div><h2 id="preferences-title">${this.text("Display preferences")}</h2><p class="hint">${this.text("Choose which controls appear throughout the MAX! Cube panel.")}</p></div></div><div class="preference-grid">
      ${this._toggle(m, "hide_week_profiles", "Hide Schedule", "Weekly profiles and vacation controls")}
      ${this._toggle(m, "hide_advanced_settings", "Hide Network Settings", "Groups, links, reset and removal controls")}
      ${this._toggle(m, "hide_device_settings", "Hide Advanced Settings", "Temperature, valve and clock configuration")}
      </div><p class="hint preference-note">${this.text("Preferences are saved on the Cube.")}</p></section>
      ${network?`<section class="maintenance-card" aria-labelledby="cube-radio-title"><h2 id="cube-radio-title">${this.text("Cube radio settings")}</h2><p class="hint">${this.text("These settings apply to the Cube and all devices.")}</p>${this._toggle(m, "filter", "Filter Unknown Devices", "Restrict discovery of new radio senders; existing entries remain")}</section>`:''}
      ${this._hass.user?.is_admin === true ? `<details class="maintenance-fold" data-section="names" ${this._expanded.has("names") ? "open" : ""}><summary>${summary('Import backup (.max)','Restore names, areas, advanced settings and weekly schedules.')}</summary><div class="fold-body"><div data-name-import></div></div></details>` : ""}
      <p class="hint"><a href="/local-max-cube/devices">${this.text("For device controls, schedules, settings and partners, open a device in Devices.")}</a></p></div>`;
  }
  _diagnostics(m) {
    return `<div data-diagnostics-view>${renderDiagnostics(m,this._hass,{expanded:this._expanded,localizer:this.localizer})}</div>`;
  }
  _render() {
    if (!this._config || !this._hass) return;
    // Updating telemetry must not replace a native editor with unsaved input.
    // Native child cards still receive fresh hass state through the setter.
    let focused = this.shadowRoot.activeElement;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    if (this._firmwarePanel?.wizardOpen) {this._firmwarePanel.update(this._hass,this._buildModel());return;}
    if (focused?.matches('select,textarea,input:not([type="checkbox"]):not([type="button"]),[contenteditable="true"],[data-handle]')) return;
    this._model = this._buildModel();
    const m = this._model;
    const title = this._config.title || ({ overview: m.name || "MAX! Cube", devices: "Everyday controls", maintenance: "Maintenance", diagnostics: "Diagnostics" })[this._config.view];
    const content = this._error || m.error;
    if (this._nameImporter) {
      if (!content && this._config.view === "maintenance") this._nameImporter.update(this._hass, m);
      else this._nameImporter.stop();
    }
    this._localeBindings=[];
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card><div class="wrap"><div class="top"><div><div class="eyebrow">MAX! Cube · ${this.text(({overview:'Overview',devices:'Devices',maintenance:'Maintenance',diagnostics:'Diagnostics'})[this._config.view])}</div><h1>${this._config.title||this._config.view==='overview'?esc(title):this.text(title)}</h1></div><div class="tools"><span class="badge ${m.connected ? "ok" : "warn"}">${this.text(m.connected ? "Connected" : "Unavailable")}</span><button data-refresh aria-label="Refresh registry">↻</button></div></div>
      ${this._message ? `<div role="status" class="toast">${this.text(this._message)}</div>` : ""}
      ${content ? `<p class="empty">${this.text(this._loading ? "Loading MAX! entities…" : content)}</p>${this._config.view==='maintenance'&&this._hass.user?.is_admin===true?`<div data-firmware></div>`:''}` : this._config.view === "overview" ? this._overview(m) : this._config.view === "devices" ? `<div data-device-panel></div>` : this._config.view === "maintenance" ? this._maintenance(m) : this._diagnostics(m)}
      </div></ha-card>`;
    const firmwareSlot=this.shadowRoot.querySelector('[data-firmware]');
    if(firmwareSlot){this._firmwarePanel ||= document.createElement('max-cube-firmware-v59a8d670dae9');this._firmwarePanel.localizer=this.localizer;this._firmwarePanel.update(this._hass,m);firmwareSlot.append(this._firmwarePanel);}else this._firmwarePanel?.stop();
    const nameSlot = this.shadowRoot.querySelector('[data-name-import]');
    if (nameSlot) {
      this._nameImporter ||= document.createElement('max-name-import-v59a8d670dae9');
      this._nameImporter.localizer=this.localizer;this._nameImporter.update(this._hass, m); nameSlot.append(this._nameImporter);
    }
    const deviceSlot = this.shadowRoot.querySelector('[data-device-panel]');
    if (deviceSlot) {
      if (!this._devicePanel) {
        this._devicePanel = document.createElement('max-device-panel-v59a8d670dae9');
        this._devicePanel.addEventListener('max-cube-action', e => { e.stopPropagation(); e.detail.confirm ? this._confirm(e.detail.action) : this._perform(e.detail.action); });
      }
      this._devicePanel.localizer=this.localizer;this._devicePanel.update(this._hass, m); deviceSlot.append(this._devicePanel);
    }
    this.shadowRoot.querySelector("[data-refresh]").addEventListener("click", () => this._loadRegistry());

    this.shadowRoot.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => this._more({ entity_id: b.dataset.more })));
    this.shadowRoot.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => d.open ? this._expanded.add(d.dataset.section) : this._expanded.delete(d.dataset.section)));
    this.shadowRoot.querySelectorAll("[data-toggle]").forEach((input) => input.addEventListener("change", () => {
      const entry = m.rootEntities[input.dataset.toggle];
      this._perform({ domain: "switch", service: input.checked ? "turn_on" : "turn_off", data: { entity_id: entry.entity_id } });
    }));
    this._refreshLocale({diagnostics:false});
    this.shadowRoot.querySelector("[data-pair]")?.addEventListener("click", () => this._confirm({ title: "Open pairing for 60 seconds?", description: "Nearby MAX! devices entering pairing mode can be admitted during this window.", domain: "button", service: "press", data: { entity_id: m.rootEntities.pair.entity_id } }));
  }
  _downloadDiagnostics(){
      const report = buildDiagnostics(this._buildModel(), this._hass, CARD_VERSION);
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "max-cube-diagnostics.json";
      document.body.append(link);
      try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  _confirm(action) {
    /* Keep the dialog outside the rerendered card, preserving focus and the exact
     * selected target even when HA state updates arrive while it is open. */
    if (this._dialog?.open) return;
    action.uniqueId = this._registry.find((e) => e.entity_id === action.data.entity_id)?.unique_id;
    const dialog = document.createElement("dialog"); this._dialog = dialog;
    let submitted = false;
    dialog.setAttribute("aria-labelledby", "confirmation-title"); dialog.setAttribute("aria-describedby", "confirmation-description");
    dialog.innerHTML = `<h2 id="confirmation-title">${esc(this.t(action.titleMessage||action.title,action.titleValues))}</h2><p id="confirmation-description">${esc(this.t(action.descriptionMessage||action.description,action.descriptionValues))}</p><div class="actions"><button data-cancel>${esc(this.t("Cancel"))}</button><button class="danger" data-confirm>${esc(this.t("Confirm"))}</button></div>`;
    // A body-level host survives replacement of the card and uses HA theme variables.
    const host = document.createElement("div"); host.attachShadow({ mode: "open" });
    host.shadowRoot.innerHTML = `<style>${STYLE}</style>`; host.shadowRoot.append(dialog); document.body.append(host); this._dialogHost = host;
    dialog.addEventListener("close", () => { host.remove(); if (this._dialog === dialog) this._dialog = null; if (this._dialogHost === host) this._dialogHost = null; });
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); dialog.close(); });
    dialog.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dialog.close(); } });
    dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
    dialog.querySelector("[data-confirm]").addEventListener("click", () => {
      if (submitted) return;
      submitted = true;
      const model = this._buildModel();
      const entry = this._registry.find((e) => e.entity_id === action.data.entity_id);
      if (!this._actionAllowed(action,model) || entry?.unique_id !== action.uniqueId) {
        dialog.close(); this._message = "The target is no longer available. Nothing was sent."; this._schedule(); return;
      }
      dialog.close(); this._perform(action);
    });
    this._refreshConfirmation=()=>{
      dialog.querySelector('#confirmation-title').textContent=this.t(action.titleMessage||action.title,action.titleValues);
      dialog.querySelector('#confirmation-description').textContent=this.t(action.descriptionMessage||action.description,action.descriptionValues);
      dialog.querySelector('[data-cancel]').textContent=this.t('Cancel');dialog.querySelector('[data-confirm]').textContent=this.t('Confirm');
    };
    host.lang=this.localizer.language;host.dir=this.localizer.direction;
    dialog.addEventListener('close',()=>{if(this._refreshConfirmation===refresh)this._refreshConfirmation=null;});const refresh=this._refreshConfirmation;
    dialog.showModal(); dialog.querySelector("[data-cancel]").focus();
  }
  _actionAllowed(action,model){
    const entry=this._registry.find(e=>e.entity_id===action.data.entity_id);
    if(model.error||!model.connected||!this._enabled(entry))return false;
    if(!action.address)return true;
    const device=model.devices.find(d=>d.address===action.address);
    const key=Object.entries(device?.entities||{}).find(([,e])=>e.entity_id===action.data.entity_id)?.[0];
    if(!key)return false;
    const network=['link','unlink','group_id','remove_group','factory_reset','forget'].includes(key);
    const advanced=['config_temperatures','config_valve','display_mode','time'].includes(key);
    const schedule=['vacation','vacation_until'].includes(key)||key.startsWith('week_profile_');
    if((network||advanced||schedule||['name','room'].includes(key))&&this._hass.user?.is_admin!==true)return false;
    const hide=network?'hide_advanced_settings':advanced?'hide_device_settings':schedule?'hide_week_profiles':null;
    return !hide||this._entryState(model.rootEntities[hide])?.state==='off';
  }
  async _perform(action) {
    try {
      const model = this._buildModel();
      if (!this._actionAllowed(action,model)) { this._message = "The target is unavailable or access changed. Nothing was sent."; this._schedule(); return; }
      await this._hass.callService(action.domain, action.service, action.data);
      this._message = "Request submitted. Reported values update after confirmation; check Command Status for radio operations.";
    } catch (_) { this._message = "Home Assistant could not submit the request. Check the connection and entity availability."; }
    if (action.address && this._devicePanel?.selected === action.address) {
      this._devicePanel.message = this._message; this._devicePanel.renderDrawer();
    }
    this._schedule();
  }
}

if (!customElements.get("max-cube-card-v59a8d670dae9")) customElements.define("max-cube-card-v59a8d670dae9", MaxCubeCard);

export const MESSAGES = [
  "Add a device",
  "Availability",
  "Available when the Cube is connected.",
  "Battery counts use received radio flags. Zero low-battery alerts does not mean all batteries are known.",
  "Battery unknown: {count}",
  "Battery: {state}",
  "Broker",
  "Cancel",
  "Choose this Cube with cube_entity in the card configuration.",
  "Choose which controls appear throughout the MAX! Cube panel.",
  "Clock",
  "Confirm",
  "Confirmed saves",
  "Conflict",
  "Connected",
  "Could not read the entity registry. Check your HA connection and account permissions, then refresh.",
  "Cube identity",
  "Cube radio settings",
  "Cube unavailable",
  "Cube unavailable or telemetry stale. Values below are last reported, not current device health.",
  "Cube unavailable. Firmware and MQTT setup remain available; device actions need a fresh connection.",
  "Devices",
  "Devices needing attention",
  "Diagnostics",
  "Display preferences",
  "EXPAND YOUR SYSTEM",
  "Everyday controls",
  "Filter Unknown Devices",
  "For device controls, schedules, settings and partners, open a device in Devices.",
  "Group unknown",
  "Group {group}",
  "Groups, links, reset and removal controls",
  "Hide Advanced Settings",
  "Hide Network Settings",
  "Hide Schedule",
  "Home Assistant could not submit the request. Check the connection and entity availability.",
  "Import backup (.max)",
  "Invalid",
  "Known devices",
  "LOW",
  "Loading MAX! entities…",
  "Low batteries",
  "MAX! Cube",
  "MAX! address",
  "MQTT",
  "Maintenance",
  "Nearby MAX! devices entering pairing mode can be admitted during this window.",
  "Needs synchronization",
  "No MAX! Cube found. Check MQTT discovery and the Cube connection.",
  "No reported device alerts.",
  "OK",
  "Offline",
  "Online",
  "Open a 60-second pairing window, then put your thermostat or contact into pairing mode.",
  "Open pairing for 60 seconds?",
  "Original identity",
  "PUBACK timeouts since boot",
  "Pair a device · 60 seconds",
  "Preferences are saved on the Cube.",
  "Radio queue",
  "Refresh registry",
  "Request submitted. Reported values update after confirmation; check Command Status for radio operations.",
  "Restore names, areas, advanced settings and weekly schedules.",
  "Restrict discovery of new radio senders; existing entries remain",
  "Scanning",
  "Serial number",
  "Set up your Cube, choose visible controls and manage backups.",
  "Synchronized",
  "Temperature, valve and clock configuration",
  "The configured Cube entity was not found in the MQTT registry.",
  "The target is no longer available. Nothing was sent.",
  "The target is unavailable or access changed. Nothing was sent.",
  "These settings apply to the Cube and all devices.",
  "Unavailable",
  "Unknown",
  "Verified",
  "Weekly profiles and vacation controls",
  "view must be overview, devices, maintenance or diagnostics",
  "{count} slots · credits {credits}",
  "{online} online · {offline} offline"
];
