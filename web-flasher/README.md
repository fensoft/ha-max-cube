# Embedded Cube firmware tools

These modules power **Maintenance > Install firmware** in the native Home Assistant panel. There is no separate flasher website or standalone application.

- `app.js`, `samba.js`: USB ROM recovery and flash verification.
- `update-app.js`, `update.js`: application update workflow and Cube identity checks.
- `mqtt.js`: serial MQTT configuration.
- `release.js`: GitHub release loading and image verification.
- `firmware-templates.js`: markup mounted by the native wizard.

The wizard owns each tool session and disposes it when closed. Importing a module never starts a session or mounts a page. Shared modules are copied into the integration frontend by the asset builder.

See [installation and build instructions](../HACS.md) for the native panel workflow, development builds and release staging.

Run protocol tests from the repository root:

```sh
node --test web-flasher/*.test.mjs
python -m unittest discover -s web-flasher -p '*_test.py'
```

Tests simulate serial hardware; they do not establish physical USB or flash reliability.
