import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDiagnostics} from '../frontend/max-diagnostics-view.js';
import {Localizer} from '../frontend/max-localize.js';

test('diagnostics distinguishes the HACS release from Cube firmware',()=>{
  const html=renderDiagnostics({info:{firmware:'12.0.1'}},{});
  assert.match(html,/data-hacs-version[^>]*>HACS version: development/);
  assert.match(html,/Cube firmware: 12\.0\.1/);
  assert.doesNotMatch(html,/UI build:/);
});

test('diagnostics localizes labels, counts and accessibility without translating identities',async()=>{
  const localizer=new Localizer({loadCatalog:async()=>({'Cube health':'Santé du Cube','Connection':'Connexion','Receiving telemetry':'Réception des données','Unknown':'Inconnu','Details':'Détails','More information about {name}':'Informations sur {name}','{count} devices · last reported radio and battery status':'{count} appareils · derniers états radio et batterie'})});
  await localizer.setLanguage('fr');
  const html=renderDiagnostics({connected:true,devices:[{name:'<img onerror=bad>',address:'ABCDEF',entities:{},attributes:{}}]}, {}, {localizer});
  assert.match(html,/Santé du Cube/);assert.match(html,/Connexion/);assert.match(html,/Réception des données/);assert.match(html,/Inconnu/);assert.match(html,/Détails/);
  assert.match(html,/Informations sur &lt;img onerror=bad&gt;/);assert.match(html,/1 appareils/);assert.match(html,/ABCDEF/);assert.doesNotMatch(html,/<img onerror/);
  assert.ok(!html.includes('<dt>Queued commands</dt><dd>Unknown</dd>'));
});

test('diagnostic numeric telemetry follows the selected locale',async()=>{
  const localizer=new Localizer({loadCatalog:async()=>({})});await localizer.setLanguage('fa');
  const html=renderDiagnostics({info:{radio_queue:2,radio_queue_capacity:8,utc_offset_minutes:60},devices:[{entities:{rssi:{entity_id:'sensor.signal'}},attributes:{}}]}, {states:{'sensor.signal':{state:'-70'}}}, {localizer});
  assert.ok(html.includes('۲ / ۸'));assert.ok(html.includes('۶۰'));assert.ok(html.includes('۷۰'));
});

test('translated missing-uptime messages cannot inject markup',async()=>{
  const localizer=new Localizer({loadCatalog:async()=>({'Uptime not reported':'<img src=x onerror=alert(1)>'})});
  await localizer.setLanguage('fr');
  const html=renderDiagnostics({}, {}, {localizer});
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img src=x'));
});

test('missing telemetry stays unknown and historical errors do not change current status', () => {
  const html = renderDiagnostics({connected: true, info: {radio_queue: null, radio_queue_capacity: '', clock_synchronized: null, mqtt_authentication_failures: 9}}, {});
  assert.match(html, /data-diagnostic-status="queue"[^]*?class="diag-value">Unknown/);
  assert.match(html, /data-diagnostic-status="clock"[^]*?class="diag-value">Unknown/);
  assert.match(html, /Receiving telemetry/);
  assert.match(html, /Uptime not reported/);
  assert.match(html, /Connection history since boot/);
  assert.doesNotMatch(html, /<details[^>]+ open/);
});

test('real zero, strict booleans, expansion and escaping survive rendering', () => {
  const html = renderDiagnostics({connected: true, info: {radio_queue: 0, radio_queue_capacity: 8, mqtt_tls: false, identity_valid: true, identity_conflict: true, clock_synchronized: false, firmware: '<script>bad</script>', secret: 'DO_NOT_SHOW'}, devices: [{name: '<img onerror=bad>', address: 'ABCDEF', attributes: {age_seconds: 0}, battery: {state: 'off'}, entities: {}}]}, {}, {expanded: new Set(['diagnostics-devices'])});
  assert.match(html, /0 \/ 8/);
  assert.match(html, /Conflict/);
  assert.match(html, /Not synchronized/);
  assert.match(html, /Plaintext/);
  assert.match(html, /data-section="diagnostics-devices" open/);
  assert.match(html, /&lt;img onerror=bad&gt;/);
  assert.doesNotMatch(html, /<script>|DO_NOT_SHOW/);
  assert.match(html, /tabindex="0"/);
});
