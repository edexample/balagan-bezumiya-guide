#!/usr/bin/env python3
"""Build a self-contained offline HTML from the versioned project files."""
from argparse import ArgumentParser
from pathlib import Path
import base64
import hashlib
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def load_text(*parts):
    return ROOT.joinpath(*parts).read_text(encoding="utf-8")


def asset_map(hosted=False, output=None, check=False):
    catalog = json.loads(load_text("assets", "catalog.json"))
    asset_root = (ROOT / "assets").resolve()
    data = {}
    for url, entry in catalog.items():
        path = (asset_root / entry["file"]).resolve()
        if asset_root not in path.parents:
            raise ValueError(f"Asset escapes its directory: {entry['file']}")
        image = path.read_bytes()
        if hashlib.sha256(image).hexdigest() != entry["sha256"]:
            raise ValueError(f"Asset checksum mismatch: {entry['file']}")
        mime = entry["mime"]
        if mime not in {"image/png", "image/webp", "image/jpeg", "image/svg+xml"}:
            raise ValueError(f"Unsupported image type: {mime}")
        if hosted:
            relative = "assets/" + entry["file"]
            dest = output.parent / relative
            if check:
                if not dest.exists() or dest.read_bytes() != image:
                    raise ValueError(f"Generated asset missing or stale: {relative}")
            elif not dest.exists() or dest.read_bytes() != image:
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(image)
            data[url] = "./" + relative
        else:
            data[url] = f"data:{mime};base64," + base64.b64encode(image).decode("ascii")
    return data


def safe_json_script(text):
    # Text in an HTML script element must never close the element prematurely.
    return re.sub(r"</", r"<\\/", text)


def build(hosted=False, output=None, check=False):
    html = load_text("src", "index.html")
    raw_data = load_text("data", "game.json")
    game = json.loads(raw_data)
    game["buildRules"] = json.loads(load_text("data", "build-rules.json"))
    raw_data = json.dumps(game, ensure_ascii=False, separators=(",", ":"))
    required = {"heroes", "souvenirs", "items", "materials", "rounds", "extraAffixes", "bosses"}
    if not required <= set(game):
        raise ValueError("Incomplete game database")
    if len({x["id"] for x in game["heroes"]}) != len(game["heroes"]):
        raise ValueError("Duplicate hero ID")
    if [r["n"] for r in game["rounds"]] != list(range(1, 16)):
        raise ValueError("Round sequence must be 1 through 15")
    if hosted:
        for filename in ("favicon.svg", "favicon.png"):
            source = ROOT / "assets" / "brand" / filename
            target = output.parent / filename
            if check:
                if not target.is_file() or target.read_bytes() != source.read_bytes():
                    raise ValueError(f"Generated favicon missing or stale: {filename}")
            elif not target.is_file() or target.read_bytes() != source.read_bytes():
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(source.read_bytes())
        html = html.replace("<title>", '<link rel="icon" type="image/png" sizes="64x64" href="./favicon.png"><link rel="icon" type="image/svg+xml" sizes="any" href="./favicon.svg"><title>', 1)
        html = html.replace("img-src data:;", "img-src 'self' data:;")
        html = html.replace("Данные и изображения встроены в файл; соединение с интернетом не требуется.", "Игровая база включена в гайд. Для полностью автономного использования скачайте HTML в разделе сохранений.")
    values = {
        "__STYLES__": load_text("src", "app.css"),
        "__SCRIPT__": load_text("src", "build-planner.js") + "\n" + load_text("src", "skill-planner.js") + "\n" + load_text("src", "app.js"),
        "__DATA__": safe_json_script(raw_data),
        "__ASSETS__": safe_json_script(json.dumps(asset_map(hosted, output, check), separators=(",", ":"))),
    }
    for placeholder in values:
        if html.count(placeholder) != 1:
            raise ValueError(f"Expected exactly one placeholder: {placeholder}")
    # One-pass substitution, so game data cannot be interpreted as a template.
    return re.sub(r"__(?:STYLES|SCRIPT|DATA|ASSETS)__", lambda m: values[m.group()], html)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Build a standalone offline HTML at this path")
    parser.add_argument("--check", action="store_true", help="Verify the existing output is up to date")
    args = parser.parse_args()
    targets = [(False, args.output.resolve())] if args.output else [
        (True, ROOT / "docs/index.html"),
        (False, ROOT / "docs/offline.html"),
    ]
    for hosted, dest in targets:
        result = build(hosted, dest, args.check).encode("utf-8")
        if args.check:
            if not dest.exists() or dest.read_bytes() != result:
                print(f"Generated file is missing or stale: {dest}", file=sys.stderr)
                return 1
            print(f"Up to date: {dest.name} ({len(result):,} bytes)")
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(result)
            print(f"Built {dest.name} ({len(result):,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
