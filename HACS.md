# Build, package and publish the MAX! Cube integration

This repository installs the native Home Assistant sidebar panel. The separate [a-culfw firmware project](https://github.com/fensoft/a-culfw/tree/feature/mqtt-ha), supplies Cube firmware, the MAX! radio implementation and firmware tests. Keep those projects separate.

The Cube connects directly to an existing local MQTT broker; Home Assistant's **MQTT integration must already be configured**. Removing the original firmware's intermediate software gateway reduces translation hops and services to maintain. No measured latency or availability improvement is claimed.

For installation, setup and everyday use, see the [MAX! Cube user guide](README.md). This page is for integration developers and release maintainers.

## Build a development package

Build from this repository root with Node 22+ and Python 3, with no npm dependencies:

```sh
node scripts/build-integration.mjs
python scripts/package-integration.py
```

The ZIP is generated at `docs/artifacts/local-max-cube-integration.zip`. Extract it into Home Assistant's `/config/` so the result is `/config/custom_components/local_max_cube/manifest.json`, then restart Home Assistant. All frontend modules are included. Nothing belongs in `/config/www`, and no Lovelace resource or dashboard YAML is required.

After installing a development package, follow the [installation and discovery steps](README.md#install-in-home-assistant) in the user guide.

## HACS publication

To maintain the GitHub repository and its installable package:

1. Build the production assets with `node scripts/build-integration.mjs`.
2. Publish `hacs.json`, the README and license, and the complete generated `custom_components/local_max_cube/` tree. Include the manifest, translations, `frontend/asset-manifest.json`, JavaScript modules and `SHA256SUMS`.
3. Add that repository to HACS as an **Integration**. Do not select **Dashboard** or register a Lovelace resource.
4. Install through HACS, restart Home Assistant and follow the [user guide](README.md#install-in-home-assistant).

HACS installs only this Home Assistant integration and its native panel/tools. It does not flash a Cube, install an MQTT broker, create another broker connection or replace the firmware project. Adding the repository through its Marketplace link is separate from inclusion in the default catalog.

## Firmware and PC USB tools

The supported update target is a Cube already running **Recovery v4**. Users install firmware through Home Assistant's update entity or **Maintenance → Recovery v4 firmware updates**. HA downloads the official release archive, checks its GitHub SHA-256 digest, authenticates the signed package with the pinned public release key, and checks its version and original credit mode. Ethernet installation checks the Cube identity before entering recovery and verifies the restarted Cube afterward. Settings, pairings and the original credit mode are preserved.

**Download signed UF2 for USB** supplies the authenticated package for copying to a Recovery v4 drive. See the [firmware update guide](README.md#firmware-updates). A download alone does not confirm installation.

**Maintenance → Install firmware → MQTT setup only** configures an existing MQTT firmware installation using USB serial or Ethernet. USB serial needs desktop Chrome or Edge over HTTPS on the PC connected to the Cube. Ethernet runs through HA, using the Cube's LAN IPv4 address and TCP console port (default 2323). Load identifies the Cube before a save; Save checks the reviewed MAC before sending credentials and verifies settings readback. The console uses plain TCP on the trusted LAN. Credentials are excluded from logs.

The raw-image first-installation route is not a supported installer for current signed Recovery v4 releases. For original-firmware migration, use the separate firmware project's [migration and hardware status instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status).

An active connection or operation locks switching between tools. Losing administrator access stops further writes. Leaving the view ends its local USB session; a submitted Ethernet save can finish on HA, so load settings to inspect an uncertain result.

## Optional external firmware inputs

Production updates use authenticated official signed releases. The following raw-image build/staging options are development inputs only; they do not supply a signed Recovery v4 update or a supported first-installation route. The native panel has no local-file firmware source selector.

```sh
node scripts/build-integration.mjs --application /path/to/CUBE_BL.bin --version local-build-name
python scripts/package-integration.py
```

The builder validates application startup and generates SHA256 metadata marked `local-build`. This does not turn a local image into a published firmware release. Use the build variant appropriate for your region and radio setup; do not present a local `NO_CREDITS` image as the default public firmware.

To bundle files from an actual published firmware release:

```sh
python web-flasher/stage_release.py /path/to/firmware-release.zip --output /path/to/staged-firmware --tag RELEASE_TAG
node scripts/build-integration.mjs --firmware-directory /path/to/staged-firmware
python scripts/package-integration.py
```

The staging tool expects the firmware release archive's Cube image paths. Those paths describe the **external firmware archive**, not this integration's source layout. The builder checks allowlisted filenames, sizes, application startup and checksums. Local binaries and installation ZIPs are ignored by Git. Rebuild without firmware options before preparing the default public assets.

## Updating an installation

For integration Python changes, install the new complete package and **restart Home Assistant**. Reloading an entry does not reload already imported Python code.

For frontend-only changes:

1. Install the complete rebuilt frontend bundle, including its manifests and checksums.
2. Reload **MAX! Cube** in **Settings → Devices & services**.
3. Refresh the browser or reopen the sidebar panel.

The integration recomputes the static revision during setup/reload. The build gives the entire module graph and every owned custom element a content-derived version, so a browser can load a new build alongside previously defined elements. Clearing the browser cache is not part of the update procedure. Avoid replacing a running installation with only a hand-edited JavaScript file; deploy the generated bundle together.

## Verification commands

The Python boundary tests run on Python 3.10+ without installing Home Assistant. Create a virtual environment and activate it (`source .venv/bin/activate` on Linux/macOS, or `.venv\Scripts\Activate.ps1` in Windows PowerShell):

```sh
python -m venv .venv
# Activate the environment, then install the pinned test dependencies:
python -m pip install -r requirements-test.txt
```

These dependencies are for development only; they are not shipped in the integration. The virtual environment and downloaded packages stay outside Git. Run the JavaScript and Python contracts from the repository root with this environment active:

```sh
node --test tests/*.test.mjs web-flasher/*.test.mjs
python -m unittest discover -s tests -v
node scripts/build-integration.mjs
python scripts/package-integration.py
```

In one terminal, start the local fixture server:

```sh
python scripts/serve-tests.py
```

In another terminal, run the browser checks:

```sh
node tests/run-browser-tests.mjs
node tests/run-browser-tests.mjs diagnostics-tests.html
node tests/run-browser-tests.mjs native-panel-tests.html?built hacs-flasher-tests.html?built
```

Set `BROWSER_PATH` to a Chromium/Chrome/Edge executable if automatic discovery cannot find one. The browser runner uses a temporary isolated profile. Its USB tests simulate serial ports and never flash a physical Cube. Python contracts use explicit Home Assistant boundary doubles; they do not replace a live HA check.

Generate public screenshots with the same fixture server running:

```sh
node scripts/capture-screenshots.mjs
```

This captures only the localhost sample preview, uses generic device/room labels and omits network/identity display values. It refreshes the guide screenshots in [docs/images/](docs/images/); it does not connect to Home Assistant.

For firmware fault-cycle commands and a dedicated-bench endurance procedure, see [Testing and stability](docs/TESTING.md).

## Documentation website

The **Documentation** GitHub Actions workflow builds the HACS README and supporting Markdown guides with GitHub Pages. The README is the website homepage too; no second copy of the user guide is maintained. Only the public documentation and screenshots are staged for the site.

The repository owner must enable **Settings > Pages > Source > GitHub Actions** once. After that, documentation changes pushed to `main` rebuild and deploy automatically. The build job can run before Pages is enabled; deployment requires that setting.

- [Documentation workflow](https://github.com/fensoft/ha-max-cube/actions/workflows/documentation.yml)
- Website address after deployment: `https://fensoft.github.io/ha-max-cube/`

To inspect the staged site sources locally, choose a new or empty output directory:

```sh
python scripts/prepare-pages.py --output docs/artifacts/pages-source
python -m unittest discover -s tests -p test_pages.py -v
```
