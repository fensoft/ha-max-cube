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
- `README.md`: main user guide, HACS page and generated website homepage.
  `HACS.md` documents packaging and verification; `docs/TESTING.md` explains
  validation limits. Keep these accurate when changing user flows.

## UI and behavior contracts

- Exactly three main tabs: **Devices**, **Cube**, **Diagnostics**. Devices is the
  default. Preserve `/overview` -> `/diagnostics` and `/maintenance` -> `/cube`
  compatibility, including browser history behavior.
- Device cards are compact, with shaded headers and status footers. Clicking a
  card opens its drawer. Do not restore redundant Adjust temperature/View device
  buttons. Device controls, schedules, settings and partners belong in the drawer.
- Cube holds setup, firmware/MQTT, pairing, preferences and backup import.
  Advanced Cube radio settings start collapsed. Diagnostics holds system health.
- Preserve unsent edits, focused controls, filter menus, disclosure state and
  selected tabs across frequent telemetry updates.
- Unknown data stays unknown. Retained/imported settings are not automatically
  radio-confirmed. Observed peers, configured links and same-group peers differ.
- Field edits send nothing until the appropriate apply/confirmation action.
  Preserve permission checks, identity checks and destructive-action confirmation.
- Never expose broker credentials in frontend state, diagnostics, logs or docs.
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
