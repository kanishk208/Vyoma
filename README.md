# Vyoma

**A free, open atlas where the night sky is the catalog of cosmology results.**

Vyoma (Sanskrit: व्योम, "sky") lets you drag across the sky, zoom into real survey images, and click an object
to see its archive data and every published cosmology measurement that depends on it. Under the sky view
is a structured database of results. Each measurement is stored with its units, method, datasets,
assumptions and source paper, converted to common conventions, so you can filter and plot them in seconds.

Version 1 covers the **Hubble constant (H₀)**. S₈ and dark energy (w₀, wₐ) come next.

> **Status: preview.** The 38 seed records are drafts. Their values were checked automatically against the
> arXiv abstracts, but none has had the required second-person review yet. See [Verification](#verification).

## Views

| View | What it does |
| --- | --- |
| **Sky** | Aladin Lite v3 sky with DSS2, Pan-STARRS, Legacy Surveys, Euclid Q1, 2MASS, Planck and more. Search by name or coordinates. Click any marked object for a cutout, SIMBAD type and redshift, archive links and the list of results that use it. Turn on a result's layer to see its anchors and sample objects. "Identify on click" queries SIMBAD anywhere on the sky. |
| **Results** | Whisker plot of every H₀ value, filterable by method, model, year and status, with reference bands (Planck 2018 and SH0ES 2022 by default). Table, CSV / JSON / BibTeX export. |
| **Record** | One page per measurement: value, the paper's exact wording, conventions, priors, datasets, calibrators, paper metadata, audit trail, tension against reference results, and every result it shares data with. |
| **Shared data** | Network of results joined through the datasets and calibrators they share, so you can see which results are truly independent. |
| **Tension** | Pick two results and get the Gaussian tension, a plot of both, and a list of caveats: different models, shared data, derived errors, superseded or unverified records. |

Everything is linked. "Show on sky" on a record turns on its layer. "Used in" on an object opens those results.
Every view's state is in the URL, so any view can be shared as a link.

## Repository layout

```
schema/
  measurement.schema.json   JSON Schema for one record
  vocab.yaml                controlled lists: parameters + canonical units, methods, probes, models, prior tags
records/h0/*.yaml           one file per measurement (the database)
records/TEMPLATE.yaml.example
catalog/
  objects.yaml              sky objects referenced by records (resolved through CDS Sesame)
  datasets.yaml             datasets referenced by records
cache/                      resolver and arXiv responses, committed so builds are reproducible
tools/
  validate.py               schema + vocabulary + cross-reference + review-rule checks
  build.py                  validate → resolve objects → fetch arXiv metadata → audit → write site/data/vyoma.json
site/                       static website (no build step, no server)
  index.html, css/, js/, data/vyoma.json
.github/workflows/site.yml  validate on every PR; build and deploy to GitHub Pages on main
```

## Run it locally

```sh
pip install -r requirements.txt
python tools/validate.py          # check records
python tools/build.py             # rebuild site/data/vyoma.json (use --offline to rely on cache/ only)
python -m http.server -d site 8765
# open http://localhost:8765
```

The site needs to be served over HTTP (not opened as a file) because it loads ES modules and the JSON bundle.
The sky images, Aladin Lite, D3 and SIMBAD lookups stream from public servers, so the sky view needs an internet connection.

## Data model

Every measurement is one YAML file. The key rules:

- **One canonical unit per parameter** (H₀ in km/s/Mpc). Convert `h` or Mpc/h values on entry and keep the paper's
  exact wording in `as_reported`.
- **Never convert across models.** ΛCDM and w₀wₐCDM values stay separate; the tension calculator warns when they are compared.
- **Label anything Vyoma computed.** If you combine stat and sys errors in quadrature, list `errors` in `atlas_derived`
  and explain in `derivation_note`.
- **`calibrators` and `datasets` drive the shared-data graph**: list every anchor and dataset the result depends on.
- **`sky_objects` and `footprint` drive the sky layer.**

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full field list and the review process.

## Verification

1. A contributor adds a record by pull request with `status: draft`.
2. CI runs `tools/validate.py`. It checks the schema, controlled vocabularies, references to objects and datasets,
   canonical units, that `as_reported` contains the value, and that combined errors are labelled.
3. `tools/build.py` fetches the arXiv abstract and flags records whose value or error bars do not appear in it.
4. A **second person** checks the value against the paper, adds their name to `verified_by`, sets
   `date_verified` and `status: verified`. The validator refuses a record verified by the person who entered it.

`python tools/validate.py --require-verified` fails unless every record is verified; use it as the release gate.

Records the build currently flags (value not in the abstract; check the paper body): `h0-2013-hinshaw-wmap9`,
`h0-2021-alam-eboss`, `h0-2025-desi-dr2-bao`.

## Deploy

Push to GitHub and enable Pages with "GitHub Actions" as the source. The workflow validates, builds and publishes `site/`.
Then set `REPO_URL` in `site/js/config.js` so "Report a correction" links point at your issue tracker.

## Credits and licences

- Sky viewer: [Aladin Lite v3](https://aladin.cds.unistra.fr/AladinLite/) (CDS). Image surveys from the CDS HiPS network; each survey's credit is shown in the sky view.
- Euclid Q1 images: ESA/Euclid/Euclid Consortium/NASA, Q1-2025, CC BY-NC 3.0 IGO. Vyoma is free and non-commercial.
- Object data: SIMBAD, NED and VizieR through the Sesame resolver. Paper metadata: arXiv API.
- Seed cross-check: the 88-measurement H₀ compilation, [arXiv:2601.00650](https://arxiv.org/abs/2601.00650).
- Code: MIT ([LICENSE](LICENSE)). Records and catalogs: CC BY 4.0 ([LICENSE-DATA](LICENSE-DATA)).
