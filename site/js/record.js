// Record page: one measurement, told simply, pointing back to its paper.
const d3 = window.d3; // loaded by a classic script tag in index.html
import { esc, label, methodColor, fmtValue, fmtErr, parts, authorLabel, href, texToText, resourceName,
  exportLinks, reveal, countUp, footer, listJoin, reducedMotion } from "./util.js";
import { REPO_URL } from "./config.js";

export function render(el, { arg }, DATA) {
  const r = DATA.byId[arg];
  const V = DATA.vocab;
  if (!r) {
    el.innerHTML = `<div class="page"><div class="eyebrow">Not found</div><h1 class="display">No such <em>measurement.</em></h1>
      <p class="lead"><a class="link" href="#/results">Back to all measurements</a></p></div>`;
    return;
  }
  document.title = `Vyoma · ${label(r)}`;
  const p = r.paper;
  const color = methodColor(r.method);
  const pv = parts(r);
  const hasSky = r.layer_objects.length || r.footprint;
  const shared = Object.entries(r.shared_with || {}).map(([id, res]) => ({ o: DATA.byId[id], res })).filter((x) => x.o && !x.o.superseded_by.length)
    .sort((a, b) => b.res.length - a.res.length || b.o.year - a.o.year);
  const history = [...r.supersedes.map((i) => ({ o: DATA.byId[i], rel: "Earlier version" })), ...r.superseded_by.map((i) => ({ o: DATA.byId[i], rel: "Updated by" }))].filter((h) => h.o);
  const anchors = r.calibrators.map((c) => DATA.objects[c]).filter(Boolean);
  const objects = r.sky_objects.map((c) => DATA.objects[c]).filter(Boolean);
  const modelPlain = r.model === "model-independent" ? "No cosmological model" : `${V.models[r.model].label} cosmology`;
  const venue = p.journal_ref ? p.journal_ref.split(/[,(]/)[0].trim() : p.refereed || p.doi ? "Peer-reviewed" : "Preprint";

  const chipObj = (o, k) => o.ra != null
    ? `<a class="chip" href="${href("sky", null, { obj: o.id })}"><span class="k">${k}</span>${esc(o.name)}</a>`
    : `<span class="chip"><span class="k">${k}</span>${esc(o.name)}</span>`;
  const row = (o, sub, right) => `<a href="${href("record", o.id)}"><span class="sw" style="background:${methodColor(o.method)}"></span>
    <span><div class="t">${esc(label(o))}</div><div class="s">${sub}</div></span><span class="r">${esc(right)}</span></a>`;

  el.innerHTML = `
    <div class="page">
      <div class="crumbs reveal">
        <a href="#/results">Measurements</a><span>/</span><a href="${href("results", null, { methods: r.method })}">${esc(V.methods[r.method].label)}</a><span>/</span><span>${r.year}</span>
        ${r.status !== "verified" ? `<a class="flag" href="#/about" title="Not yet checked against the paper by a second reviewer">Awaiting review</a>` : ""}
      </div>
      <div class="rec-hero">
        <div>
          <h1 class="rec-title reveal">${esc(label(r))}</h1>
          <div class="rec-paper reveal">“${esc(texToText(p.title || ""))}”<span class="by">${esc(authorLabel(r))} · ${esc(venue)}</span></div>
        </div>
        <div class="rec-value reveal">
          <div class="k">Hubble constant · km/s/Mpc</div>
          <div class="v" id="big">${pv.v}</div>
          <div class="e">${esc(fmtErr(r))}</div>
        </div>
      </div>

      <div class="strip reveal" id="strip"></div>

      <div class="rec-plain reveal">
        <div><div class="k">Method</div><div class="v">${esc(V.methods[r.method].label)}</div></div>
        <div><div class="k">Technique</div><div class="v">${esc(V.probes[r.probe].label)}</div></div>
        <div><div class="k">Assumes</div><div class="v">${esc(modelPlain)}</div></div>
        <div><div class="k">Published</div><div class="v">${esc(p.published ? new Date(p.published).toLocaleDateString(undefined, { year: "numeric", month: "long" }) : r.year)}</div></div>
      </div>

      <div class="rec-actions reveal">
        <a class="btn primary" href="https://arxiv.org/abs/${esc(p.arxiv)}" target="_blank" rel="noopener">Read the paper <span class="arr">→</span></a>
        ${hasSky ? `<a class="btn" href="${href("sky", null, { layer: r.id })}">See it on the sky <span class="arr">→</span></a>` : ""}
        <a class="btn" href="${href("tension", null, { a: r.id, b: r.id === "h0-2018-planck" ? "h0-2022-riess-shoes" : "h0-2018-planck" })}">Compare <span class="arr">→</span></a>
        ${p.doi ? `<a class="btn ghost" href="https://doi.org/${esc(p.doi)}" target="_blank" rel="noopener">Journal version ↗</a>` : ""}
      </div>

      ${anchors.length || objects.length || r.datasets.length ? `<div class="section">
        <div class="section-head reveal"><h2 class="h2">Built <em>on</em></h2></div>
        <div class="chips reveal">
          ${anchors.map((o) => chipObj(o, "Anchor")).join("")}
          ${r.datasets.map((d) => `<a class="chip" href="${href("graph", null, { focus: `ds:${d}` })}"><span class="k">Data</span>${esc(DATA.datasets[d]?.name || d)}</a>`).join("")}
          ${objects.slice(0, 8).map((o) => chipObj(o, "Object")).join("")}
          ${objects.length > 8 ? `<a class="chip" href="${href("sky", null, { layer: r.id })}"><span class="k">+${objects.length - 8}</span>more on the sky</a>` : ""}
        </div></div>` : ""}

      ${shared.length ? `<div class="section">
        <div class="section-head reveal"><h2 class="h2">Not <em>independent of</em></h2><span class="faint small">Shares data with ${shared.length} other result${shared.length === 1 ? "" : "s"}</span></div>
        <div class="list reveal">${shared.slice(0, 8).map(({ o, res }) => row(o, `Shares ${esc(listJoin(res.slice(0, 3).map((x) => resourceName(DATA, x))))}${res.length > 3 ? ` and ${res.length - 3} more` : ""}`, fmtValue(o))).join("")}</div>
      </div>` : ""}

      ${history.length ? `<div class="section">
        <div class="section-head reveal"><h2 class="h2"><em>History</em></h2></div>
        <div class="list reveal">${history.map(({ o, rel }) => row(o, rel, fmtValue(o))).join("")}</div>
      </div>` : ""}

      <details class="details reveal">
        <summary>Technical details <span class="pm">+</span></summary>
        <div class="dgrid">
          <div class="dk">In the paper</div><div><span class="quote">${esc(texToText(r.as_reported))}</span>${r.source_location ? `<div class="faint small" style="margin-top:4px">${esc(r.source_location)}</div>` : ""}</div>
          ${r.atlas_derived.length ? `<div class="dk">Computed by Vyoma</div><div>${esc(r.derivation_note || r.atlas_derived.join(", "))}</div>` : ""}
          <div class="dk">Priors</div><div>${esc(r.priors.text || r.priors.tags.join(", "))}</div>
          ${r.redshift_range ? `<div class="dk">Redshift range</div><div class="num">${r.redshift_range[0]} – ${r.redshift_range[1]}</div>` : ""}
          ${r.notes ? `<div class="dk">Notes</div><div>${esc(r.notes)}</div>` : ""}
          <div class="dk">Review</div><div>Entered by ${esc(r.entered_by)} on ${esc(r.date_entered)}. ${r.verified_by.length ? `Verified by ${esc(r.verified_by.join(", "))}${r.date_verified ? ` on ${esc(r.date_verified)}` : ""}.` : '<span class="bad">Not yet verified by a second reviewer.</span>'}</div>
          <div class="dk">Abstract check</div><div>${r.audit?.abstract_available ? (r.audit.value_in_abstract ? '<span class="ok">Value found in the arXiv abstract.</span>' : '<span class="bad">Value not in the abstract; check the paper body.</span>') : "No abstract available."}</div>
          <div class="dk">Record</div><div><span class="mono">${esc(r.id)}</span> ·
            <a class="link" href="${REPO_URL}/blob/main/records/${r.parameter.toLowerCase()}/${r.id}.yaml" target="_blank" rel="noopener">source</a> ·
            <a class="link" href="${REPO_URL}/issues/new?title=${encodeURIComponent(`Correction: ${r.id}`)}" target="_blank" rel="noopener">report a correction</a></div>
          <div class="dk">Download</div><div id="dl"></div>
        </div>
      </details>
    </div>
    ${footer(DATA)}`;

  el.querySelector("#dl").replaceWith(exportLinks(() => [r], r.id));
  reveal(el);
  setTimeout(() => countUp(el.querySelector("#big"), r.value, pv.d, 1300), 250);
  drawStrip(el.querySelector("#strip"), r, DATA, color);
}

// Where this value sits among all current measurements.
function drawStrip(host, r, DATA, color) {
  const all = DATA.records.filter((o) => o.parameter === r.parameter && !o.superseded_by.length);
  const W = Math.max(600, host.clientWidth || 1100), H = 92;
  const lo = d3.min([...all, r], (o) => o.value - o.err_low), hi = d3.max([...all, r], (o) => o.value + o.err_high);
  const x = d3.scaleLinear().domain([lo - 1, hi + 1]).nice().range([0, W]);
  const svg = d3.select(host).append("svg").attr("viewBox", [0, 0, W, H]).attr("height", H).attr("preserveAspectRatio", "none")
    .attr("role", "img").attr("aria-label", `This value among ${all.length} current measurements`);
  svg.append("line").attr("x1", 0).attr("x2", W).attr("y1", 46).attr("y2", 46).attr("stroke", "rgba(236,230,218,0.12)");
  for (const o of all) {
    if (o.id === r.id) continue;
    svg.append("rect").attr("x", x(o.value) - 0.5).attr("width", 1).attr("y", 38).attr("height", 16)
      .attr("fill", methodColor(o.method)).attr("opacity", 0.45);
  }
  const anim = !reducedMotion();
  const ln = svg.append("line").attr("stroke", color).attr("stroke-width", 2).attr("y1", 46).attr("y2", 46)
    .attr("x1", x(r.value)).attr("x2", x(r.value));
  const mk = svg.append("rect").attr("fill", color).attr("x", x(r.value) - 1.5).attr("width", 3).attr("y", 46).attr("height", 0);
  const tx = (v, a) => svg.append("text").attr("x", x(v)).attr("y", 84).attr("text-anchor", a)
    .attr("fill", "#6a665f").style("font", "10.5px 'JetBrains Mono', monospace").text(v);
  x.ticks(6).forEach((v) => tx(v, "middle"));
  svg.append("text").attr("x", x(r.value)).attr("y", 22).attr("text-anchor", "middle").attr("fill", "#ece6da")
    .style("font", "italic 16px 'Instrument Serif', serif").text("this measurement").attr("opacity", 0)
    .transition().delay(anim ? 1100 : 0).duration(600).attr("opacity", 1);
  const go = (s) => (anim ? s.transition().delay(600).duration(1100).ease(d3.easeExpOut) : s);
  go(ln).attr("x1", x(r.value - r.err_low)).attr("x2", x(r.value + r.err_high));
  go(mk).attr("y", 34).attr("height", 24);
}
