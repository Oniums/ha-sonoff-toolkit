"""Build one offline HTML page from the device catalog and public brand assets."""

import argparse
from base64 import b64encode
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components/sonoff_toolkit"


def catalog() -> list[dict[str, str]]:
    """Read bilingual capability rows, rejecting duplicates or unrecognized formats."""
    data = []
    for line in (ROOT / "README.md").read_text(encoding="utf-8").splitlines():
        if not line.startswith("| SNZ"):
            continue
        model, via, controls, _ = [v.strip() for v in line.strip("|").split("|")]
        zh, en = controls.split(" / ", 1)
        if not re.fullmatch(r"SNZ[BT]-[A-Z0-9]+", model) or via not in {"ZHA", "ZHA / Matter"}:
            raise ValueError(f"Invalid compatibility record {model}")
        data.append({"model": model, "via": via, "zh": zh, "en": en})
    if not data or len({row["model"] for row in data}) != len(data):
        raise ValueError("Missing or duplicate model in README")
    dedicated = {row["model"]: row for row in data}
    source = (COMPONENT / "www/catalog.js").read_text(encoding="utf-8")
    families = json.loads(source.split("export const families = ", 1)[1].split(";", 1)[0])
    rows = []
    for _, zh, en, names in families:
        for model in names.split():
            row = dedicated.pop(model, None)
            if row:
                row["via"] += " / Zigbee2MQTT"
                row["zh"] += " · Z2M 仅提供 HA 实体"
                row["en"] += " · HA entities only on Z2M"
            else:
                row = {"model": model, "via": "ZHA" if model == "TH03-z" else "ZHA / Zigbee2MQTT",
                       "zh": zh + " · HA 实体", "en": en + " · HA entities"}
            rows.append(row)
    if dedicated or len(rows) != len({row["model"] for row in rows}):
        raise ValueError("Inconsistent model catalog")
    return rows


def build(directory: Path) -> None:
    """Write index.html only. All assets are local, with no analytics or live HA access."""
    template = (ROOT / "site/index.html").read_text(encoding="utf-8")
    version = json.loads((COMPONENT / "manifest.json").read_text())["version"]
    minimum = json.loads((ROOT / "hacs.json").read_text())["homeassistant"]
    icon = b64encode((COMPONENT / "brand/icon.png").read_bytes()).decode("ascii")
    models = catalog()
    records = json.dumps(models, ensure_ascii=False).replace("<", r"\u003c")
    page = (
        template.replace("@@VERSION@@", version)
        .replace("@@MINIMUM@@", minimum)
        .replace("@@ICON@@", icon)
        .replace('"@@CATALOG@@"', records)
    )
    if "@@" in page or not re.fullmatch(r"\d+\.\d+\.\d+(?:b\d+)?", version):
        raise ValueError("Unresolved placeholder or invalid version")
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / "index.html"
    if target.resolve() == (ROOT / "site/index.html").resolve() or target.is_symlink():
        raise ValueError("Use a separate output directory")
    target.write_text(page, encoding="utf-8")
    print(f"{version} · {len(models)} models · {target}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Destination directory for index.html")
    build(parser.parse_args().directory)
