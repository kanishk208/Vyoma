"""Build the static data bundle the website reads.

    python tools/build.py            # validate, resolve objects, fetch paper metadata, write site/data/vyoma.json
    python tools/build.py --offline  # use caches only (no network)
    python tools/build.py --refresh  # ignore caches and re-query archives

Steps
  1. Validate all records (abort on errors).
  2. Resolve catalog objects through CDS Sesame (SIMBAD, then NED, then VizieR).
     Results are cached in cache/objects.json so builds are reproducible.
  3. Fetch paper metadata (title, authors, DOI, journal, abstract) from the arXiv API.
     Cached in cache/papers.json.
  4. Audit: does the stored value (and its errors) appear in the paper's abstract?
  5. Derive links: which results share datasets, calibrators or objects; which
     results superseded which; which results use each object and dataset.
  6. Write site/data/vyoma.json.
"""
from __future__ import annotations

import argparse
import datetime as dt
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from itertools import combinations

from common import CACHE_DIR, SITE_DATA, load_catalog, load_json, load_vocab, save_json
from validate import validate_all

UA = "vyoma-build/0.1 (cosmology results atlas; static site builder)"
SESAME = "https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?"
ARXIV = "https://export.arxiv.org/api/query?"
C_KMS = 299792.458


def http_get(url: str, timeout: int = 30) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


# --- object resolution ------------------------------------------------------
def resolve_sesame(name: str) -> dict | None:
    xml = http_get(SESAME + urllib.parse.quote(name))
    root = ET.fromstring(xml)
    for res in root.iter("Resolver"):
        ra, dec = res.findtext("jradeg"), res.findtext("jdedeg")
        if ra is None or dec is None:
            continue
        out = {
            "ra": round(float(ra), 6),
            "dec": round(float(dec), 6),
            "otype": res.findtext("otype"),
            "morph": res.findtext("MType"),
            "main_id": res.findtext("oname"),
            "resolver": (res.get("name") or "").split("=")[-1].split(" ")[0],
        }
        z = res.find("z")
        vel = res.find("Vel")
        if z is not None and z.findtext("v"):
            out["z"] = float(z.findtext("v"))
        elif vel is not None and vel.findtext("v"):
            out["z"] = round(float(vel.findtext("v")) / C_KMS, 6)
        return out
    return None


def resolve_objects(objects: dict, offline: bool, refresh: bool) -> dict:
    cache_path = CACHE_DIR / "objects.json"
    cache = {} if refresh else load_json(cache_path, {})
    out = {}
    failed = []
    for oid, o in objects.items():
        entry = {"id": oid, **{k: v for k, v in o.items() if k != "resolve"}}
        if "ra" in o and "dec" in o:
            entry["position_source"] = "catalog override"
        elif o.get("kind") == "calibration-set":
            pass
        else:
            key = o["resolve"]
            hit = cache.get(key)
            if hit is None and not offline:
                try:
                    hit = resolve_sesame(key)
                    time.sleep(0.2)
                except Exception as e:  # network or parse error
                    print(f"  ! Sesame failed for {key!r}: {e}", file=sys.stderr)
                    hit = None
                if hit:
                    cache[key] = hit
            if hit:
                entry.update({k: v for k, v in hit.items() if v is not None})
                entry["position_source"] = f"Sesame ({hit.get('resolver', '?')})"
            else:
                failed.append(oid)
        out[oid] = entry
    save_json(cache_path, cache)
    if failed:
        print(f"  ! unresolved objects (no sky marker): {', '.join(failed)}", file=sys.stderr)
    return out


# --- papers ---------------------------------------------------------------------
NS = {"a": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}


def fetch_arxiv(ids: list[str]) -> dict:
    url = ARXIV + urllib.parse.urlencode({"id_list": ",".join(ids), "max_results": len(ids)})
    root = ET.fromstring(http_get(url, timeout=60))
    out = {}
    for e in root.findall("a:entry", NS):
        abs_id = e.findtext("a:id", default="", namespaces=NS)
        m = re.search(r"abs/(.+?)(v\d+)?$", abs_id)
        if not m:
            continue
        aid = m.group(1)
        clean = lambda s: re.sub(r"\s+", " ", (s or "")).strip()
        out[aid] = {
            "title": clean(e.findtext("a:title", namespaces=NS)),
            "authors": [clean(a.findtext("a:name", namespaces=NS)) for a in e.findall("a:author", NS)],
            "published": (e.findtext("a:published", namespaces=NS) or "")[:10],
            "doi": e.findtext("arxiv:doi", namespaces=NS),
            "journal_ref": clean(e.findtext("arxiv:journal_ref", namespaces=NS)) or None,
            "abstract": clean(e.findtext("a:summary", namespaces=NS)),
        }
    return out


def paper_metadata(arxiv_ids: set[str], offline: bool, refresh: bool) -> dict:
    cache_path = CACHE_DIR / "papers.json"
    cache = {} if refresh else load_json(cache_path, {})
    missing = sorted(i for i in arxiv_ids if i not in cache)
    if missing and not offline:
        for i in range(0, len(missing), 50):
            for attempt in range(4):
                try:
                    cache.update(fetch_arxiv(missing[i:i + 50]))
                    break
                except Exception as e:  # 429/503 from arXiv: back off and retry
                    wait = 10 * 2 ** attempt
                    print(f"  ! arXiv fetch failed ({e}); retrying in {wait}s", file=sys.stderr)
                    time.sleep(wait)
            time.sleep(3)  # arXiv API etiquette
    save_json(cache_path, cache)
    still = sorted(i for i in arxiv_ids if i not in cache)
    if still:
        print(f"  ! no arXiv metadata for: {', '.join(still)}", file=sys.stderr)
    return cache


# --- audit ------------------------------------------------------------------------
def _normalize_abstract(s: str) -> str:
    s = s.replace("\\pm", "±").replace("$", "").replace("{", "").replace("}", "")
    s = s.replace("\\,", " ").replace("~", " ").replace("−", "-")
    return re.sub(r"\s+", " ", s)


def _num_variants(x: float) -> list[str]:
    v = {f"{x:g}", repr(float(x))}
    if float(x).is_integer():
        v.add(str(int(x)))
    return sorted(v, key=len, reverse=True)


def _contains_number(text: str, x: float) -> bool:
    for s in _num_variants(x):
        if re.search(r"(?<![\d.])" + re.escape(s) + r"(?![\d])", text):
            return True
    return False


def audit_record(r: dict, paper: dict | None) -> dict:
    if not paper or not paper.get("abstract"):
        return {"abstract_available": False}
    text = _normalize_abstract(paper["abstract"])
    found_value = _contains_number(text, r["value"])
    derived_err = "errors" in r.get("atlas_derived", [])
    errs = {r["err_low"], r["err_high"]}
    found_errs = all(_contains_number(text, e) for e in errs) if not derived_err else None
    return {
        "abstract_available": True,
        "value_in_abstract": found_value,
        "errors_in_abstract": found_errs,
    }


# --- assembly ------------------------------------------------------------------
def first_author_surname(authors: list[str]) -> str | None:
    if not authors:
        return None
    a = authors[0]
    if "collaboration" in a.lower():
        return a
    parts = a.split()
    if len(parts) >= 3 and parts[-2].lower() in {"de", "van", "von", "da", "di", "del", "der", "le"}:
        return " ".join(parts[-2:])
    return parts[-1]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args()

    print("1/6 validating records")
    rep, records = validate_all()
    if rep.errors:
        for e in rep.errors:
            print("ERROR", e, file=sys.stderr)
        sys.exit("validation failed; fix errors before building")

    vocab = load_vocab()
    objects_cat, datasets_cat = load_catalog()

    print("2/6 resolving objects")
    objects = resolve_objects(objects_cat, a.offline, a.refresh)

    print("3/6 fetching paper metadata")
    papers = paper_metadata({r["paper"]["arxiv"] for r in records}, a.offline, a.refresh)

    print("4/6 auditing values against abstracts")
    out_records = []
    for r in records:
        r = dict(r)
        meta = papers.get(r["paper"]["arxiv"], {})
        paper = dict(r["paper"])
        for k in ("title", "authors", "published", "journal_ref"):
            if meta.get(k):
                paper[k] = meta[k]
        if not paper.get("doi") and meta.get("doi"):
            paper["doi"] = meta["doi"]
        paper["first_author"] = first_author_surname(meta.get("authors", []))
        paper["n_authors"] = len(meta.get("authors", []))
        paper["year"] = int(r["id"].split("-")[1])
        paper["abstract"] = meta.get("abstract")
        r["paper"] = paper
        r["audit"] = audit_record(r, meta)
        r["calibrators"] = r.get("calibrators") or []
        r["sky_objects"] = r.get("sky_objects") or []
        r["supersedes"] = r.get("supersedes") or []
        r["atlas_derived"] = r.get("atlas_derived") or []
        r["year"] = paper["year"]
        out_records.append(r)

    print("5/6 deriving links")
    by_id = {r["id"]: r for r in out_records}
    for r in out_records:
        r["superseded_by"] = []
    for r in out_records:
        for s in r["supersedes"]:
            by_id[s]["superseded_by"].append(r["id"])

    def resources(r):
        res = {f"ds:{d}": "dataset" for d in r["datasets"]}
        res.update({f"obj:{o}": "calibrator" for o in r["calibrators"]})
        for o in r["sky_objects"]:
            res.setdefault(f"obj:{o}", "object")
        return res

    res_of = {r["id"]: resources(r) for r in out_records}
    for r in out_records:
        r["shared_with"] = {}
    for x, y in combinations(out_records, 2):
        common = sorted(set(res_of[x["id"]]) & set(res_of[y["id"]]))
        if common:
            x["shared_with"][y["id"]] = common
            y["shared_with"][x["id"]] = common

    links = [
        {"record": rid, "resource": res, "kind": kind}
        for rid, rs in res_of.items() for res, kind in rs.items()
    ]

    used_in = defaultdict(list)
    for rid, rs in res_of.items():
        for res, kind in rs.items():
            used_in[res].append({"record": rid, "as": kind})
    for oid, o in objects.items():
        o["used_in"] = used_in.get(f"obj:{oid}", [])
    datasets = {}
    for did, d in datasets_cat.items():
        datasets[did] = {"id": did, **d, "used_in": used_in.get(f"ds:{did}", [])}

    print("6/6 writing site/data/vyoma.json")
    bundle = {
        "name": "Vyoma",
        "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "counts": {
            "records": len(out_records),
            "verified": sum(1 for r in out_records if r["status"] == "verified"),
            "objects": len(objects),
            "datasets": len(datasets),
        },
        "vocab": vocab,
        "records": sorted(out_records, key=lambda r: (r["parameter"], r["year"], r["id"])),
        "objects": objects,
        "datasets": datasets,
        "links": links,
    }
    save_json(SITE_DATA / "vyoma.json", bundle, indent=None)

    n_unver = sum(1 for r in out_records if r["status"] != "verified")
    missing_val = [r["id"] for r in out_records if r["audit"].get("value_in_abstract") is False]
    print(f"\nbuilt {len(out_records)} records ({n_unver} unverified), {len(objects)} objects, {len(datasets)} datasets")
    if missing_val:
        print("value not found in abstract (check the paper body):")
        for i in missing_val:
            print("   -", i)


if __name__ == "__main__":
    main()
