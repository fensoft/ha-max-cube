# MAX! Cube frontend

A native Home Assistant sidebar panel, packaged with the `local_max_cube`
integration. It uses existing MQTT entities and the signed-in HA session, without
another broker connection, credentials, external dependencies or Cube RAM.
The contracts below distinguish reported values, imported values and confirmed commands.

## User guide and integration boundary

Use the [user guide](../README.md) for [installation](../README.md#install-in-home-assistant), [device controls](../README.md#devices), [maintenance](../README.md#maintenance) and [Recovery firmware updates](../README.md#firmware-updates). See [Build, package and publish](../HACS.md) for packaging and verification commands. This document describes the frontend's state, identity and command contracts.

The panel resolves MQTT unique IDs through Home Assistant's entity registry; entity names are not hardcoded. Renaming entities does not break the panel. The historical `hide_advanced_settings` unique ID controls **Hide Network Settings**. Disabled or removed entities are not recreated by the panel.

Configuration, linking, importing and schedule writes require the administrator UI. These UI restrictions do not replace HA/MQTT permissions: native entity pages, automations and direct MQTT retain their own access rules. Confirmations recheck identity and availability before sending; cancel and Escape submit no command. Unknown values stay unknown, and stale telemetry is labelled as last reported.

## Import a .max backup

**Store backup values** preserves every supported field present in the file, even
when a wall thermostat record omits fields required for a complete radio command.
Select the devices and review storage separately from **Send to device**. This
archive-only operation sends no thermostat commands and accepts an unknown live
serial/type when the exact existing native MQTT device matches; known conflicts
are blocked. The archive is stored as retained QoS 1 JSON at
`max/backup/<Cube RF address>/<device RF address>`, with an MQTT diagnostic sensor
attached to the existing HA device. Keep broker disk persistence enabled.

The device Settings form marks archived fields with an information icon whose tooltip says
**Imported backup - not radio-confirmed** when no device value is known. Missing fields remain unknown; reported values
always take precedence. Imported values never become confirmed radio telemetry or
a complete configuration implicitly. The Settings form prefills supported backup
fields for an explicitly reviewed complete command after missing fields have been
entered. Reset and Forget are also in Settings, behind Hide Network Settings. The original
backup file is not uploaded; only validated supported fields are stored in MQTT.


The importer supports names/areas and an optional, separately reviewed restore of
advanced settings and weekly schedules. Configuration is never selected automatically.

Select **Advanced settings** and/or **Weekly schedules** for the devices you want,
then choose **Review configuration restore** to inspect current and restored values.
**Send reviewed changes** writes one complete block or day at a time, waiting for
both its radio acknowledgement and matching reported values. Turn off **Hide Advanced
Settings** / **Hide Schedule** to expose the corresponding controls first. This
requires a connected Cube, enabled MQTT text entities and a matching known device
serial/type. Recover missing identities first, then reload the backup.

Supported radiator records contain Comfort/Eco temperatures, minimum/maximum limits,
measurement offset, window temperature/duration, boost duration/opening,
decalcification day/hour, maximum valve opening, valve offset and weekly schedules.
Wall thermostat records contain fewer fields depending on the backup version;
missing fields are kept from an already confirmed complete configuration, otherwise
the incomplete block is skipped. Invalid or unsupported blocks/days are flagged.
Display mode, vacation dates and clock settings are absent from this format.
The original backup writer loses negative measurement offsets: a stored zero cannot
recover the original negative value. Check the preview before sending.

Confirmed configuration (including display mode when set separately), schedules,
identity and names are saved by the firmware as retained MQTT registry snapshots.
A Cube reboot reloads these snapshots without retransmitting them to the thermostats.
Enable broker disk persistence to retain them through a broker restart too. Pending
or failed radio commands are not saved as confirmed configuration. HA custom names
and areas are stored in Home Assistant's registries. Keep a backup of broker data
and Home Assistant configuration; neither the browser nor a `.max` file contains
all live state and every device option.

In **Maintenance → Import backup (.max)**, choose a binary backup
exported by [Dmitry Kazakov's MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).
The reader supports the thermostat backup layouts and V2 topology used by
version 5.0, including older thermostat backups without topology. Files are
limited to 1 MiB and read locally in the browser.

The preview matches existing HA MQTT devices by exact radio address and shows
before/after device names and areas. **Name** and **Area** have independent
checkboxes: restore either field or both. Missing devices require the separate opt-in recovery described below. Ambiguous addresses,
conflicting known serials and disabled HA devices are excluded. An unavailable
thermostat or Device Name entity is accepted; the Cube itself may be offline.
Home Assistant must be connected and the signed-in user must be an administrator.

**Backup rooms → Home Assistant areas** maps every nonempty backup room to an
existing area or a new area with the backup's exact room name. Case/accent-only
differences reuse a unique existing area. Ambiguous matches require a choice.
Other names are not silently equated: for example `Invites` does not automatically
select `Chambre Invités`; choose the latter in the mapping if wanted. **Keep
current area** skips that room. Empty backup rooms never clear an existing area.
Creating an area is proposed in the preview and happens only after Apply, only
for selected devices that actually exist; one area is reused across devices.

**Apply selected devices** writes names and area assignments through HA's native
authenticated device/area registries. Names become HA custom device names
(`name_by_user`) and therefore replace any selected existing HA custom name;
the previous name is shown before applying. Areas are device-level `area_id`
assignments. Entity-specific area overrides are preserved and flagged because
they can take precedence in HA and in the dashboard. This import does not
change firmware MQTT aliases, MQTT Room labels, entity IDs or radio settings.
For existing devices, metadata restoration needs no MQTT service or firmware upgrade.
Missing-device recovery automatically uses HA’s MQTT publish service as described below.

The batch reads fresh registries before every update, checks the reviewed
identity and original values, then reads back the device registry to confirm
both selected fields. An error, conflicting edit, lost admin access or a HA
disconnection stops subsequent changes and preserves partial results. Requests
have a 15-second timeout; a timed-out write can still complete, so check the
result and reload the file before retrying. Stop, navigation and closing the
dashboard stop further submissions but cannot retract an already submitted
change or remove an area already created. Discarding a preview sends nothing.
Metadata-only restoration does not create a device or change a schedule, link, group or thermostat setting.
Names may contain up to the backup format's 255 UTF-8 bytes, without control
characters. After applying only one field, reload the file for a fresh preview
before importing that device's other field.

### Missing-device identity recovery

Missing native devices can be explicitly selected for recovery from the same `.max` file. This requires one connected, identity-verified Cube advertising native protocol maxcube2ha-mqtt-12 or -13 with spare capacity. Recovery publishes a non-retained identity-only native registry request through HA’s MQTT service after verifying the selected Cube’s discovery namespace, then waits for discovery with the exact serial before applying names and areas. Programs, groups, links and measurements are not invented or transmitted to the thermostat. A recovered device remains offline until RF reception confirms it. Legacy maxcube2mqtt devices are preserved. If interrupted or unconfirmed, inspect and reload the file before retrying.

Firmware display versions now follow the Git release/development build (for example `11` or `v11-dev-42`). New firmware publishes native compatibility separately as `firmware_protocol`; older builds using `firmware: maxcube2ha-mqtt-12` or `-13` remain supported. A display version alone does not establish recovery compatibility.

## Device drawer

Room grouping follows the device/entity area in HA. If no HA area is assigned,
the retained MQTT **Room** text entity supplies the room name instead (firmware
v12+). Set it under the device drawer's **Settings** tab, alongside Device Name.
It stays on the broker across Cube and HA restarts and remains editable for
sleeping devices. A room label never changes radio groups or creates bindings.
Entity icons follow HA customizations.

**Partners** distinguishes configured links, observed communication, unconfirmed
requests and peers inferred only from a shared nonzero group. Group-only peers
cannot be unlinked. Add/remove operations review the exact directional source
and partner; the reverse direction remains separate. The drawer follows
**Hide Network Settings**.

**Settings** replaces raw configuration CSV with labelled temperature and valve
forms, units and per-field help. Unknown fields are empty and must be entered
explicitly. Before sending, a confirmation lists every value in the full block.
The firmware remains responsible for radio acknowledgement and persistence.
The drawer follows **Hide Advanced Settings**. Schedule and vacation controls
follow **Hide Schedule**, using the same visual editor described below.

Configuration, linking and schedule editing in this drawer are shown only to
HA administrators. This is a UI restriction, not a replacement for HA/MQTT
permissions; native entity pages, automations and direct MQTT keep their own
access rules. Everyday thermostat controls remain available to HA users with
access to the panel.

## Weekly schedule editor

Turn **Hide Schedule OFF**, open a thermostat in **Devices**, then choose
**Schedule**. The editor shows seven coloured daily timelines.
Select a period to inspect it; enable **Edit schedule** to change it. Drag a
boundary, use its left/right arrow keys, or enter an end time in five-minute
steps. Temperatures use 0.5 °C steps from 4.5 to 30.5 °C. Split or delete periods,
up to the protocol limit of thirteen per day. The final period ends at 24:00.
The current-time marker uses your browser's local clock; schedule times must
match the thermostat's local clock.

Copy a day to selected days, weekdays, weekends or the whole week. To copy to
other thermostats, select known source days and destination devices, review
their names and radio addresses, then confirm the copy into local drafts.
Every edit and copy stays local until **Save changed days**. The target/day list
shows exactly what will be submitted. **Discard all drafts** sends nothing.
Drafts survive telemetry updates and device selection within this card, but
are not persisted across a browser reload or dashboard navigation.

Only changed days are sent, one at a time, using the existing HA `text.set_value`
service and registry-resolved entities. The next day waits for a fresh command
sequence, radio acknowledgement and the expected reported profile. Progress
shows **Queued**, **Sending**, **Confirmed** or **Failed / unconfirmed**. A
connection loss, entity change, conflicting profile update or failure stops
the batch and keeps unconfirmed drafts. Avoid concurrent schedule writes from
other clients: firmware command sequences identify commands, not their callers.
Admission feedback has a 30-second timeout; accepted transfers may wait up to
two hours for radio credit/queue processing before the editor stops waiting.

**Stop remaining days** and navigating away stop further submissions; they
cannot retract a day already submitted. A failed two-frame day can leave a
partial profile on the thermostat: check its reported status and resend the
complete day to recover. HA accepting the service call alone is never labelled
as a confirmed save.

Unknown days are shown explicitly. The Cube cannot automatically read existing
profiles back from thermostats. You can create an explicit new constant day,
then edit or copy it; it becomes confirmed only after a successful save. Displayed
known profiles are the Cube's last learned/acknowledged cache, not a live readback.

## Development check

Serve the plugin root with `python scripts/serve-tests.py` and open
`tests/dashboard-preview.html`. It uses sample data and mock services only:
maintenance actions cannot reach a real Cube. `tests/dashboard-tests.html`
contains browser-run regression tests for identity mapping, unknown states,
confirmation/cancellation and changing targets during a pending confirmation.
`tests/schedule-tests.html` checks profile validation, local drafts, copying,
sequential acknowledgement handling, conflicts, interruption and editor retention.
The preview simulates acknowledgement states using timers and never contacts MQTT.
`tests/device-panel-tests.html` covers rooms, unknown values, explicit target
application, configuration review, hidden/admin controls, directional partners,
draft preservation and drawer cleanup.
`tests/name-import-tests.html` covers backup selection, name preview, explicit
application, reported-state confirmation, admin access and interruption.
Run parser/preview/batch tests with
`node --test tests/*.test.mjs` from the repository
root. With the plugin root served at `http://127.0.0.1:8127`, run all browser regression pages using `node tests/run-browser-tests.mjs`.
The runner uses an installed Chromium browser (Edge on Windows); set
`BROWSER_PATH` or `TEST_BASE_URL` to override its defaults. Tests use synthetic
backups and mock services, and never connect to a broker or physical Cube.

UI inspiration: [MassiPi's MAX! schedule card](https://github.com/MassiPi/MAX/blob/main/custom_components/max/frontend/max-schedule-card.js).
This editor uses the standalone firmware's MQTT entities rather than that
integration's `get_program` / `set_program` services.

The room-card/detail-drawer layout and DOM/order helpers are adapted from
[ma-schmitz/eq3_max](https://github.com/ma-schmitz/eq3_max), copyright 2026
ma-schmitz, under the [MIT license](LICENSE.eq3_max). The MQTT adapter uses this
firmware's discovered entities; the eq3_max integration is not required or installed.

## Offline translations

The checked-in language list in `max-languages.js` snapshots Home Assistant's
65 supported language codes on 2026-12-02, including regional and script variants
and RTL metadata. English message text is the stable message ID. Each locale has
a flat `max-locale-<code>.json` catalog and matching setup translations under
`custom_components/local_max_cube/translations/`. Initial non-English catalogs
were machine translated and still require native-speaker review, especially
technical guidance, recovery warnings and regional terminology.

The runtime loads only bundled catalogs from the integration's own assets. It
uses no external translation service or runtime dependency. A failed catalog
request falls back to English; retries are bounded, and late responses cannot
overwrite a newer language selection. Language changes preserve UI drafts.

To maintain translations entirely offline:

1. Wrap complete visible messages with `t(...)`/`html(...)`, or use explicit
   `data-i18n` and `data-i18n-aria-label` attributes. Keep protocol values, entity
   IDs and user names separate. For dynamically selected messages, export a
   `MESSAGES` inventory from the source module.
2. Run `node scripts/check-translations.mjs --extract` from the plugin root after
   all source edits settle. Review the English inventory diff, then update every
   frontend catalog and the setup catalogs when setup strings change. Keep
   `{named}` placeholders exact; plural objects must contain `other` and use
   standard plural category names.
3. Run `node scripts/check-translations.mjs` and
   `node --test tests/translation-validator.test.mjs tests/localize.test.mjs`.
   Validation requires identical keys, nonempty strings, valid placeholders and
   plurals. Non-English catalogs cannot retain complete English guidance or leave
   more than half of a substantial catalog unchanged. Short shared labels and
   technical identifiers may remain identical; English variants are exempt.
4. Run `node scripts/build-integration.mjs` (or `build-hacs.mjs`) and the package
   tests. Both builds validate translations before publication, stage complete
   output before replacing their owned destination, copy all 65 catalogs plus
   the localizer and flasher adapter, and include them in content revisions and
   SHA256SUMS. A translation-only change invalidates the same module graph cache
   as a code change. Existing nonempty custom output destinations are rejected.

Review translations as text rather than markup. For linguistic review, check
setup, device settings, imports, schedules and the firmware wizard in the target
language, including confirmations, long warnings and RTL layout. Source English
and fallbacks remain useful for diagnosis but are not a substitute for completed
catalogs; the validator must pass before packaging.
