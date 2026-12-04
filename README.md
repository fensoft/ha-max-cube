# MAX! Cube - Direct MQTT

**Your MAX! heating, directly in Home Assistant.**

Give your eQ-3 MAX! Cube a native Home Assistant sidebar: control temperatures, edit weekly schedules, see device health and manage your heating from one place. The panel follows your Home Assistant language, with 65 supported locales.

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

## Before you start

You need:

- **Home Assistant 2026.11 or newer** and HACS / Marketplace.
- Home Assistant's **MQTT integration**, connected to a local MQTT broker such as Mosquitto.
- A MAX! Cube running the companion MQTT firmware. The update instructions below target **Recovery**.
- Your broker's **LAN IPv4 address**, port and credentials.

The Cube uses plain MQTT over Ethernet, normally on **port 1883**. TLS and broker hostnames are not supported. Home Assistant and the Cube must use the same broker, with MQTT discovery enabled.

If your Cube still runs the original firmware, complete the [Recovery installation / migration instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) first. Installing this integration does not itself replace the Cube firmware. You can install the panel before the Cube is ready.

## Install in Home Assistant

[![Add MAX! Cube to Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

1. Click the button above and choose your Home Assistant instance.
2. Add **fensoft/ha-max-cube** as an **Integration** in HACS / Marketplace, then download it.
3. **Restart Home Assistant.**
4. Open **MAX! Cube** in the sidebar after startup and MQTT discovery finish.

If the button does not work, add `https://github.com/fensoft/ha-max-cube` to HACS custom repositories with category **Integration**.

If the sidebar entry is missing, go to **Settings → Devices & services → Add integration → MAX! Cube**. There are no configuration fields: the panel uses Home Assistant's existing MQTT connection and signed-in session.

No dashboard YAML, JavaScript resources or entity IDs need configuring.

## Connect your Cube

Already connected through MQTT? Your discovered devices should appear automatically. Continue to [Devices](#devices).

To enter or change the Cube's broker settings:

1. Open **Cube → Install firmware**.
2. Select **MQTT setup only**, then **Continue**.
3. The panel searches Home Assistant's local subnet for compatible Cubes. Choose the Cube from the list; its MAC address is checked before settings are sent. Several results require an explicit choice.
4. Choose **Use Home Assistant MQTT settings** to reuse the broker and credentials already configured in HA. The password stays in the backend and goes directly to the identified Cube; it is never filled into the browser form.
5. Review the broker IPv4 address and port. If HA has several LAN addresses, choose the one reachable from the Cube. The Cube needs plain TCP MQTT: TLS and WebSocket configurations cannot be copied automatically.
6. Choose **Save MQTT settings to Cube**, then continue to **Verify**. Wait for a fresh MQTT report from the same Cube before finishing.

MQTT setup uses **Ethernet only** and works through Home Assistant from any browser. There is no serial-port chooser. USB firmware installation and signed UF2 downloads remain available separately.

**If discovery finds nothing:** open **Enter address manually**, enter the Cube's LAN IPv4 address and console port (normally **2323**), then choose **Load settings**. Search checks known Cube reports and up to 256 addresses on HA's enabled local IPv4 networks. It does not discover across every VLAN or scan an entire large network.

**For a separate Cube MQTT account:** choose **Enter settings manually** and supply the broker, port and dedicated credentials. Manual empty username/password fields clear previously saved credentials. Loading the Cube's settings cannot recover their values. If HA credentials rotate later, run setup again to update the Cube.

Saving confirms the Cube stored the settings. The final verification confirms its live MQTT connection. No settings are sent during discovery or identification.

![Discovered Cube and Home Assistant MQTT settings, with server-only credentials](docs/images/mqtt-setup.png)

## Devices

**Devices** is the everyday heating view. Cards show the reported temperature and target, mode, battery state, signal strength, valve opening where available, and time since the last report.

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

The **Cube** tab brings together firmware and MQTT setup, pairing, display preferences and backup restoration. Advanced Cube radio settings are collapsed by default. Per-device configuration stays in the device tabs.

The panel has three tabs: **Devices**, **Cube** and **Diagnostics**. Old `/overview` links redirect to Diagnostics; old `/maintenance` links redirect to Cube.

![Cube with firmware updates, pairing, display preferences and backup import](docs/images/native-cube.png)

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

### Restore a `.max` backup

Expand **Import backup (.max)** and choose a supported binary export from [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

The preview matches devices by exact radio identity. Review the selected devices and operations:

| Operation | What it changes |
| --- | --- |
| **Names / areas** | Home Assistant names and room assignments selected in the preview. |
| **Store backup values** | Preserves supported settings and schedules in retained MQTT, without sending thermostat commands. Partial records are allowed. |
| **Send to device** | Sends explicitly reviewed, complete settings blocks or schedule days and waits for confirmation. |
| **Recover missing devices** | When offered for compatible firmware, restores selected identities into the Cube registry. It does not invent readings or physical links. |

Not every `.max` file contains every option. Wall thermostat records can omit fields; display mode, vacation dates and clock settings are not included. Missing values stay unknown. Keep the original file and check every restore preview.

Confirmed device settings, schedules and registry data are retained on the **MQTT broker**, then reloaded by the Cube after restart. Enable broker disk persistence and back up broker data as well as Home Assistant. A `.max` file is not a complete backup of the running system.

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

---

[Advanced import and schedule details](frontend/README.md) · [Developer build and testing guide](HACS.md) · [Stability testing notes](docs/TESTING.md) · [Firmware source](https://github.com/fensoft/a-culfw) · [License](LICENSE)
