# Contributing to Vyoma

Thank you for helping. One wrong value costs the atlas its credibility, so every record follows the same path:
**enter → validate → second-person review**.

## Add a measurement

1. Copy `records/TEMPLATE.yaml.example` to `records/<parameter>/<id>.yaml`.
   The id is `<parameter>-<year>-<first-author>-<label>`, lowercase, e.g. `h0-2022-riess-shoes`. It must match the file name.
2. Fill every required field (below). Use only terms from `schema/vocab.yaml` for controlled fields.
   If a term is missing, add it to the vocabulary in the same pull request and explain why.
3. Add any new objects to `catalog/objects.yaml` (with a `resolve` name that the
   [Sesame resolver](https://cds.unistra.fr/cgi-bin/Sesame) understands) and any new datasets to `catalog/datasets.yaml`.
4. Run `python tools/validate.py` and `python tools/build.py`. Read the build's audit output: if your value is
   not in the arXiv abstract, give the exact table or equation in `source_location`.
5. Open a pull request. Leave `status: draft` and `verified_by: []`.

## Verify a measurement

Pick any draft you did not enter. Open the paper (not the abstract alone) and check:

- `value`, `err_low`, `err_high` match the paper, in the canonical unit;
- `as_reported` is the paper's exact wording and `source_location` points to it;
- `model` and `priors` describe what the paper assumed, not what a later paper assumed;
- `datasets` and `calibrators` list everything the result depends on (this drives the independence graph);
- if errors were combined, `atlas_derived: [errors]` and `derivation_note` say how;
- `supersedes` points to the team's earlier result if this one replaces it.

Then set `verified_by: [your name]`, `date_verified: YYYY-MM-DD`, `status: verified`, and open a pull request.

## Fields

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Stable slug; never change it after merge |
| `short_name` | no | Plot label, ≤ 40 characters |
| `parameter` | yes | `H0`, `S8`, `sigma8`, `Omega_m`, `w0`, `wa` |
| `value`, `err_low`, `err_high` | yes | 68% interval; asymmetric allowed |
| `unit` | yes | Must equal the parameter's canonical unit |
| `as_reported` | yes | Exact wording from the paper |
| `source_location` | no | `abstract`, `Table 3`, `Eq. 12` |
| `atlas_derived`, `derivation_note` | if derived | `value`, `errors`, `symmetrized`, `unit` |
| `method`, `probe` | yes | Controlled lists; probe must belong to method |
| `datasets` | yes | Ids from `catalog/datasets.yaml` |
| `calibrators` | no | Object ids from `catalog/objects.yaml` |
| `model` | yes | `model-independent`, `lcdm`, `wcdm`, `w0wacdm` |
| `priors` | yes | `tags` (controlled) plus optional `text` |
| `redshift_range` | no | `[z_min, z_max]` |
| `paper` | yes | `arxiv` required; `doi`, `bibcode`, `refereed` optional |
| `sky_objects` | no | Object ids shown as the result's sky layer |
| `footprint` | no | `{type: allsky}`, `{type: circle, ra, dec, radius_deg}` or `{type: moc, url}`; optional `survey` key to switch to |
| `supersedes` | no | Ids of earlier records this replaces |
| `notes` | no | Free text |
| `entered_by`, `verified_by`, `date_entered`, `date_verified`, `status` | yes | Review trail |

## Conventions

- **Units:** convert to the canonical unit on entry (e.g. `h = 0.674` → `H0 = 67.4`), list `unit` in `atlas_derived`.
- **Models:** never convert a value from one model to another. If a paper gives both ΛCDM and w₀wₐCDM values, make two records.
- **Several values in one paper:** enter the one the authors call their baseline. Add others as separate records only if they use a different model or dataset combination.
- **Preprints:** allowed, with `refereed` omitted or `false`. Update when the refereed version appears.
