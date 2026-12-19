# Build, package and publish the MAX! Cube integration

This repository installs the native Home Assistant sidebar panel. The separate [a-culfw firmware project](https://github.com/fensoft/a-culfw/tree/feature/mqtt-ha), supplies Cube firmware, the MAX! radio implementation and firmware tests. Keep those projects separate.

The Cube connects directly to an existing local MQTT broker; Home Assistant's **MQTT integration must already be configured**. Removing the original firmware's intermediate software gateway reduces translation hops and services to maintain. No measured latency or availability improvement is claimed.

For installation, setup and everyday use, see the user manuals below. This page is for integration developers and release maintainers; technical build and protocol references remain in English.

## User manuals and the HACS details page

| Language | Complete user manual | Installation guide |
| --- | --- | --- |
| English | [User manual](README.md) | [Installation](docs/INSTALLATION.md) |
| Français | [Manuel utilisateur](docs/manual/fr.md) | [Installation](docs/manual/INSTALLATION.fr.md) |
| Español | [Manual de usuario](docs/manual/es.md) | [Instalación](docs/manual/INSTALLATION.es.md) |
| Italiano | [Manuale utente](docs/manual/it.md) | [Installazione](docs/manual/INSTALLATION.it.md) |
| Deutsch | [Benutzerhandbuch](docs/manual/de.md) | [Installation](docs/manual/INSTALLATION.de.md) |

`hacs.json` enables `render_readme`, so **README.md is the documentation displayed on the HACS repository details page**, as well as the English website homepage. This file is the separate maintainer guide. Keep the README's language links available in HACS; the translated manuals are also published on the [documentation website](https://fensoft.github.io/ha-max-cube/).

The software follows the Home Assistant user's language and bundles 65 catalogs. Full user manuals are available in the five languages above. This does not imply that HACS automatically translates its README view, or that developer references, MQTT topics, console commands and user-assigned names should be translated.

## Release and catalog status

As of **11 December 2026**, the stable integration release is [v1.5.1](https://github.com/fensoft/ha-max-cube/releases/tag/v1.5.1). It removes Home Assistant MQTT credential reuse and includes the five-language guides and translation corrections. Existing Cube connections are not automatically reconfigured.

**MAX! Cube - Direct MQTT is included in the HACS / Marketplace default catalog**, following the merge of [hacs/default#16208](https://github.com/hacs/default/pull/16208). Users can search for **MAX! Cube** directly; no custom repository is required. See the [Marketplace installation steps](README.md#install-in-home-assistant).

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
3. Find **MAX! Cube - Direct MQTT** by **fensoft** in the HACS / Marketplace default catalog, under **Integration**. Do not select **Dashboard** or register a Lovelace resource.
4. Install through HACS, restart Home Assistant and follow the [user guide](README.md#install-in-home-assistant).

HACS installs only this Home Assistant integration and its native panel/tools. It does not flash a Cube, install an MQTT broker, create another broker connection or replace the firmware project.

### Prepare a stable release

1. Update the authoritative version in `custom_components/local_max_cube/manifest.json`.
2. Rebuild the complete integration frontend, package it, and run the relevant checks below. Commit the generated module graph, asset manifest and `SHA256SUMS` together; do not edit generated files by hand.
3. Push the release commit and confirm that the repository's [HACS and Hassfest validation](https://github.com/fensoft/ha-max-cube/actions/workflows/validate.yml) succeeds without ignored checks. When documentation changes, also verify the [Documentation workflow](https://github.com/fensoft/ha-max-cube/actions/workflows/documentation.yml).
4. Create and push an annotated `vX.Y.Z` tag for that exact tested commit, then publish a stable GitHub release for that tag with useful English release notes. Pushing a tag is not the same as publishing a release. Do not move an existing published tag to a different commit.
5. Verify the public release page and its version. For a requested review update, keep the catalog PR's release and validation links current without adding integration or firmware source to the catalog fork.

Keep the submission fork and its head branch available until the HACS review is finished. Do not merge the default branch into the catalog submission unless a maintainer requests conflict resolution. Follow the HACS submission template and queue guidance; do not request reviews or post routine status comments to a new queued submission. A previous review and any addressed findings should be linked in the PR description.

## Firmware and PC USB tools

For a Cube already running **Recovery**, open **Cube > Install firmware > Update installed firmware > Review update**. The wizard shows the installed and target versions, detected credit mode and GitHub release notes before the explicit installation action. Home Assistant downloads and verifies the matching signed firmware, uploads it over Ethernet and checks the restarted Cube. The same flow supports reinstalls and preserves settings and pairings. Already-active recovery uses persisted Cube context and local MAC verification; see the [firmware update guide](README.md#firmware-updates) for its same-LAN requirement.

**Download signed UF2 for USB** remains an optional manual fallback. A download alone does not confirm installation.

**Cube > Install firmware > MQTT setup only** configures an existing MQTT firmware installation over Ethernet through HA. It offers bounded local Cube discovery, manual addressing when needed, and administrator-entered broker settings with a dedicated Cube MQTT account. It never reads or copies the MQTT integration's stored credentials. The console uses plain TCP on the trusted LAN. The MAC is checked before credentials are sent; Save verifies settings readback, followed by live MQTT verification. USB remains available for initial firmware tools, not MQTT configuration. Existing connected Cubes are not automatically reconfigured.

The administrator creates the dedicated account on the same broker used by HA and enters its credentials explicitly. **Empty username/password fields clear the Cube's saved credentials; they do not preserve them.** Loading settings cannot recover their values. If an existing Cube previously shared HA's MQTT credentials, changing it to a dedicated account remains an explicit setup operation, never a startup migration. There is no automatic broker-account creation or provisioning fallback in this integration.

The raw-image first-installation route is not a supported installer for current signed Recovery releases. For original-firmware migration, use the separate firmware project's [migration and hardware status instructions](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status).

An active connection or operation locks switching between tools. Losing administrator access stops further writes. Leaving the view ends its local USB session; a submitted Ethernet save can finish on HA, so load settings to inspect an uncertain result.

## Optional external firmware inputs

Production updates use authenticated official signed releases. The following raw-image build/staging options are development inputs only; they do not supply a signed Recovery update or a supported first-installation route. The native panel has no local-file firmware source selector.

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
node scripts/check-translations.mjs
node scripts/build-integration.mjs
python scripts/package-integration.py
git diff --check
```

In one terminal, start the local fixture server:

```sh
python scripts/serve-tests.py
```

In another terminal, run the browser checks:

```sh
node tests/run-browser-tests.mjs
node tests/run-browser-tests.mjs diagnostics-tests.html
node tests/run-browser-tests.mjs 'native-panel-tests.html?built=1' 'mqtt-provisioning-tests.html?built=1' 'five-language-tests.html?built=1'
```

Set `BROWSER_PATH` to a Chromium/Chrome/Edge executable if automatic discovery cannot find one. The browser runner uses a temporary isolated profile. Its USB tests simulate serial ports and never flash a physical Cube. Python contracts use explicit Home Assistant boundary doubles; they do not replace a live HA check.

Generate public screenshots with the same fixture server running:

```sh
node scripts/capture-screenshots.mjs
```

This captures only the localhost sample preview, uses generic device/room labels and omits network/identity display values. It refreshes the guide screenshots in [docs/images/](docs/images/); it does not connect to Home Assistant.

For firmware fault-cycle commands and a dedicated-bench endurance procedure, see [Testing and stability](docs/TESTING.md).

## Documentation website

The **Documentation** GitHub Actions workflow builds the HACS README and supporting Markdown guides with GitHub Pages. The README is the English website homepage; the four translated user manuals and installation guides are staged alongside it. Each page has explicit language metadata, and the website offers navigation between English, French, Spanish, Italian and German. Only public documentation, the documentation layout and synthetic screenshots are staged for the site.

When changing a user-facing procedure, update the corresponding sections in all five manuals. Keep the translated manuals' explicit English section anchors stable so deep links from the software continue to work. Screenshots may show the synthetic English fixture; captions and the surrounding instructions are translated. The documentation checks verify section and image coverage, relative links and literal protocol tokens; they do not replace a semantic translation review.

The repository owner must enable **Settings > Pages > Source > GitHub Actions** once. After that, documentation changes pushed to `main` rebuild and deploy automatically. The build job can run before Pages is enabled; deployment requires that setting.

- [Documentation workflow](https://github.com/fensoft/ha-max-cube/actions/workflows/documentation.yml)
- Website address after deployment: `https://fensoft.github.io/ha-max-cube/`

To inspect the staged site sources locally, choose a new or empty output directory:

```sh
python scripts/prepare-pages.py --output docs/artifacts/pages-source
python -m unittest discover -s tests -p test_pages.py -v
```
