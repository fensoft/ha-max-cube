# Contributor and agent guide

## Scope and architecture

This repository is the **MAX! Cube - Direct MQTT** Home Assistant integration
(`local_max_cube`) and its native sidebar panel. Firmware lives separately at
<https://github.com/fensoft/a-culfw>. Keep public docs independent of local folder
names and private installations.

- `custom_components/local_max_cube/`: Python integration, MQTT provisioning,
  recovery/update backend, config flow, translations and generated frontend.
- `frontend/`: editable panel source and its 65 language catalogs.
- `web-flasher/`: shared installer/protocol modules used by the embedded wizard.
  The directory name does not mean a separate standalone flasher is supported.
- `scripts/`: build, packaging, documentation and synthetic screenshot tools.
- `tests/`: Node contracts, Python HA boundary doubles and browser fixtures.
- `runtime.py` / `runtime_models.py`: MQTT cache, clock sync, command tracking,
  identity/freshness guards and room demand. Native room entities live in
  `sensor.py`, `binary_sensor.py` and `room_entities.py`.
- `backup_store.py` / `backup.py`: versioned snapshot storage and official HA
  pre-backup hook. Startup and HA backup restoration must never replay snapshots;
  configuration writes require an explicit one-use preview confirmation.
- `README.md`: main user guide, HACS page and generated website homepage.
  `HACS.md` documents packaging and verification; `docs/TESTING.md` explains
  validation limits. Keep these accurate when changing user flows.

## UI and behavior contracts

- Seven main tabs: **Rooms**, **Devices**, **Heating**, **Thermal**, **Backups**, **Cube**,
  **Diagnostics**. Rooms is the
  default. Preserve `/overview` -> `/diagnostics` and `/maintenance` -> `/cube`
  compatibility, including browser history behavior.
- Rooms uses one compact widget per room and one line per device; reuse the device
  drawer, keep rows connected during telemetry, and never infer room demand in UI.
- Device cards are compact, with shaded headers and status footers. Clicking a
  card opens its drawer. Do not restore redundant Adjust temperature/View device
  buttons. Device controls, schedules, settings and partners belong in the drawer.
- Devices holds equipment controls. Heating holds room demand and
  Decision. Thermal holds passive profiles/settings. Backups holds JSON snapshots,
  explicit restoration and legacy .max import. Cube holds pairing, setup, firmware/MQTT and
  preferences. Advanced Cube radio settings start collapsed. Diagnostics holds
  system health and command queue/journal.
- Keep visited view shells connected and hidden rather than recreating forms on
  tab switches. Stop inactive tools polling, restore per-tab scroll, and invalidate
  cached shells on user/permission/Cube identity changes.
- Preserve unsent edits, focused controls, filter menus, disclosure state and
  selected tabs across frequent telemetry updates.
- Unknown data stays unknown. Retained/imported settings are not automatically
  radio-confirmed. Observed peers, configured links and same-group peers differ.
- Field edits send nothing until the appropriate apply/confirmation action.
  Preserve permission checks, identity checks and destructive-action confirmation.
- Never expose broker credentials in frontend state, diagnostics, logs or docs.
- HA event/timer listeners that update registries or entity state must be async
  functions or explicitly marked HA callbacks. Plain sync lambdas may run in an
  executor and cause thread-safety failures; keep a boundary regression for this.
- Restore operations require a fresh exact next command sequence and their own
  MQTT command echo; stop on concurrent commands or ambiguous outcomes. Cancellation
  prevents unpublished queued work and never retries or undoes a sent command.
- RoomDemand is the single authoritative room calculation for runtime.rooms,
  panel results and native HA demand entities. Shared settings/overrides belong
  to demand/configure only: automatic live-wall priority/valves/temperature/both,
  thresholds, room stability and freshness. Decision consumes those exact room
  values without recalculation and has global selection/aggregation/sum/relay
  timing only; reject duplicate room-rule fields in decision/configure. There is
  one room results table, never another hidden or parallel demand calculation.
  Partial fresh radiator coverage may prove ON at the ON threshold, never OFF.
  Missing valves remain separate warnings/coverage; full fresh coverage is still
  required by thermal learning and the maximum-valve sensor. Native entities are
  read-only. Decision is an optional controller for an explicitly selected switch or
  input_boolean, disabled by default. Apply saves simulation; separate activation
  pins the saved target and generation. Material edits require reactivation.
  Shared per-room valve/degree rules and global positive-deficit sums preserve
  three-valued evidence. Indeterminate final decision or unavailable Cube requests
  OFF immediately, bypassing OFF debounce and minimum ON. Never claim an unavailable
  relay is confirmed OFF. Disabled/simulation never call services or turn an old
  target off. Fresh evidence is required after restart; do not persist live latches.
  heating_schema2 migration picks prior custom Decision room rules if present,
  otherwise prior native automatic thresholds/debounce. Never keep two rule sets.
  Preserve old total timing and pause old active outputs to simulation; no service
  call during migration. Material shared-room edits also invalidate queued output
  and require reactivation. Subsequent schema2 restarts keep explicit saved mode.
- Thermal profiles are strictly passive. thermal.py is a bounded empirical model;
  thermal_runtime.py collects read-only HA/MQTT observations. Never add control
  calls or silently switch activity sources. Relay state and return-temperature
  estimates are not proof of burner operation or heating power. Cached repeated
  temperatures are not independent measurement evidence. Unknown/window-open/
  stale/gap conditions invalidate segments immediately, even inside sampling gates.
  Persist settings/summaries only; never resume a segment after restart. Pausing
  retains evidence, material settings changes clear it. Keep thermal listeners async.
  Historical reporting is separate from fresh/current evidence: show per-metric
  comparable summaries or explicitly global history, never a current prediction.
  Derive medians/counts/quartiles from completed raw observations, not case medians.
  Matched influence summaries are observational associations, never causal claims;
  missing context, inadequate support or contradictory comparisons stay undetermined.
  Preserve old profile API/storage while keeping advanced UI free of exhaustive case tabs.
- Entity choices in Cube tools use native ha-entity-picker components, with
  switch/input_boolean/temperature-sensor filtering as appropriate. Handle native
  value-changed events as drafts only. Never recreate picker instances or reset
  domain arrays during telemetry; preserve open native dialogs/search/focus.
- The parent card caches its rendered shell markup and action target IDs. Avoid
  resetting shadowRoot.innerHTML when only telemetry changes. Reappend persistent
  child elements only if their actual parent changes; even same-parent appends
  can detach/reconnect custom elements, close popovers and reset page scroll.
  Reuse shell listeners only while action entity IDs remain unchanged.
- Keep translatable text in the message inventory and synchronize all catalogs.
  Use the actual tab names in translated help as well as navigation.

## Build and verification

Use the development dependencies in `requirements-test.txt`; do not add runtime
dependencies just to run tests. There is no root npm dependency installation.
From the repository root, with Python and Node available:

```sh
node --test tests/*.test.mjs web-flasher/*.test.mjs
python -m unittest discover -s tests -p 'test_*.py'
node scripts/check-translations.mjs
node scripts/build-integration.mjs
python scripts/package-integration.py
git diff --check
```

PowerShell may require enumerating Node test paths with `Get-ChildItem` instead
of passing shell wildcard literals. Use the virtual environment's Python.

Start `python scripts/serve-tests.py` in one terminal (localhost port 8127), then:

```sh
node tests/run-browser-tests.mjs
node tests/run-browser-tests.mjs 'native-panel-tests.html?built=1'
node scripts/capture-screenshots.mjs
```

The browser runner discovers Chromium/Edge or accepts `BROWSER_PATH`. Screenshots
must use synthetic fixtures, never private live HA data. Simulated tests do not
prove physical radio reliability or multi-day hardware endurance.

## Generated files and deployment

Edit `frontend/` and shared modules, then rebuild. Do not hand-edit
`custom_components/local_max_cube/frontend/`. That generated directory is tracked
because HACS installs it directly; include its complete manifests and SHA256SUMS.
Build revisions and custom element names are content-derived to avoid stale module
graphs and immutable custom-element conflicts after integration reload.

Keep packages, local helpers, virtual environments, credentials, personal `.max`
exports and binary firmware outside Git using the existing ignore rules.
Do not reintroduce the removed legacy dashboard or standalone flasher application.

Frontend-only deployment: install the complete bundle, keep a rollback copy,
reload the integration and refresh the browser. Python changes require an HA
restart. Do not assume reload imports modified Python modules.

## Releases

The authoritative integration version is in
`custom_components/local_max_cube/manifest.json`; the builder embeds it in the UI.
For an authorized release: bump it, rebuild/package, run relevant checks, review
the diff for secrets and unintended files, commit, push via SSH and tag `vX.Y.Z`.
Publish a stable GitHub release for that exact tag with useful English notes.
HACS installs this integration; it does not automatically flash Cube firmware.

Check both **Validate** (HACS/Hassfest) and **Documentation** GitHub Actions.
Pushing a tag is not the same as publishing a release. GitHub login may require
the user; do not claim publication until the public release is verified.
