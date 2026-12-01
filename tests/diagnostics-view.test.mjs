import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDiagnostics} from '../frontend/max-diagnostics-view.js';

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
