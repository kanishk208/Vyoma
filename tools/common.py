"""Shared helpers for Vyoma tools: paths and loaders."""
from __future__ import annotations

import json
import pathlib

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA_DIR = ROOT / "schema"
RECORDS_DIR = ROOT / "records"
CATALOG_DIR = ROOT / "catalog"
CACHE_DIR = ROOT / "cache"
SITE_DATA = ROOT / "site" / "data"


def load_yaml(path: pathlib.Path):
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def load_json(path: pathlib.Path, default=None):
    if not path.exists():
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(path: pathlib.Path, data, indent: int | None = 2):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=indent, sort_keys=False)
        f.write("\n")


def load_vocab():
    return load_yaml(SCHEMA_DIR / "vocab.yaml")


def load_schema():
    return load_json(SCHEMA_DIR / "measurement.schema.json")


def load_catalog():
    objects = load_yaml(CATALOG_DIR / "objects.yaml") or {}
    datasets = load_yaml(CATALOG_DIR / "datasets.yaml") or {}
    return objects, datasets


def record_files():
    return sorted(RECORDS_DIR.rglob("*.yaml"))


def load_records():
    """Return list of (path, record_dict)."""
    return [(p, load_yaml(p)) for p in record_files()]
