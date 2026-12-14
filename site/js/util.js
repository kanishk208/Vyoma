// Shared helpers: formatting, colors, routing, statistics, exports, motion.

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Method colors: dark-mode categorical slots in fixed order (validated palette).
// Color follows the method, never its rank or the filter state.
export const METHOD_ORDER = ["distance-ladder", "megamaser", "time-delay-lensing", "gw-siren", "cmb", "bao"];
const SLOTS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
export const methodColor = (m) => SLOTS[METHOD_ORDER.indexOf(m)] ?? "#9c9c9c";

// Common decimals for value and errors (73.3 ± 4 reads 73.3 ± 4.0).
const decimals = (x) => (String(+(+x).toFixed(4)).split(".")[1] || "").length;
export function parts(r) {
  const d = Math.max(decimals(r.value), decimals(r.err_low), decimals(r.err_high));
  const [v, hi, lo] = [r.value, r.err_high, r.err_low].map((x) => (+x).toFixed(d));
  return { v, hi, lo, sym: r.err_low === r.err_high, d };
}
export function fmtValue(r, { unit = false } = {}) {
  const u = unit && r.unit && r.unit !== "dimensionless" ? ` ${r.unit}` : "";
  const p = parts(r);
  return p.sym ? `${p.v} ± ${p.lo}${u}` : `${p.v} +${p.hi} −${p.lo}${u}`;
}
export function fmtErr(r) {
  const p = parts(r);
  return p.sym ? `± ${p.lo}` : `+${p.hi} / −${p.lo}`;
}

export function authorLabel(r) {
  const fa = r.paper?.first_author || "";
  if (!fa) return `${r.year}`;
  if (/collaboration/i.test(fa)) return `${fa.replace(/^The /, "")}, ${r.year}`;
  return `${fa}${r.paper.n_authors > 1 ? " et al." : ""}, ${r.year}`;
}
export const label = (r) => r.short_name || r.id;

export function texToText(s) {
  return String(s ?? "")
    .replace(/\\pm/g, "±")
    .replace(/\^\{?\s*-1\s*\}?/g, "⁻¹")
    .replace(/\\(mathrm|rm|text|it)\{([^}]*)\}/g, "$2")
    .replace(/\\,|\\ |~/g, " ")
    .replace(/\\Lambda/g, "Λ").replace(/\\sigma/g, "σ").replace(/\\Omega/g, "Ω").replace(/\\alpha/g, "α")
    .replace(/\$/g, "").replace(/[{}]/g, "").replace(/\\/g, "")
    .replace(/\s+/g, " ").trim();
}

// Plain-English SIMBAD object types (the common ones).
const OTYPES = {
  G: "Galaxy", GiG: "Galaxy in a group", GiC: "Galaxy in a cluster", GiP: "Galaxy in a pair", IG: "Interacting galaxies",
  Sy1: "Seyfert galaxy", Sy2: "Seyfert galaxy", SyG: "Seyfert galaxy", AGN: "Active galaxy", LIN: "LINER galaxy",
  SBG: "Starburst galaxy", bCG: "Blue compact galaxy", rG: "Radio galaxy", EmG: "Emission-line galaxy", H2G: "HII galaxy",
  QSO: "Quasar", LeQ: "Gravitationally lensed quasar", gLe: "Gravitational lens", LeG: "Lensed galaxy", LeI: "Lensed image",
  ClG: "Galaxy cluster", GrG: "Group of galaxies", SN: "Supernova", "SN*": "Supernova", GWE: "Gravitational-wave event",
  "*": "Star", Star: "Star", PoG: "Part of a galaxy", "Cl*": "Star cluster", Neb: "Nebula", Rad: "Radio source", X: "X-ray source",
};
export const plainType = (o) => OTYPES[o] || (o ? o : "Object");

// ---- routing ----------------------------------------------------------------------
export function parseHash() {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  const parts = (path || "sky").split("/").map(decodeURIComponent);
  return { view: parts[0] || "sky", arg: parts[1], params: Object.fromEntries(new URLSearchParams(qs || "")) };
}
export function href(view, arg, params) {
  let s = `#/${view}`;
  if (arg) s += `/${encodeURIComponent(arg)}`;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== "") q.set(k, v);
  const qs = q.toString();
  return qs ? `${s}?${qs}` : s;
}
export const go = (view, arg, params) => { location.hash = href(view, arg, params); };
export const replaceParams = (view, arg, params) => history.replaceState(null, "", href(view, arg, params));

// ---- statistics ---------------------------------------------------------------------
export function tension(a, b) {
  const diff = a.value - b.value;
  const sa = diff >= 0 ? a.err_low : a.err_high;
  const sb = diff >= 0 ? b.err_high : b.err_low;
  const sigma = Math.hypot(sa, sb);
  return { diff, sigma, n: Math.abs(diff) / sigma };
}
export const sharedBetween = (a, b) => (a.shared_with || {})[b.id] || [];
export function resourceName(DATA, res) {
  const [kind, id] = res.split(":");
  return kind === "ds" ? DATA.datasets[id]?.name || id : DATA.objects[id]?.name || id;
}

// Plain-language caveats for comparing two results.
export function comparisonWarnings(DATA, a, b) {
  const W = [];
  const M = DATA.vocab.models;
  if (a.parameter !== b.parameter) W.push({ level: "serious", kind: "Parameter", text: `These measure different quantities and cannot be compared.` });
  if (a.model !== b.model)
    W.push({ level: "serious", kind: "Model", text: `${label(a)} assumes ${M[a.model]?.label}; ${label(b)} is ${M[b.model]?.label.toLowerCase() === "model-independent" ? "model-independent" : `${M[b.model]?.label}`}. Part of the gap may come from that assumption rather than the data.` });
  const shared = sharedBetween(a, b);
  if (shared.length)
    W.push({ level: "serious", kind: "Shared data", text: `Both rely on ${listJoin(shared.map((s) => resourceName(DATA, s)))}. They are not independent, so this number is only a rough guide.` });
  for (const r of [a, b]) {
    if (r.superseded_by?.length) W.push({ level: "note", kind: "Updated", text: `${label(r)} was later updated by ${listJoin(r.superseded_by.map((i) => label(DATA.byId[i])))}.` });
  }
  const unver = [a, b].filter((r) => r.status !== "verified");
  if (unver.length) W.push({ level: "note", kind: "Review", text: `${listJoin(unver.map(label))} ${unver.length > 1 ? "have" : "has"} not yet been checked against the paper by a second reviewer.` });
  return W;
}
export const listJoin = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// ---- exports ----------------------------------------------------------------------------
export function download(filename, text, mime = "text/plain") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
const CSV_COLS = ["id", "parameter", "value", "err_low", "err_high", "unit", "method", "probe", "model",
  "datasets", "calibrators", "priors", "year", "arxiv", "doi", "status", "atlas_derived", "superseded_by", "as_reported"];
function csvCell(v) {
  const s = Array.isArray(v) ? v.join("; ") : String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCSV(records) {
  const rows = records.map((r) => ({ ...r, arxiv: r.paper?.arxiv ? `arXiv:${r.paper.arxiv}` : "", doi: r.paper?.doi || "", priors: (r.priors?.tags || []).join("; ") }));
  return [CSV_COLS.join(","), ...rows.map((r) => CSV_COLS.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}
export function toJSON(records) {
  const clean = records.map(({ shared_with, layer_objects, paper, ...r }) => ({ ...r, paper: { ...paper, abstract: undefined } }));
  return JSON.stringify({ source: "Vyoma cosmology results atlas", exported: new Date().toISOString(), records: clean }, null, 2);
}
export function toBibTeX(records) {
  const seen = new Set(), out = [];
  for (const r of records) {
    const p = r.paper || {};
    if (!p.arxiv || seen.has(p.arxiv)) continue;
    seen.add(p.arxiv);
    const fa = (p.first_author || "anon").replace(/[^A-Za-z]/g, "");
    const key = `${fa}${r.year}_${p.arxiv.replace(/[^0-9]/g, "").slice(-5)}`;
    const authors = (p.authors || []).slice(0, 10).join(" and ") + ((p.authors || []).length > 10 ? " and others" : "");
    const f = [`  author        = {${authors}}`, `  title         = {{${p.title || ""}}}`, `  year          = {${r.year}}`,
      `  eprint        = {${p.arxiv}}`, `  archivePrefix = {arXiv}`];
    if (p.doi) f.push(`  doi           = {${p.doi}}`);
    if (p.journal_ref) f.push(`  note          = {${p.journal_ref}}`);
    out.push(`@article{${key},\n${f.join(",\n")}\n}`);
  }
  return out.join("\n\n") + "\n";
}
export function exportLinks(getRecords, base = "vyoma") {
  const wrap = document.createElement("div");
  wrap.className = "export";
  wrap.innerHTML = `<span class="lbl">Download</span><button data-f="csv">CSV</button><button data-f="json">JSON</button><button data-f="bib">BibTeX</button>`;
  wrap.addEventListener("click", (e) => {
    const f = e.target.dataset?.f;
    const recs = getRecords();
    if (f === "csv") download(`${base}.csv`, toCSV(recs), "text/csv");
    if (f === "json") download(`${base}.json`, toJSON(recs), "application/json");
    if (f === "bib") download(`${base}.bib`, toBibTeX(recs), "application/x-bibtex");
  });
  return wrap;
}

// ---- tooltip -----------------------------------------------------------------------------
let tip;
export function showTip(html, ev) {
  if (!tip) { tip = document.createElement("div"); tip.className = "tooltip"; document.body.appendChild(tip); }
  if (tip.dataset.h !== html) { tip.innerHTML = html; tip.dataset.h = html; }
  tip.hidden = false;
  const pad = 18, w = tip.offsetWidth, h = tip.offsetHeight;
  let x = ev.clientX + pad, y = ev.clientY + pad;
  if (x + w > innerWidth - 10) x = ev.clientX - w - pad;
  if (y + h > innerHeight - 10) y = ev.clientY - h - pad;
  tip.style.left = `${Math.max(10, x)}px`;
  tip.style.top = `${Math.max(10, y)}px`;
}
export function hideTip() { if (tip) { tip.hidden = true; tip.dataset.h = ""; } }
export function recordTip(DATA, r) {
  const V = DATA.vocab;
  return `<div class="tt-name">${esc(label(r))}</div>
    <div class="tt-val">${esc(fmtValue(r, { unit: true }))}</div>
    <div class="tt-sub">${esc(V.probes[r.probe]?.label)}</div>
    <div class="tt-foot">${esc(authorLabel(r))}${r.superseded_by?.length ? " · since updated" : ""}</div>`;
}

// ---- motion -------------------------------------------------------------------------------
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Stagger .reveal children in document order; below-the-fold ones reveal on scroll.
export function reveal(root) {
  const els = [...root.querySelectorAll(".reveal")];
  let i = 0;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.style.setProperty("--i", e.target.dataset.i ?? 0);
      e.target.classList.add("in");
      io.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -6% 0px" });
  for (const el of els) {
    const r = el.getBoundingClientRect();
    el.dataset.i = r.top < innerHeight ? i++ : 0;
    io.observe(el);
  }
}

export function countUp(el, to, decimalsN = 1, dur = 1400, suffix = "") {
  if (reducedMotion()) { el.textContent = to.toFixed(decimalsN) + suffix; return; }
  const t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 4);
  (function f(now) {
    const t = Math.min(1, (now - t0) / dur);
    el.textContent = (to * ease(t)).toFixed(decimalsN) + suffix;
    if (t < 1) requestAnimationFrame(f);
  })(t0);
}

export function footer(DATA) {
  const n = DATA.records.filter((r) => r.status !== "verified").length;
  return `<footer class="foot">
    <span>Vyoma · an open atlas of cosmology results</span>
    <span>${n ? `<a class="warn" href="#/about">Preview · ${n} of ${DATA.records.length} values awaiting review</a>` : `${DATA.records.length} verified measurements`}</span>
    <span>Data CC BY 4.0 · <a href="data/vyoma.json">vyoma.json</a></span>
  </footer>`;
}
