"""Package only owned integration production files for manual installation."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
component = root / "custom_components" / "local_max_cube"
assets = component / "frontend"
for line in (assets / "SHA256SUMS").read_text().splitlines():
    expected, name = line.split("  ", 1)
    if Path(name).name != name or sha256((assets / name).read_bytes()).hexdigest() != expected:
        raise ValueError(f"Invalid frontend checksum: {name}")
files = [component / name for name in ("__init__.py", "const.py", "config_flow.py", "firmware.py", "mqtt_setup.py", "mqtt_provisioning.py", "update.py", "recovery.py", "manifest.json", "strings.json")]
files += [component / name for name in ("runtime.py", "runtime_models.py", "decision.py", "backup.py", "backup_store.py", "backup_discovery.py", "sensor.py", "binary_sensor.py", "room_entities.py", "thermal.py", "thermal_runtime.py", "thermal_measurements.py")]
files += sorted((component / "translations").glob("*.json"))
files += sorted((component / "brand").glob("*.png"))
files += sorted(path for path in assets.iterdir() if path.is_file())
output = root / "docs" / "artifacts" / "local-max-cube-integration.zip"
output.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for path in files:
        archive.write(path, path.relative_to(root).as_posix())
print(f"{output}: {len(files)} production files")
