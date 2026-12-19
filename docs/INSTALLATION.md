# Installation and operation

[English](INSTALLATION.md) | [Français](manual/INSTALLATION.fr.md) | [Español](manual/INSTALLATION.es.md) | [Italiano](manual/INSTALLATION.it.md) | [Deutsch](manual/INSTALLATION.de.md)

The [MAX! Cube user guide](../README.md) is the installation and everyday-use manual, including the screenshots used on the HACS repository page.

**Marketplace installation:** with HACS / Marketplace already installed, search its default catalog for **MAX! Cube**, open **MAX! Cube - Direct MQTT** by **fensoft** under **Integration**, and download the latest stable version. Restart Home Assistant, then open **MAX! Cube** in the sidebar. No custom repository is needed. If the sidebar entry is missing, add **MAX! Cube** under **Settings → Devices & services → Add integration**. [Open the Marketplace listing](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration).

- [Install in Home Assistant](../README.md#install-in-home-assistant)
- [Connect your Cube and configure MQTT](../README.md#connect-your-cube)
- [Devices and everyday controls](../README.md#devices)
- [Weekly schedules](../README.md#weekly-schedules)
- [Partners and radio groups](../README.md#partners-and-radio-groups)
- [Device settings](../README.md#device-settings)
- [Cube setup](../README.md#cube)
- [Backups and manual restoration](../README.md#configuration-backups-and-manual-restoration)
- [Heating demand](../README.md#room-heating-demand) and [Decision](../README.md#heating-decision)
- [Passive thermal profiles](../README.md#passive-thermal-profiles)
- [Recovery firmware updates](../README.md#firmware-updates)
- [Diagnostics](../README.md#diagnostics) and [troubleshooting](../README.md#troubleshooting)

## Which firmware procedure should I use?

The firmware installed on the Cube is this project's **a-culfw-based firmware**, maintained in [fensoft/a-culfw](https://github.com/fensoft/a-culfw) with direct MQTT support. It replaces the original eQ-3 firmware. Installing the integration through HACS does not itself flash the Cube.

For automatic Ethernet updates, open **Cube → Install firmware → Update installed firmware → Review update**. The installer selects the existing Normal / No credit variant automatically, downloads it from GitHub and verifies the Cube after installation. No USB connection or MQTT reconfiguration is needed. This requires Recovery.

For a Cube already running Recovery, use Home Assistant's firmware update entity or **Cube → Recovery firmware updates**. USB updates use a signed UF2 on the Recovery drive. The panel's **Install firmware** wizard can configure MQTT over Ethernet with Cube discovery and manually entered dedicated Cube account credentials; it never copies Home Assistant's MQTT credentials. See [Connect your Cube](../README.md#connect-your-cube) for broker setup. This wizard route is not the first-installation procedure for current signed releases.

For a Cube still on its original firmware, follow the firmware project's [migration and hardware status instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status). Firmware source and migration instructions remain in that project.

## Development and verification

See [Build, package and publish](../HACS.md) for developer packaging and test commands, [Frontend implementation notes](../frontend/README.md) for import and schedule behavior, and [Testing and stability](TESTING.md) for the recorded simulated checks and dedicated hardware bench procedure.
