# MAX! Cube - Direct MQTT

[English](README.md) | [Français](docs/manual/fr.md) | [Español](docs/manual/es.md) | [Italiano](docs/manual/it.md) | [Deutsch](docs/manual/de.md)

## Who am I?

I've been using MAX! heating for 14 years. It started with a Node.js application I wrote to connect the Cube to [Jeedom](https://web.archive.org/web/20210304160344/https://forum.jeedom.com/viewtopic.php?f=133&t=11227), followed by a [Node-RED setup with MQTT and Home Assistant discovery](https://community.home-assistant.io/t/eq-3-max-integration/628530/52?u=fensoft), and several years running **a-culfw**.

## The project

**MAX! Cube - Direct MQTT** is the next step in that journey: bringing everyday controls, room heating demand and thermal observations together in Home Assistant, with the Cube communicating directly over local MQTT.

**Your MAX! heating, connected and centralised in Home Assistant.**

See your rooms, adjust temperatures, edit weekly schedules and check device health from one interface, on desktop or mobile. The panel follows your Home Assistant language, with 65 supported locales.

### What you can do

Beyond everyday controls, you can:

- **Track heating demand in each room**, using available temperatures and valve positions.
- **Optionally control a heating output**, with simulation to check your rules before explicitly activating the saved output.
- **Observe room thermal behaviour**: warming, cooling and residual temperature rise, based on historical measurements. This learning is passive and never controls heating.
- **Back up and restore your configuration**, import a compatible MAX! backup and inspect Cube diagnostics.

### How it works

The firmware flashed onto the Cube is based on **a-culfw**, with this project's adaptations for direct MQTT communication maintained in [fensoft/a-culfw](https://github.com/fensoft/a-culfw). It replaces the Cube's original eQ-3 firmware; it is not the manufacturer's firmware. Installing the Home Assistant integration through HACS does not itself flash the Cube.

The Cube communicates directly with your **local MQTT broker**. There is no intermediate MAX! gateway service or cloud connection in the control path. Removing that extra service keeps commands local and reduces software overhead and connections to maintain. Radio conditions, sleeping devices and transmission limits still determine how quickly a thermostat responds.

```text
MAX! thermostats, contacts and Eco buttons
                  ↕ radio
           Cube with MQTT firmware
                  ↕ Ethernet
             Local MQTT broker
                  ↕
             Home Assistant
```

![Devices grouped by room, with temperatures, valve opening and battery status](docs/images/native-devices.png)

*Screenshots throughout this guide show the current panel with fictional devices and example addresses.*

[Install](#install-in-home-assistant) · [Connect](#connect-your-cube) · [Daily controls](#devices) · [Schedules](#weekly-schedules) · [Settings](#device-settings) · [Cube](#cube) · [Help](#troubleshooting)

[Rooms](#rooms) · [Devices](#devices) · [Heating](#room-heating-demand) · [Thermal](#passive-thermal-profiles) · [Backups](#configuration-backups-and-manual-restoration)

## Before you start

You need:

- **Home Assistant 2026.11 or newer** and HACS / Marketplace.
- Home Assistant's **MQTT integration**, connected to a local MQTT broker such as Mosquitto.
- A MAX! Cube running the companion MQTT firmware. The update instructions below target **Recovery**.
- Your broker's **LAN IPv4 address**, port and credentials.

The Cube uses plain MQTT over Ethernet, normally on **port 1883**. TLS and broker hostnames are not supported. Home Assistant and the Cube must use the same broker, with MQTT discovery enabled.

If your Cube still runs the original firmware, complete the [Recovery installation / migration instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) first. Installing this integration does not itself replace the Cube firmware. You can install the panel before the Cube is ready.

### Before the first flash: save your MAX configuration

**Before J1 or any erase, use [MAX! home automation by Dmitry Kazakov](https://www.dmitry-kazakov.de/ada/max_home_automation.htm) while the original firmware still runs.**

1. Open the tool on the Cube's LAN; select your Cube or add its IP manually.
2. Wait for rooms, devices, weekly schedules and settings to load.
3. Choose **Save configuration** and keep the exported **`.max`** file on your computer.
4. Close the tool before flashing. After migration, preview the file in **Backups → Import backup (.max)**; restoration remains a separate reviewed action.

This configuration export is not the original firmware or a full flash-memory dump.

## Install in Home Assistant

[![Add MAX! Cube to Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

**MAX! Cube - Direct MQTT is listed in the HACS / Marketplace default catalog. No custom repository is needed.** HACS / Marketplace must already be installed in Home Assistant.

1. Open **HACS / Marketplace** in Home Assistant and search for **MAX! Cube**, or click the button above and choose your Home Assistant instance.
2. Open **MAX! Cube - Direct MQTT** by **fensoft** (category **Integration**), then download the latest stable version.
3. **Restart Home Assistant.**
4. Open **MAX! Cube** in the sidebar after startup and MQTT discovery finish.

If the button does not work, use the Marketplace search directly. Install the **Integration**, not a dashboard resource or a Home Assistant app/add-on.

If the sidebar entry is missing, go to **Settings → Devices & services → Add integration → MAX! Cube**. There are no configuration fields: the panel uses Home Assistant's existing MQTT connection and signed-in session.

No dashboard YAML, JavaScript resources or entity IDs need configuring.

## Connect your Cube

Already connected through MQTT? Your discovered devices should appear automatically. Continue to [Devices](#devices).

To enter or change the Cube's broker settings:

1. Open **Cube → Install firmware**.
2. Select **MQTT setup only**, then **Continue**.
3. The panel searches Home Assistant's local subnet for compatible Cubes. Choose the Cube from the list; its MAC address is checked before settings are sent. Several results require an explicit choice.
4. Create a **dedicated MQTT account for this Cube** on the same broker used by Home Assistant. For the official Mosquitto broker app, create a non-administrator user under **Settings → People → Users** (enable Advanced mode in your profile if Users is hidden). For an external broker, create the account in that broker's administration tools and allow the topics used by the Cube, including `max/#` and `homeassistant/#`. See the [Mosquitto app documentation](https://github.com/home-assistant/addons/blob/master/mosquitto/DOCS.md) for its authentication options.
5. Enter the broker's reachable **LAN IPv4 address**, port (normally **1883**), and the dedicated account's username and password. When Mosquitto runs on the HA machine, use that machine's LAN address, not `localhost` or `core-mosquitto`. The Cube supports plain TCP MQTT, not TLS, WebSockets or broker hostnames. The integration does not read or copy Home Assistant's stored MQTT credentials.
6. Choose **Save MQTT settings to Cube**, then continue to **Verify**. Wait for a fresh MQTT report from the same Cube before finishing.

MQTT setup uses **Ethernet only** and works through Home Assistant from any browser. There is no serial-port chooser. USB firmware installation and signed UF2 downloads remain available separately.

**If discovery finds nothing:** open **Enter address manually**, enter the Cube's LAN IPv4 address and console port (normally **2323**), then choose **Load settings**. Search checks known Cube reports and up to 256 addresses on HA's enabled local IPv4 networks. It does not discover across every VLAN or scan an entire large network.

**Before saving:** enter the Cube account's credentials, even when replacing only the broker address or port. Empty username/password fields clear previously saved credentials; they do not preserve them. Loading the Cube's settings cannot recover their values and leaves entered credentials unchanged. If the Cube account's password changes, run setup again with its new credentials.

Existing connected Cubes continue working without reconfiguration. If you previously copied Home Assistant's MQTT credentials to a Cube, we recommend creating a dedicated Cube account and applying it through this setup flow. No migration or credential change runs automatically.

Saving confirms the Cube stored the settings. The final verification confirms its live MQTT connection. No settings are sent during discovery or identification.

![Discovered Cube and manual MQTT setup for a dedicated Cube account](docs/images/mqtt-setup.png)

## Rooms

The panel opens on **Rooms**: one compact widget per room, with each device on a single clickable line. Room headers show known temperatures/setpoints and native room demand (unknown stays unavailable). Click a device to open its usual controls and settings. Unassigned devices remain grouped together; **Devices** retains the detailed equipment cards.

![Compact room widgets with one line per device](docs/images/native-rooms.png)

The panel has seven tabs: **Rooms**, **Devices**, **Heating**, **Thermal**, **Backups**, **Cube** and **Diagnostics**. Heating groups room demand and Decision; Thermal contains passive profiles; Backups contains JSON snapshots/restoration and legacy `.max` import. The sticky navigation scrolls horizontally on mobile. Tab switches retain unsaved form drafts and per-tab scroll positions. Old `/overview` links redirect to Diagnostics; old `/maintenance` links redirect to Cube.

## Devices

**Devices** shows the detailed equipment cards, with reported temperature and target, mode, battery state, signal strength, valve opening where available, and time since the last report.

- Search by name, room, serial number or radio address.
- Select **Needs attention** for low batteries, unavailable devices or reported errors.
- Use **Arrange rooms** to reorder rooms, or click a room heading to collapse it. Layout preferences are saved for this browser and Home Assistant user.
- Click a device to open its **Device**, **Schedule**, **Partners** and **Settings** tabs.

Room grouping follows Home Assistant areas. If no area is assigned, the device's retained MQTT **Room** value supplies its room. A room name does not create radio links or group membership.

### Change a temperature or mode

In the **Device** tab, adjust the target and choose **Apply target**. Editing the number alone sends nothing. Mode and preset buttons send their command when clicked. **Eco**, **Comfort** and **Boost** depend on the device and its known configuration.

The reported value changes after the device responds. Battery devices may take time to receive a command; avoid repeating an action just because the displayed value has not changed yet.

![Device tab with target temperature, modes, presets and last reported information](docs/images/device-control.png)

**Unknown** means a value has not been learned. **Offline** means the device is unavailable; its last measurement may remain visible. A closed window contact is a normal state, not an unavailable device.

## Weekly schedules

First turn **Hide Schedule OFF** in Cube, then open a thermostat's **Schedule** tab.

1. Select a day or coloured period, then choose **Edit schedule**.
2. Set its temperature and end time. Drag boundaries or use five-minute time steps; temperatures use 0.5 °C steps.
3. Use **Split period** or **Delete period**, up to thirteen periods per day. The last period ends at midnight.
4. Copy a day to selected days, weekdays, the weekend or the whole week. You can also review a copy to other thermostats.
5. Choose **Save changed days** to send the drafts. Wait for each day to be confirmed.

Edits and copies stay local until you save. **Discard all drafts** sends nothing. Drafts are not kept after a browser reload. Saving waits for radio acknowledgement and the matching reported profile; a Home Assistant service call alone is not confirmation.

![Weekly schedule editor with seven timelines, a local draft and day-copy controls](docs/images/device-schedule.png)

Unknown days are never filled with assumed schedules. The Cube cannot automatically read an existing weekly program back from a thermostat. Import a supported backup or explicitly create the program you want. Displayed known schedules are the Cube's last learned or acknowledged cache.

Vacation controls also follow **Hide Schedule** and appear here when the device exposes them. Schedule times should match the thermostat's local clock.

## Partners and radio groups

Turn **Hide Network Settings OFF** in Cube to use **Partners**.

**Radio group** shows the selected device's group and other known members. **Change group** lets you choose an existing group by its members, or enter a custom ID. **Leave group** removes only this device's membership.

Partner entries distinguish **configured links**, **observed communication** and peers known only from a shared group. Sharing a group does not prove a direct link exists. Links are directional: adding or removing one direction does not automatically change the other device.

Review the named device and partner before confirming a group or link change.

![Partners tab showing group membership and a configured directional partner](docs/images/device-partners.png)

## Device settings

In **Settings**, edit the device's name and room. Turn **Hide Advanced Settings OFF** in Cube to show supported temperature, valve, display and clock controls.

Temperature settings include Comfort/Eco temperatures, limits, measurement offset and window-open behaviour. Radiator devices can also expose boost, decalcification and valve settings. Available fields depend on the device and discovered entities.

**Review and send…** shows the complete configuration block before transmission. Empty fields remain unknown; fill every required value before sending. An information icon beside an imported value means **Imported backup — not radio-confirmed**; hover or focus it for the tooltip. Reported device values take precedence.

![Settings tab with device naming, temperature and valve configuration](docs/images/device-settings.png)

Reset and removal controls follow **Hide Network Settings**:

- **Forget device** removes the gateway / Home Assistant entry; it does not factory-reset the physical device.
- **Factory reset** erases the physical device configuration and may require pairing again.

Both require confirmation. Administration controls are available to Home Assistant administrators; normal entity permissions and MQTT access rules still apply.

## Cube

The **Cube** tab brings together firmware and MQTT setup, pairing, display preferences and advanced radio settings (collapsed by default). Per-device configuration stays in each device drawer.

![Cube firmware updates and display preferences](docs/images/native-cube.png)

### Add a device

Choose **Pair a device · 60 seconds**, then put the thermostat, window contact or Eco button into its pairing mode. Allow time for its radio reports and MQTT discovery to arrive.

### Show the controls you need

On a first firmware installation, all three hide switches default to **ON**:

| Preference | Hidden while ON |
| --- | --- |
| **Hide Schedule** | Weekly profiles and vacation controls. |
| **Hide Network Settings** | Groups, direct links, reset and removal controls. |
| **Hide Advanced Settings** | Temperature, valve and clock configuration. |

These preferences are saved by the Cube and apply throughout the panel. Turning a hide switch off reveals controls; it does not change thermostat settings.

## Restore a `.max` backup

Open **Backups → Import backup (.max)** and choose a supported binary export from [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

To create that file before replacing the original firmware, follow [the configuration-backup steps above](#before-the-first-flash-save-your-max-configuration). This is the tool's **Save configuration** export, not a Home Assistant JSON snapshot or a raw memory dump.

The preview matches devices by exact radio identity. Review the selected devices and operations:

| Operation | What it changes |
| --- | --- |
| **Names / areas** | Home Assistant names and room assignments selected in the preview. |
| **Store backup values** | Preserves supported settings and schedules in retained MQTT, without sending thermostat commands. Partial records are allowed. |
| **Send to device** | Sends explicitly reviewed, complete settings blocks or schedule days and waits for confirmation. |
| **Recover missing devices** | When offered for compatible firmware, restores selected identities into the Cube registry. It does not invent readings or physical links. |

Not every `.max` file contains every option. Wall thermostat records can omit fields; display mode, vacation dates and clock settings are not included. Missing values stay unknown. Keep the original file and check every restore preview.

Confirmed device settings, schedules and registry data are retained on the **MQTT broker**, then reloaded by the Cube after restart. Enable broker disk persistence and back up broker data as well as Home Assistant. A `.max` file is not a complete backup of the running system.

## Configuration backups and manual restoration

Open **Backups → Configuration backup** to create or download a JSON snapshot,
load one of the five saved snapshots, or import a previously exported JSON file.
The snapshot includes known device identities, firmware names, Home Assistant
name overrides, rooms, groups, configured partners, temperature/valve settings,
display settings and weekly schedules. The retained firmware registry is decoded
as well, so hiding advanced controls or schedules does not remove known values
from the backup. Unknown values and imported/retained provenance are preserved.

Before Home Assistant backs up its configuration, the integration's pre-backup
hook creates and saves a fresh snapshot in HA storage. Include **Home Assistant
configuration** in the backup; an add-on-only backup cannot contain integration
storage. This uses HA's existing backup system and MQTT client, with no separate
server or backup add-on.

To restore, load a snapshot, choose **Preview restore**, review all differences
and warnings, select **Confirm configuration restore**, then choose **Restore
configuration**. Previewing or loading a file sends no device commands. The
confirmation is short-lived and can be used only once. The Cube and device
identities are checked again as the job proceeds; unknown identities or
incomplete blocks are skipped without invented defaults. Restore adds only
supported known configuration; it does not pair, factory-reset or forget devices,
or remove other partners automatically.

The job waits for radio queue space and command outcomes. **Acknowledged** means
packet acceptance; **Device-confirmed** requires an explicit matching radio value.
Other concurrent commands can stop the job instead of being mistaken for its
result. **Cancel remaining operations** stops unpublished work; an operation
already sent can still complete. Failed or uncertain commands are never retried
automatically. Current operating modes/setpoints are captured for context rather
than replayed as heating commands.

![Saved configuration snapshots in the Backups tab](docs/images/native-backups.png)

![Configuration restore preview with differences and explicit confirmation](docs/images/configuration-restore-preview.png)

Restoring an HA backup, restarting the integration or reconnecting MQTT **never
automatically applies these JSON snapshots**. Use the backup/restore page for
explicit restoration. The Cube's existing normal retained-registry behavior
continues independently.

## Room heating demand

**Heating → Room heat demand** is the single place to configure room rules, shared by the panel, native HA demand entities and Decision. Home Assistant areas take precedence over retained room metadata. Each room also has a native maximum-valve-opening sensor for your own automations.

Choose automatic wall priority, valve opening, missing degrees, or a combination of valve and temperature criteria. Configure shared defaults and per-room overrides here; **Decision** consumes these results without calculating a second set of room rules.

By default, a fresh live **wall thermostat takes priority**: demand turns ON at **0.2 °C below its setpoint** and OFF at the setpoint; its OFF mode means no demand. Without a usable wall thermostat, radiator openings use **ON at 10% / OFF at 5%**. Room stability defaults to **120 seconds**, with **900 seconds** of RF freshness. Source changes reset pending demand.

With incomplete radiator coverage, a fresh opening at the ON threshold can establish demand; otherwise the result remains unknown, never OFF. Missing-radiator warnings remain separate from wall-based demand. The maximum-valve sensor and passive thermal learning still require complete fresh radiator coverage.

The compact table shows measured/target temperatures, missing degrees, valve opening and status. A flame marks active demand; unknown values remain dashes, not zero. Open a row's details to inspect the source, rule, thresholds, coverage and explanation without changing settings.

![Room demand and optional Decision output in simulation](docs/images/native-heating.png)

### Heating decision

**Heating → Decision** can optionally control an explicitly selected HA `switch`
relay, or an `input_boolean` helper for an external automation. It starts disabled
without a target. Simulation is always available, without an enable checkbox.
Choose the target and rules, then **Apply**. Saving does not actuate anything: check the calculated results before
pressing **Activate saved output** for that saved target. Editing the target or
rules returns the output to simulation. **Suspend output control** pauses real
control while keeping simulation available. Disabled and simulation modes send no
relay command, including no implicit OFF to the previously active target.

**Heating → Room heat demand** is the single source of room demand, shared by
the panel, native HA heating-demand entities and Decision. Configure common
thresholds and per-room overrides here; there is only one room results table.
Each room occupies one compact, fixed-height row, including on mobile: measured
and target temperature, missing degrees and valve opening stay visible. A flame
indicates active demand; otherwise that cell stays empty. Unknown readings stay
as dashes with a warning icon, never mistaken for OFF or zero missing degrees.
The row's details button opens a separate read-only panel with full room name,
source, criterion, coverage, thresholds and status explanation. Opening details
never inserts extra table rows. Values continue refreshing while details are open.
Choose automatic fresh-wall priority (radiator valves as fallback), valves,
missing degrees, or both with AND/OR. Room freshness and optional room stability
are also configured here, not duplicated in Decision.

**Shared room rules** provide common defaults and independent per-room overrides:

- Maximum fresh radiator valve opening, with separate ON/OFF thresholds.
- Missing degrees `max(0, target − measured)`, with separate ON/OFF thresholds.
  A fresh wall thermostat has priority. Otherwise all radiators must have fresh
  temperature/setpoint pairs; use the greatest individual deficit (not an average
  that could conceal a cold radiator). The source is independent of passive learning.
- Combine those criteria with AND or OR to obtain the authoritative room demand.

**Decision** only aggregates those shared results and manages the selected output:

- Require any room, at least N rooms, or all selected rooms. No room selection
  means all current rooms. Excluded rooms still keep their own HA demand entities.
- Alternatively, or additionally, use the sum of shared positive room deficits: default
  ON ≥1.2°C cumulative, OFF ≤0.3°C cumulative. Warm rooms never cancel cold rooms.
  This is an index, not an average temperature or heating power. Combine the room
  rule and sum rule with AND or OR.

Between ON/OFF thresholds, each criterion retains its previous known result.
Without valid history it remains unknown. Optional **Room demand stability** filters
each shared room result, so the panel and native entities still agree. Global
ON/OFF stability in Decision filters the final aggregate (also useful for the sum
rule), independently of minimum relay ON/OFF durations. Global defaults are 120
seconds each way and 180 seconds minimum ON/OFF. Global stability and the minimum
duration overlap; both must have elapsed. Adapt these values to
the equipment manufacturer's requirements.

**Uncertain means OFF.** Unknown or stale evidence, no selected room remaining, or
an unavailable Cube requests OFF immediately, bypassing OFF stability and minimum
ON duration. Known evidence may still prove the configured result: a partial valve
coverage can prove ON above its ON threshold, never OFF; an incomplete deficit sum
can prove ON when its known subtotal already reaches the ON threshold, never OFF.
An unavailable target is shown as **Stop requested, not confirmed**, never as OFF.
The integration cannot physically stop an unreachable relay. After data returns,
normal ON stability and minimum OFF duration apply again.

Settings survive restarts, but live evidence, hysteresis and timers do not. New
fresh evidence is required before ON; an active output requests OFF while waiting.
Migration removes the previous dual calculation. Saved custom Decision room rules
become the shared room rules, with zero room debounce and their existing global
timers. Otherwise the prior native wall-first thresholds and room debounce are
preserved, with zero additional global delays as before. On a new installation,
the shared automatic defaults are valve10/5%, temperature gap0.2/0°C and room
stability120s. A previously active output pauses to simulation during this rule
unification and requires explicit reactivation; no command is sent to its old
target. Subsequent restarts retain the saved mode, not live latches. Editing shared
room rules also pauses active output. Existing room entity identities remain stable;
their states now match the shared rules. Passive thermal learning is unchanged.

## Passive thermal profiles

**Thermal → Thermal profiles → Thermal settings** enables optional read-only
learning. Select one heating activity source:

- **Switch state:** an existing `switch` entity, read as on/off. This indicates
  relay state, not necessarily burner operation.
- **State or attribute:** an entity state or optional attribute, with explicit
  active and inactive values. Unmatched/unavailable values remain unknown.
- **Return temperature estimate:** a common return-water sensor with configurable
  ON/OFF thresholds and delay. This is always labelled estimated: hot return water
  is not proof of circulation or boiler operation. There is no automatic fallback
  from another source to this mode.

Return-water and outdoor temperature sensors are optional context in every mode.
For outdoor temperature, you can also select a Home Assistant `weather` entity:
its current `temperature` attribute and `temperature_unit` are used (not forecasts),
with the same freshness and availability checks as temperature sensors.
Choose a temperature sensor per room if needed. Otherwise, fresh MAX wall
thermostat measurements take priority over radiator-temperature medians. If a known wall thermostat is
unavailable, the room remains unknown instead of switching to radiator readings.
Only rooms without a known wall thermostat use the radiator median. Setpoints
are never used as room temperature. Sensor temperature units are converted to °C.

Profiles show observed heating/cooling rates (°C/h), reaction delay (minutes),
post-closure residual rise (°C), evidence counts and confidence. These are empirical
responses, not physical thermal capacity, heating power or insulation ratings.
Compact room cards show observed heating and cooling as signed temperature changes
in one hour, with each metric's observation count, support and historical scope.
Missing results remain dashes, not zero, with one learning notice for a room with
no completed observations. Reaction and residual rise stay under **View details**.
**Advanced details** contains only an observation balance, observed influences and
data limitations; it no longer enumerates every combination as a history tab.
A shared network-data blocker is displayed once above the cards, naming rooms with
incomplete radiator coverage and linking to Devices. Historical summaries remain
available when live collection is paused or blocked, without claiming fresh data.

Each metric uses at least three **similar historical observations** when available:
same radiator topology/totals and room open count; indoor–outdoor gap band within
5 °C, room opening within 25 percentage points, other open-radiator count within
one, summed other opening within 100 points and return band within 10 °C. These
are nearby historical conditions, not predictions for now. Without enough such
observations, the card explicitly shows **Global history — different conditions**.
Stale/missing live context cannot establish similarity. The calculation uses raw
completed observations, not an average of case averages. Each metric has its own
median, count and observed central range (interpolated quartiles, or extrema
for fewer than four observations). Support is low below three, medium below ten
and high from ten observations; this is not statistical proof or a prediction
interval. Old unconditioned observations remain eligible for global history,
never assigned an invented weather or network context. These profiles remain
strictly passive: they do not predict temperatures or control heating.
The system has one shared heating-activity source. Comparable room profiles also
require fresh live valve positions from every known radiator, including radiators
outside that room. They distinguish the room's number of open radiators and mean
valve-opening band (25 percentage points), the number of open radiators elsewhere
and their summed opening band (100 percentage points), and, when available, the
common return-water temperature band (10 °C). A topology fingerprint prevents
mixing different radiator/room assignments. Open means a reported position above
zero; these percentages are valve positions, **not flow rates or power shares**.
The Cube only sees its known MAX radiators: manual/unpaired circuits, pump changes
and hydraulic balancing are not measured. The model learns observed responses
under comparable conditions; it does not calculate the physical flow or watts.

The advanced influence summary compares heating against room opening, other open
radiators and return temperature, and cooling against the indoor–outdoor gap.
It matches the other recorded condition bins, topology and indoor temperature,
requires three observations per level in at least two disjoint matched groups,
and only reports changes of at least 0.05 °C/h with at least 75% directional
agreement. Missing return context, broad temperature ranges or conflicting
comparisons cannot establish a trend. Counts and compared levels are shown;
unsupported influences are grouped as undetermined. These are associations,
not causal effects: unmeasured supply, pump, weather, occupancy or other changes
can still confound them. No observations are deleted or changed by reporting.
Missing/stale/retained-only valve data, or a configured return sensor with no
fresh reading, blocks new learning rather than inventing evidence. Valid stable
windows can finish when network context changes; the change itself does not invent
a heating transition, reaction delay or new temperature measurement. The bounded
schema-3 store accepts existing schema-1/2 histories without adding invented context.

Return water remains optional. It can distinguish a cold from an already-warm
network and separate observed operating regimes, but it does not reveal the supply
temperature: changing the boiler's supply setting can still confound results.
Neither return temperature alone nor valve-opening sums measure circulation,
burner power or room power. A supply sensor and actual flow measurement would be
needed to calculate water-side heat transfer; those are not inferred here.
Only completed segments with enough distinct measurements contribute; repeated
cached MQTT temperatures do not create new independent evidence. Firmware with
temperature-specific RF markers lets repeated equal temperatures count as distinct
measurements: a completed stable segment can report **0 °C/h**. Reaction delay stays
unknown if no rise is observed. Older firmware retains conservative value-change
sampling; repeated MQTT publications alone never refresh measurement freshness.
Large changes in return/outdoor temperature interrupt a segment; profiles do not
claim weather normalization. Windows, stale/missing readings, incomplete radiator
coverage and unknown activity interrupt learning. Missing contacts are not inferred
closed. Rooms without configured contacts cannot detect an open window.

Learning is disabled by default and selects no entity automatically. Saved settings
and bounded summaries survive restarts, but active observations never resume across
a restart or data gap. Pausing retains results; changing sources, thresholds or
sensor assignments clears the learned profiles to avoid mixing incompatible data.
This feature never changes the Decision output, boiler state, valve commands,
setpoints or schedules. Predictive control is not enabled or implemented by it.

![Passive thermal profiles with historical observations and evidence counts](docs/images/native-thermal.png)

## Firmware updates

These instructions apply to a Cube already using **Recovery**.

Open **Cube → Install firmware → Update installed firmware**, then click **Review update**. Review the installed and target versions and the GitHub release notes, then choose **Install update** or **Reinstall firmware**. Home Assistant checks GitHub, detects the Cube's existing **Normal / No credit** mode, downloads and authenticates the matching firmware, installs it over **Ethernet**, and verifies the restarted Cube. There is no mode selection, file picker or USB-drive copy. MQTT settings and pairings are preserved; the same action also reinstalls the current release when the Cube is already up to date.

Home Assistant checks official releases at startup and every six hours. Open **Settings → System → Updates**, or use **Cube → Recovery firmware updates**.

- **Check firmware updates** requests a fresh check when no update is offered.
- **Install update in Home Assistant** opens the native update dialog. Choose **Install** there to download, authenticate and upload the signed firmware over Ethernet.
- **Download signed UF2 for USB** downloads the package matching the Cube's reported Normal / No credit mode. Enter the Recovery USB drive using the underside button, then copy the signed UF2 to it.

The updater preserves the existing credit mode, settings and pairings. Unknown credit mode blocks installation. Keep power and Ethernet connected, and verify the restarted Cube's reported version. A download or completed upload alone is not reported as a successful installation.

If the Cube is already in **Ethernet recovery**, the same wizard detects it and resumes the upload without `B01` or USB. The Cube must already be known to Home Assistant: HA persists the address, source version and Normal / No credit mode from the last MQTT report, so these remain available after an HA restart. No MQTT credentials are stored in this recovery context. The review identifies these as last-known values. Since the current recovery endpoint does not expose a device identity, HA also verifies the Cube's MAC in its local IPv4 neighbor table after connecting. This requires HA and the Cube on the same LAN; an unknown or mismatched MAC blocks the upload. A routed connection without local MAC visibility cannot use this recovery shortcut.

Use signed **UF2** packages with Recovery; do not copy raw `.bin` applications to its drive. See the [firmware update and recovery instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration).

Firmware comes from the official [a-culfw GitHub releases](https://github.com/fensoft/a-culfw/releases). Internet access is needed to check and download releases; everyday heating remains local MQTT. Updating the HACS integration's Python code requires a **Home Assistant restart**.

## Diagnostics

Diagnostics combines the system overview and troubleshooting details: known and online devices, battery coverage, radio queue, clock, uptime and MQTT health. Missing values stay unknown; stale telemetry is labelled as last reported.

The clock section shows the synchronization source and last synchronization age
when supported by the firmware. HA sends UTC over the existing MQTT connection
at startup and Cube reconnect/reboot, with throttling; firmware NTP remains a
fallback. No local NTP or HTTP time server is started.

Administrators can inspect **Command queue** and **Command journal**. Queue rows
show the target, command sequence, age, attempts and wait reason. History is
bounded to 200 entries and distinguishes requested, queued/pending, sent,
acknowledged, confirmed and failed outcomes. Arbitrary MQTT payloads and broker
credentials are not journaled. Startup retained command states are not presented
as new requests. Newer unsent setpoints may replace pending setpoints for the
same device; in-flight commands and unrelated queue order are preserved.

Detailed queue, clock-source and confirmation metadata require matching firmware
support. With older firmware, missing details remain unknown; available overall
queue counts and existing device controls continue to work.

Diagnostics separates current connection, identity, clock and queue status from activity counters and technical details. Expand a section for firmware, network, clock, history or individual device information.

Historical disconnects and errors count events since boot; a nonzero total does not by itself mean the Cube is currently failing.

![Diagnostics with current status, activity counters and expandable technical reports](docs/images/native-diagnostics.png)

For support, choose **Download diagnostics (JSON)**. It creates a local report with device aliases and omits credentials, network/radio addresses, serial numbers, device names and raw packets. The on-screen page can show those details, so use the sanitized report when sharing a problem.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| No sidebar entry | Wait for Home Assistant startup and MQTT discovery, then try **Add integration → MAX! Cube**. Check HA logs if setup fails. |
| Panel opens but no Cube appears | Confirm Home Assistant's MQTT integration and the Cube use the same broker. Check the Cube's Ethernet and saved broker settings. |
| Devices are missing | Allow battery devices to transmit. Check pairing, MQTT discovery and any enabled radio admission filter. |
| A setting or serial number is empty | The Cube has not learned it yet, or the backup does not contain it. Unknown values are not guessed. |
| Schedule or advanced controls are absent | Turn the corresponding hide switch OFF in Cube, use an administrator account, and check that its MQTT entities are enabled. |
| Commands remain queued | Battery devices and radio transmission limits can delay delivery. Check the queue and device's last report before retrying. |
| A device shows Radio error | Inspect its last report, battery, signal and command status. Use Diagnostics to distinguish a device warning from a Cube or MQTT connection problem. |
| Battery status is Unknown | No usable battery report has been received; unknown does not mean the battery is healthy. |
| Cube discovery finds nothing | Use manual addressing for another subnet, container networking or a custom console port. Verify HA can reach the Cube. |
| A firmware update is unconfirmed | Check power, LAN access and the reported version after restart before retrying. |
| The new integration version does not appear | Restart Home Assistant after Python changes, then reopen the panel. |

When opening an [issue](https://github.com/fensoft/ha-max-cube/issues), describe the action, expected result and approximate time, and attach the sanitized diagnostics JSON. Keep credentials and personal `.max` exports private.

## On your phone

The same panel adapts to a narrow screen, with room cards and device tabs available from the sidebar.

![MAX! Cube Devices view on a narrow phone screen](docs/images/native-mobile.png)

![Compact Rooms view on a phone](docs/images/native-rooms-mobile.png)

![Room demand and Decision simulation on a phone](docs/images/native-heating-mobile.png)

---

[Advanced import and schedule details](frontend/README.md) · [Developer build and testing guide](HACS.md) · [Stability testing notes](docs/TESTING.md) · [Firmware source](https://github.com/fensoft/a-culfw) · [License](LICENSE)
