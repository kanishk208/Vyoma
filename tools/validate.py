"""Validate every Vyoma record against the JSON Schema, the controlled
vocabularies and the catalogs.

    python tools/validate.py                  # errors fail, warnings reported
    python tools/validate.py --strict         # warnings fail too
    python tools/validate.py --require-verified   # every record needs a second reviewer

Exit code 0 on success, 1 on failure. Used by CI on every pull request.
"""
from __future__ import annotations

import argparse
import datetime as dt
import re
import sys

from jsonschema import Draft202012Validator, FormatChecker

from common import ROOT, load_catalog, load_records, load_schema, load_vocab


class Report:
    def __init__(self):
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def err(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"{where}: {msg}")


def _num_strings(x: float) -> set[str]:
    s = {repr(float(x)), f"{x:g}"}
    if float(x).is_integer():
        s.add(str(int(x)))
    return s


def validate_all(require_verified: bool = False) -> tuple[Report, list[dict]]:
    rep = Report()
    schema = load_schema()
    vocab = load_vocab()
    objects, datasets = load_catalog()
    validator = Draft202012Validator(schema, format_checker=FormatChecker())

    # --- catalogs -----------------------------------------------------------
    for oid, o in objects.items():
        where = f"catalog/objects.yaml[{oid}]"
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", oid):
            rep.err(where, "object id must be lowercase slug")
        if not isinstance(o, dict) or "name" not in o:
            rep.err(where, "object needs a name")
            continue
        if o.get("kind") not in vocab["object_kinds"]:
            rep.err(where, f"unknown kind {o.get('kind')!r}")
        if o.get("kind") != "calibration-set" and not (o.get("resolve") or ("ra" in o and "dec" in o)):
            rep.err(where, "object needs `resolve` or explicit ra/dec")
    for did, d in datasets.items():
        where = f"catalog/datasets.yaml[{did}]"
        if not isinstance(d, dict) or "name" not in d:
            rep.err(where, "dataset needs a name")
            continue
        if d.get("kind") not in vocab["dataset_kinds"]:
            rep.err(where, f"unknown kind {d.get('kind')!r}")

    # --- records ------------------------------------------------------------
    records = []
    ids = {}
    for path, r in load_records():
        rel = path.relative_to(ROOT).as_posix()
        if not isinstance(r, dict):
            rep.err(rel, "file is not a mapping")
            continue
        for e in sorted(validator.iter_errors(r), key=lambda e: list(e.path)):
            loc = "/".join(str(p) for p in e.path) or "(root)"
            rep.err(rel, f"schema: {loc}: {e.message}")
        rid = r.get("id")
        if rid != path.stem:
            rep.err(rel, f"id {rid!r} must equal file name {path.stem!r}")
        if rid in ids:
            rep.err(rel, f"duplicate id, also in {ids[rid]}")
        ids[rid] = rel
        records.append(r)

        param = r.get("parameter")
        pv = vocab["parameters"].get(param)
        if pv is None:
            rep.err(rel, f"unknown parameter {param!r}")
        else:
            if r.get("unit") != pv["unit"]:
                rep.err(rel, f"unit must be canonical {pv['unit']!r} for {param} (convert on entry, keep original in as_reported)")
            lo, hi = pv["plausible"]
            v = r.get("value")
            if isinstance(v, (int, float)) and not (lo <= v <= hi):
                rep.warn(rel, f"value {v} outside plausible range {lo}-{hi} for {param}")
            if isinstance(rid, str) and not rid.startswith(param.lower() + "-"):
                rep.err(rel, f"id must start with '{param.lower()}-'")

        method, probe = r.get("method"), r.get("probe")
        if method not in vocab["methods"]:
            rep.err(rel, f"unknown method {method!r}")
        if probe not in vocab["probes"]:
            rep.err(rel, f"unknown probe {probe!r}")
        elif vocab["probes"][probe]["method"] != method:
            rep.err(rel, f"probe {probe!r} belongs to method {vocab['probes'][probe]['method']!r}, not {method!r}")
        if r.get("model") not in vocab["models"]:
            rep.err(rel, f"unknown model {r.get('model')!r}")
        for t in (r.get("priors") or {}).get("tags", []):
            if t not in vocab["prior_tags"]:
                rep.err(rel, f"unknown prior tag {t!r}")
        for t in r.get("atlas_derived", []):
            if t not in vocab["atlas_derived"]:
                rep.err(rel, f"unknown atlas_derived entry {t!r}")
        if r.get("atlas_derived") and not r.get("derivation_note"):
            rep.err(rel, "atlas_derived is set, so derivation_note must explain what was computed")
        if r.get("status") not in vocab["statuses"]:
            rep.err(rel, f"unknown status {r.get('status')!r}")

        for d in r.get("datasets", []):
            if d not in datasets:
                rep.err(rel, f"dataset {d!r} not in catalog/datasets.yaml")
        for key in ("calibrators", "sky_objects"):
            for o in r.get(key, []) or []:
                if o not in objects:
                    rep.err(rel, f"{key}: object {o!r} not in catalog/objects.yaml")

        # Audit trail: as_reported should contain the stored value unless derived.
        ar = (r.get("as_reported") or "").replace("−", "-")
        v = r.get("value")
        if isinstance(v, (int, float)) and "value" not in r.get("atlas_derived", []) and "unit" not in r.get("atlas_derived", []):
            if not any(s in ar for s in _num_strings(v)):
                rep.warn(rel, f"value {v} does not appear in as_reported {r.get('as_reported')!r}")
        if re.search(r"\(\s*sys", ar) and "errors" not in r.get("atlas_derived", []):
            rep.warn(rel, "as_reported has separate stat/sys errors; mark atlas_derived: [errors] if you combined them")
        el, eh = r.get("err_low"), r.get("err_high")
        if isinstance(el, (int, float)) and isinstance(eh, (int, float)) and el != eh and "symmetrized" in r.get("atlas_derived", []):
            rep.err(rel, "symmetrized errors must have err_low == err_high")

        # Review rules
        verified = r.get("verified_by") or []
        if r.get("entered_by") in verified:
            rep.err(rel, "the person who entered a record cannot be its verifier")
        if r.get("status") == "verified":
            if not verified:
                rep.err(rel, "status 'verified' requires at least one verified_by")
            if not r.get("date_verified"):
                rep.err(rel, "status 'verified' requires date_verified")
        elif require_verified and r.get("status") != "retracted":
            rep.err(rel, f"status is {r.get('status')!r}; release requires 'verified'")
        if r.get("status") == "draft":
            rep.warn(rel, "draft: not yet verified by a second reviewer")

        for k in ("date_entered", "date_verified"):
            if k in r:
                try:
                    dt.date.fromisoformat(str(r[k]))
                except ValueError:
                    rep.err(rel, f"{k} must be YYYY-MM-DD")

        fp = r.get("footprint")
        if fp and fp.get("type") == "circle" and not all(k in fp for k in ("ra", "dec", "radius_deg")):
            rep.err(rel, "circle footprint needs ra, dec, radius_deg")
        if fp and fp.get("type") == "moc" and not fp.get("url"):
            rep.err(rel, "moc footprint needs url")

    # cross-record checks
    for r in records:
        for s in r.get("supersedes", []) or []:
            if s not in ids:
                rep.err(ids.get(r.get("id"), "?"), f"supersedes unknown record {s!r}")
            elif s == r.get("id"):
                rep.err(ids[s], "record cannot supersede itself")
    return rep, records


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--strict", action="store_true", help="treat warnings (except draft status) as errors")
    ap.add_argument("--require-verified", action="store_true", help="every record must be verified")
    ap.add_argument("--quiet", action="store_true", help="hide draft warnings")
    a = ap.parse_args()
    rep, records = validate_all(require_verified=a.require_verified)
    warnings = rep.warnings
    if a.quiet:
        warnings = [w for w in warnings if "draft:" not in w]
    for w in warnings:
        print("WARN ", w)
    for e in rep.errors:
        print("ERROR", e)
    hard_warn = [w for w in rep.warnings if "draft:" not in w]
    drafts = sum(1 for r in records if r.get("status") == "draft")
    print(f"\n{len(records)} records, {drafts} draft, {len(rep.errors)} errors, {len(rep.warnings)} warnings")
    fail = bool(rep.errors) or (a.strict and bool(hard_warn))
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
