"""Build and inspect a local HA config-directory archive with no network access."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
from struct import unpack
from subprocess import check_output
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from zlib import crc32

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = "sonoff_toolkit"
BASE = f"custom_components/{DOMAIN}/"
REPO = "https://github.com/Oniums/ha-sonoff-toolkit"
BLUEPRINTS = {"alarm", "battery", "light", "open", "press"}


def require(condition: bool, label: str) -> None:
    if not condition:
        raise ValueError(label)


def check_png(data: bytes, size: int, *, picture: bool = False) -> None:
    """Require RGBA branding and allow grayscale with alpha on upstream pictures."""
    require(data.startswith(b"\x89PNG\r\n\x1a\n"), "PNG signature")
    offset = 8
    chunks = []
    while offset + 12 <= len(data):
        count = int.from_bytes(data[offset:offset + 4])
        block = data[offset + 4:offset + 8 + count]
        offset += count + 12
        require(offset <= len(data) and crc32(block) == int.from_bytes(data[offset-4:offset]), "PNG checksum")
        chunks.append(block[:4])
        if block[:4] == b"IHDR":
            require(unpack(">II", block[4:12]) == (size, size), "PNG dimensions")
            require(block[13] in ({4, 6} if picture else {6}), "PNG color type")
    require(chunks[:1] == [b"IHDR"] and b"IDAT" in chunks and chunks[-1] == b"IEND"
            and offset == len(data), "incomplete PNG")


def check_pictures(files: dict[str, bytes]) -> None:
    """Verify all offline product pictures and the accompanying license."""
    prefix = BASE + "www/devices/"
    inventory = files.get(prefix + "SHA256SUMS", b"").decode().splitlines()
    source = files[BASE + "www/catalog.js"].decode()
    data = source.split("export const families = ", 1)[1].split(";", 1)[0]
    models = [model for _, _, _, names in json.loads(data) for model in names.split()]
    require(len(set(models)) == len(models) == 79, "unique catalog models")
    expected = {m.replace("/", "-") + ".png" for m in models if m != "TH03-z"}
    expected.add("LICENSE")
    names = {path.removeprefix(prefix) for path in files if path.startswith(prefix)}
    require(names == expected | {"NOTICE.md", "SHA256SUMS"}, "device image inventory")
    require(b"GNU GENERAL PUBLIC LICENSE" in files[prefix + "LICENSE"]
            and b"Koenkk/zigbee2mqtt.io" in files[prefix + "NOTICE.md"], "image attribution")
    require(sorted(inventory) == sorted(
        f"{sha256(files[prefix + name]).hexdigest()}  {name}" for name in expected
    ), "device image checksum")
    for name in expected - {"LICENSE"}:
        check_png(files[prefix + name], 150 if name == "SNZB-01M.png" else 512, picture=True)


def verify(files: dict[str, bytes], expected: str) -> None:
    """Check only distributable paths, including imports relative to each module."""
    check_pictures(files)
    for name, data in files.items():
        if name == "LICENSE":
            require(b"Apache License" in data, "license")
            continue
        if name == "hacs.json":
            continue
        relative = name.removeprefix(BASE)
        require(name.startswith(BASE) and bool(re.fullmatch(
            r"(?:(?:quirks/)?[a-z_][a-z0-9_]*\.py|services\.yaml|manifest\.json|translations/(?:en|zh-Hans|es)\.json"
            r"|www/devices/(?:[A-Za-z0-9_-]+\.png|NOTICE\.md|LICENSE|SHA256SUMS)"
            r"|brand/icon(?:@2x)?\.png|www/[a-z0-9-]+\.js|www/blueprints/[a-z0-9-]+\.yaml)",
            relative)), f"unexpected package path {name}")
        if name.endswith(".png"):
            continue
        text = data.decode()
        require(not re.search(
            r"(?i)-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:github_pat_|ghp_)[a-z0-9_]{20,}"
            r"|/home/[^/]+/|/root/|(?:[0-9a-f]{2}:){7}[0-9a-f]{2}\b"
            r"|\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b",
            text), f"check privacy of {name}")
        if name.endswith(".py"):
            compile(text, name, "exec")
        if name.endswith(".js"):
            for link in re.findall(r"""(?:from\s+|import\s*(?:\(\s*)?)["']([^"']+)["']""", text):
                require(link.startswith("./") and str(PurePosixPath(name).parent / link) in files,
                        f"missing module {name} -> {link}")
    for path in ["__init__.py", "config_flow.py", "membership.py", "attribute_validation.py",
                 "dashboard.py", "const.py", "services.yaml", "inching.py", "www/inching.js",
                 "bindings.py", "www/bindings.js", "www/join.js", "www/pairing-progress.js",
                 "www/removal.js",
                 "quirks/augment.py", "quirks/sensors.py", "quirks/switches.py", "quirks/metering.py",
                 "quirks/__init__.py", "quirks/snzb09p.py",
                 "quirks/snzb06p24.py", "www/dashboard.js", "www/scenes.js", "manifest.json",
                 "brand/icon.png", "brand/icon@2x.png"]:
        require(bool(files.get(BASE + path)), f"missing {path}")
    require("LICENSE" in files, "license missing")
    manifest = json.loads(files[BASE + "manifest.json"])
    hacs = json.loads(files["hacs.json"])
    require(manifest["version"] == expected and bool(re.fullmatch(r"\d+\.\d+\.\d+(?:b\d+)?", expected)),
            "candidate version")
    require(manifest["domain"] == DOMAIN and manifest["config_flow"] is True and
            manifest["dependencies"] == ["zha"] and
            manifest["after_dependencies"] == ["frontend", "http"] and
            not manifest.get("requirements"), "HA dependencies")
    require(manifest["categories"] == [
        "sensors", "buttons_remotes", "security_safety.alarm_systems"
    ], "Marketplace integration categories")
    require(hacs["homeassistant"] == "2026.12.2" and
            hacs["name"] == manifest["name"] == "Toolkit for SONOFF", "Marketplace metadata")
    require(manifest["documentation"] == REPO and manifest["issue_tracker"] == REPO + "/issues",
            "repository links")
    for lang in ("en", "zh-Hans", "es"):
        translation = json.loads(files[BASE + f"translations/{lang}.json"])
        config = translation["config"]
        action = translation["services"]["set_inching"]
        require(set(action["fields"]) == {"device_id", "mode", "enabled", "channel", "seconds"}
                and action["name"] and action["description"], f"inching translation {lang}")
        require(bool(config["abort"]["already_configured"]) and
                all(config["step"]["user"][k] for k in ("title", "description")), lang)
    for icon, size in (("icon", 256), ("icon@2x", 512)):
        check_png(files[BASE + f"brand/{icon}.png"], size)
    require({n for n in files if n.endswith(".yaml")} ==
            {BASE + f"www/blueprints/{name}-v1.yaml" for name in BLUEPRINTS} | {BASE + "services.yaml"}, "blueprint paths")


def check_readmes(english: str, chinese: str) -> None:
    """Check release documentation and the English text visible in Marketplace."""
    require(not re.search(r"[\u3400-\u9fff]", english), "Chinese text in English README")
    require("](readme-zh.md)" in english and "](README.md)" in chinese,
            "missing README language selector")
    require(english.count("\n## ") == chinese.count("\n## "), "README section count")
    minimum = json.loads((ROOT / "hacs.json").read_text())["homeassistant"]
    require(minimum in english and minimum in chinese, "README minimum HA version")
    for url in ("marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration",
                "config_flow_start/?domain=sonoff_toolkit"):
        target = "https://my.home-assistant.io/redirect/" + url
        require(target in english and target in chinese, url)
    # Both tables should link to the same evidence for each model.
    def evidence(text: str) -> dict[str, list[str]]:
        return {row.split("|")[1].strip(): re.findall(r"\]\((tests/[^)]+)\)", row)
                for row in text.splitlines() if row.startswith("| SNZ")}

    require(evidence(english) == evidence(chinese), "README model test links differ")
    start = "<!-- ha-marketplace:exclude-start -->"
    end = "<!-- ha-marketplace:exclude-end -->"
    summary = re.sub(f"{start}.*?{end}", "", english, flags=re.DOTALL)
    require("ha-marketplace:exclude-" not in summary, "unpaired Marketplace markers")
    for required in ("readme-zh.md", "docs/devices.md", "config_flow_start/", minimum,
                     "Zigbee2MQTT", "ZHA", "Matter", "SNZB-06P24", "SNZB-09P"):
        require(required in summary, f"missing from Marketplace: {required}")
    require("marketplace_repository/" not in summary and "](tests/" not in summary,
            "GitHub-only links in Marketplace")


def check_links() -> None:
    """Check local asset paths and both public user guides."""
    guides = [ROOT / "README.md", ROOT / "readme-zh.md"]
    check_readmes(*(page.read_text(encoding="utf-8") for page in guides))
    for page in [*guides, ROOT / "CONTRIBUTING.md", *(ROOT / "docs").glob("*.md")]:
        for target in re.findall(r'\]\(([^)]+)\)|src="([^"]+)"', page.read_text()):
            link = "".join(target).split("#", 1)[0]
            if link and not link.startswith("https://"):
                require((page.parent / link).exists(), f"broken local link in {page.name}: {link}")


def build(output: Path | None, version: str | None) -> None:
    names = check_output(["git", "ls-files", "-co", "--exclude-standard", "--", BASE,
                          "LICENSE", "hacs.json"], cwd=ROOT, text=True).splitlines()
    files = {}
    for name in names:
        path = ROOT / name
        require(not path.is_symlink() and path.resolve().is_relative_to(ROOT), name)
        files[name] = path.read_bytes()
    expected = version or json.loads(files[BASE + "manifest.json"])["version"]
    check_links()
    verify(files, expected)
    # One intentionally broken build must fail independently of the working tree.
    broken = files.copy()
    del broken[BASE + "brand/icon.png"]
    try:
        verify(broken, expected)
    except ValueError as err:
        require(str(err) == "missing brand/icon.png", str(err))
        print("Negative control rejected missing brand/icon.png")
    else:
        raise AssertionError("missing icon accepted")
    buf = BytesIO()
    with ZipFile(buf, "w") as package:
        for name in sorted(files):
            item = ZipInfo(name)
            item.external_attr = 0o100644 << 16
            package.writestr(item, files[name], compress_type=ZIP_DEFLATED)
    with ZipFile(buf) as package:
        extracted = {name: package.read(name) for name in package.namelist()}
        require(extracted == files and len(package.namelist()) == len(files), "archive mismatch")
        verify(extracted, expected)
    if output:
        output.write_bytes(buf.getvalue())
    print(f"Offline package {expected} OK, {len(files)} files")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--version", help="Require an exact manifest version")
    args = parser.parse_args()
    build(args.output, args.version)
