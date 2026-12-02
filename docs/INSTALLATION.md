# Installation and operation

The [MAX! Cube user guide](../README.md) is the installation and everyday-use manual, including the screenshots used on the HACS repository page.

- [Install in Home Assistant](../README.md#install-in-home-assistant)
- [Connect your Cube and configure MQTT](../README.md#connect-your-cube)
- [Devices and everyday controls](../README.md#devices)
- [Weekly schedules](../README.md#weekly-schedules)
- [Partners and radio groups](../README.md#partners-and-radio-groups)
- [Device settings](../README.md#device-settings)
- [Maintenance and backup import](../README.md#maintenance)
- [Recovery firmware updates](../README.md#firmware-updates)
- [Diagnostics](../README.md#diagnostics) and [troubleshooting](../README.md#troubleshooting)

## Which firmware procedure should I use?

For automatic Ethernet updates, open **Maintenance → Install firmware → Update installed firmware → Update firmware**. The installer selects the existing Normal / No credit variant automatically, downloads it from GitHub and verifies the Cube after installation. No USB connection or MQTT reconfiguration is needed. This requires Recovery.

For a Cube already running Recovery, use Home Assistant's firmware update entity or **Maintenance → Recovery firmware updates**. USB updates use a signed UF2 on the Recovery drive. The panel's **Install firmware** wizard can configure MQTT over Ethernet with Cube discovery and optional reuse of HA MQTT settings; it is not the first-installation procedure for current signed releases.

For a Cube still on its original firmware, follow the firmware project's [migration and hardware status instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status). Firmware source and migration instructions remain in that project.

## Development and verification

See [Build, package and publish](../HACS.md) for developer packaging and test commands, [Frontend implementation notes](../frontend/README.md) for import and schedule behavior, and [Testing and stability](TESTING.md) for the recorded simulated checks and dedicated hardware bench procedure.
