# Testing and stability

For integration and browser verification, see [Build, package and publish](../HACS.md#verification-commands). Firmware checks below run in the separate [a-culfw repository](https://github.com/fensoft/a-culfw), not this integration checkout.


## What has been exercised

The firmware project's accelerated host harness uses real transport/bridge implementation code with simulated network/radio adapters and deterministic time. Transport and bridge run as separate test programs; this is not an end-to-end RF/uIP setup.

The recorded run passed:

| Test | Configurations | Cycles per configuration |
| --- | --- | ---: |
| MQTT transport | HA discovery enabled; HA discovery disabled | 70,000 |
| MAX! bridge | HA discovery enabled; HA discovery disabled; radio credits disabled | 2,000 |

The complete recorded run took **21.2 seconds of wall time including compilation**. The checks exercise repeated disconnect/recovery, queue pressure/expiry, timing/identifier wraparound and retained registry restoration. Simulated time is not elapsed operating time. These results do **not** demonstrate multi-day hardware endurance, physical RF reliability or measured command latency.

To repeat the checks, run the harness from the **separate firmware checkout** with Python and a host C compiler:

```sh
python culfw/Devices/CUBe/tests/run_stability.py
```

Or provide a compiler command:

```sh
python culfw/Devices/CUBe/tests/run_stability.py clang
```

The `culfw/` path is in the firmware repository, not this HACS repository. For panel, integration and simulated USB checks, use the commands in [HACS.md](../HACS.md#verification-commands).

## Dedicated hardware bench procedure

1. Use a spare Cube, representative paired devices, a dedicated test MQTT broker and a test HA installation or otherwise isolated namespace. Record firmware/build variant, versions, device types and test duration.
2. Establish fresh telemetry, note initial uptime/counters and download a baseline diagnostics report. Include sleeping contacts/buttons and a mains-powered test endpoint where appropriate.
3. Exercise normal controls and schedule writes, then controlled broker interruptions, Cube reboots, HA restarts and periods without RF acknowledgements. Perform fault injection only on the dedicated bench; **do not stop a shared home broker to test recovery**.
4. Check recovery after each fault: fresh state reports resume, queued work clears or reaches an explicit failure, acknowledged saves are reported accurately, names/pairings survive expected restarts, and no unrequested radio commands replay.
5. Run for the intended real duration, record interruptions and final counters/uptime, and compare the final report with the baseline. Report actual elapsed hours/days, hardware, configuration and observed failures. A short simulated pass must not be described as a multi-day hardware soak.

A stable bench run supports only the hardware and conditions tested. Keep architectural benefits, simulated fault coverage and real elapsed endurance results distinct in release notes.
