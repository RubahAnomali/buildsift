"""Build unbundled desktop packages using only tracked extension sources."""

import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

SOURCE = Path(__file__).resolve().parents[1] / "extension"
ASSETS = (
    "blocking.mjs",
    "player.mjs",
    "measure.mjs",
    "popup.css",
    "popup.html",
    "popup.mjs",
    "rules.json",
    "icon16.png",
    "icon32.png",
    "icon48.png",
    "icon128.png",
)


def package(folder: Path, browser: str) -> Path:
    manifest = json.loads((SOURCE / "manifest.json").read_text(encoding="utf8"))
    if browser == "firefox":
        del manifest["minimum_chrome_version"]
        manifest["browser_specific_settings"] = {
            "gecko": {
                "id": "buildsift@rubahanomali.github.io",
                "strict_min_version": "142.0",
                "data_collection_permissions": {"required": ["none"]},
            }
        }
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"BuildSift-{browser}-{manifest['version']}.zip"
    with ZipFile(path, "w") as archive:

        def add(name: str, data: bytes) -> None:
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)

        add("manifest.json", (json.dumps(manifest, indent=2) + "\n").encode())
        for name in ASSETS:
            data = (SOURCE / name).read_bytes()
            if not name.endswith(".png"):
                data = data.replace(b"\r\n", b"\n")
            add(name, data)
    return path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=Path("dist"))
    args = parser.parse_args()
    for target in ("chromium", "firefox"):
        print(package(args.output, target))
