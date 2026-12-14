// Measurements: the duel, method tabs, animated whisker chart.
const d3 = window.d3; // loaded by a classic script tag in index.html
import { esc, label, methodColor, METHOD_ORDER, fmtValue, authorLabel, go, replaceParams,
  exportLinks, showTip, hideTip, recordTip, tension, reveal, countUp, footer, reducedMotion } from "./util.js";

let ro = null;
export function leave() { ro?.disconnect(); ro = null; hideTip(); }

const BANDS = ["h0-2018-planck", "h0-2022-riess-shoes"];

export function render(el, { params }, DATA) {
  const V = DATA.vocab;
  const recs = DATA.records.filter((r) => r.parameter === "H0");
  const used = METHOD_ORDER.filter((m) => recs.some((r) => r.method === m));
  const state = {
    methods: new Set(params.methods ? params.methods.split(",") : used),
    sort: params.sort || "method",
    sup: params.sup === "1",
    highlight: new Set((params.highlight || "").split(",").filter(Boolean)),
  };
  // A highlighted superseded record should be visible.
  if ([...state.highlight].some((id) => DATA.byId[id]?.superseded_by.length)) state.sup = true;

  const early = DATA.byId[BANDS[0]], late = DATA.byId[BANDS[1]];
  const t = early && late ? tension(early, late) : null;
  const nMethods = used.length;

  el.innerHTML = `
    <div class="page">
      <div class="eyebrow reveal">The Hubble constant</div>
      <h1 class="display reveal">How fast is the universe <em>expanding?</em></h1>
      <p class="lead reveal">${recs.length} measurements from ${nMethods} different methods. Light from the early universe gives one answer;
        stars and supernovae nearby give another. Nobody yet knows why.</p>
      ${t ? `<div class="duel reveal">
        <div class="duel-side"><div class="k">Early universe · ${esc(label(early))}</div>
          <div class="v" data-count="${early.value}" data-d="1">0</div><div class="u">± ${early.err_low} km/s/Mpc</div></div>
        <div class="duel-mid"><div class="gap"><span data-count="${t.n}" data-d="1">0</span>σ</div><div class="gl">apart</div><div class="duel-line"></div></div>
        <div class="duel-side right"><div class="k">Nearby universe · ${esc(label(late))}</div>
          <div class="v" data-count="${late.value}" data-d="2">0</div><div class="u">± ${late.err_low} km/s/Mpc</div></div>
      </div>` : ""}

      <div class="section">
        <div class="section-head reveal">
          <h2 class="h2">Every measurement, <em>one axis</em></h2>
          <div id="export"></div>
        </div>
        <div class="controls reveal">
          <div class="mtabs" id="mtabs">${used.map((m) => `<button class="mtab" data-m="${m}" aria-pressed="${state.methods.has(m)}">
            <span class="bar" style="background:${methodColor(m)}"></span>${esc(V.methods[m].label)}</button>`).join("")}</div>
          <div class="ctl-right">
            <div class="seg" id="sort"><span class="lbl">Order</span>
              ${[["method", "Method"], ["year", "Year"], ["value", "Value"]].map(([k, t]) => `<button data-s="${k}" aria-pressed="${state.sort === k}">${t}</button>`).join("")}</div>
            <label class="toggle"><input type="checkbox" id="sup" ${state.sup ? "checked" : ""}> Earlier versions</label>
          </div>
        </div>
        <div class="chart reveal" id="chart"></div>
      </div>
    </div>
    ${footer(DATA)}`;

  const $ = (s) => el.querySelector(s);
  reveal(el);
  setTimeout(() => el.querySelectorAll("[data-count]").forEach((n) => countUp(n, +n.dataset.count, +n.dataset.d, 1600)), 350);

  const filtered = () => recs.filter((r) => state.methods.has(r.method) && (state.sup || !r.superseded_by.length || state.highlight.has(r.id)));
  const sorted = (rs) => {
    const s = [...rs];
    if (state.sort === "year") s.sort((a, b) => b.year - a.year || a.value - b.value);
    else if (state.sort === "value") s.sort((a, b) => b.value - a.value);
    else s.sort((a, b) => METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method) || b.year - a.year);
    return s;
  };
  $("#export").replaceChildren(exportLinks(() => sorted(filtered()), "vyoma-h0"));

  const sync = () => {
    const p = {};
    if (state.methods.size !== used.length) p.methods = [...state.methods].join(",");
    if (state.sort !== "method") p.sort = state.sort;
    if (state.sup) p.sup = "1";
    if (state.highlight.size) p.highlight = [...state.highlight].join(",");
    replaceParams("results", null, p);
  };

  function draw(animate = true) {
    sync();
    const rows0 = sorted(filtered());
    const host = $("#chart");
    host.innerHTML = "";
    if (!rows0.length) { host.innerHTML = `<p class="muted" style="padding:40px 0">Pick at least one method.</p>`; return; }
    const W = Math.max(700, host.clientWidth || 1100);
    const M = { top: 40, right: 150, bottom: 44, left: 270 };
    const ROW = 42, GROUP = 64;
    const rows = [];
    let y = 0, prev = null;
    for (const r of rows0) {
      if (state.sort === "method" && r.method !== prev) { rows.push({ g: r.method, y: y + GROUP - 18 }); y += GROUP; prev = r.method; }
      rows.push({ r, y: y + ROW / 2 });
      y += ROW;
    }
    const H = M.top + y + M.bottom;
    const bands = BANDS.map((b) => DATA.byId[b]).filter(Boolean);
    const lo = d3.min([...rows0, ...bands], (r) => r.value - r.err_low);
    const hi = d3.max([...rows0, ...bands], (r) => r.value + r.err_high);
    const x = d3.scaleLinear().domain([lo - 0.5, hi + 0.5]).nice().range([M.left, W - M.right]);
    const anim = animate && !reducedMotion();

    const svg = d3.select(host).append("svg").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", `${rows0.length} measurements of the Hubble constant`);
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(8)).join("line")
      .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", M.top - 14).attr("y2", H - M.bottom);
    // reference bands
    bands.forEach((b, i) => {
      const c = methodColor(b.method);
      const g = svg.append("g").attr("opacity", anim ? 0 : 1);
      g.append("rect").attr("x", x(b.value - b.err_low)).attr("width", x(b.value + b.err_high) - x(b.value - b.err_low))
        .attr("y", M.top - 14).attr("height", H - M.bottom - M.top + 14).attr("fill", c).attr("opacity", 0.09);
      g.append("line").attr("x1", x(b.value)).attr("x2", x(b.value)).attr("y1", M.top - 14).attr("y2", H - M.bottom)
        .attr("stroke", c).attr("stroke-opacity", 0.55).attr("stroke-dasharray", "2 4");
      g.append("text").attr("class", "band-t").attr("x", x(b.value)).attr("y", M.top - 22)
        .attr("text-anchor", i ? "start" : "end").attr("dx", i ? 6 : -6).text(`${label(b)}  ${b.value}`);
      if (anim) g.transition().delay(200).duration(900).attr("opacity", 1);
    });
    svg.append("g").attr("transform", `translate(0,${H - M.bottom})`).call(d3.axisBottom(x).ticks(8).tickSize(6).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-t").attr("x", W - M.right).attr("y", H - 6).attr("text-anchor", "end").text("km/s/Mpc");

    const body = svg.append("g").attr("transform", `translate(0,${M.top})`);
    for (const g of rows.filter((r) => r.g)) {
      body.append("text").attr("class", "grp").attr("x", 0).attr("y", g.y).text(V.methods[g.g].label);
      body.append("line").attr("class", "sep").attr("x1", 0).attr("x2", W).attr("y1", g.y + 12).attr("y2", g.y + 12);
    }
    const data = rows.filter((r) => r.r);
    const row = body.selectAll("g.row").data(data).join("g")
      .attr("class", (d) => `row${state.highlight.has(d.r.id) ? " hl" : ""}`)
      .attr("transform", (d) => `translate(0,${d.y})`)
      .on("mousemove", (ev, d) => showTip(recordTip(DATA, d.r), ev))
      .on("mouseleave", hideTip)
      .on("click", (ev, d) => { hideTip(); go("record", d.r.id); });
    row.append("rect").attr("class", "row-bg").attr("x", 0).attr("y", -ROW / 2).attr("width", W).attr("height", ROW);
    row.append("line").attr("class", "sep").attr("x1", 0).attr("x2", W).attr("y1", ROW / 2).attr("y2", ROW / 2).attr("opacity", 0.6);
    const txt = row.append("g").attr("opacity", anim ? 0 : 1);
    txt.append("text").attr("class", "row-name").attr("x", 0).attr("y", -2).text((d) => label(d.r));
    txt.append("text").attr("class", "row-sub").attr("x", 0).attr("y", 13).text((d) => authorLabel(d.r));
    txt.append("text").attr("class", "row-val").attr("x", W).attr("y", 4).attr("text-anchor", "end").text((d) => fmtValue(d.r));
    const dim = (d) => (d.r.superseded_by.length ? 0.38 : 1);
    const ln = row.append("line").attr("stroke", (d) => methodColor(d.r.method)).attr("stroke-width", 1.5).attr("opacity", dim)
      .attr("x1", (d) => x(anim ? d.r.value : d.r.value - d.r.err_low)).attr("x2", (d) => x(anim ? d.r.value : d.r.value + d.r.err_high))
      .attr("y1", 0).attr("y2", 0);
    const ends = ["lo", "hi"].map((s) => row.append("line").attr("stroke", (d) => methodColor(d.r.method)).attr("stroke-width", 1).attr("opacity", (d) => dim(d) * 0.7)
      .attr("x1", (d) => x(s === "lo" ? d.r.value - d.r.err_low : d.r.value + d.r.err_high))
      .attr("x2", (d) => x(s === "lo" ? d.r.value - d.r.err_low : d.r.value + d.r.err_high))
      .attr("y1", anim ? 0 : -4).attr("y2", anim ? 0 : 4));
    const mk = row.append("rect").attr("fill", (d) => methodColor(d.r.method)).attr("opacity", dim)
      .attr("x", (d) => x(d.r.value) - 1.5).attr("width", 3).attr("y", anim ? 0 : -8).attr("height", anim ? 0 : 16);
    if (anim) {
      const del = (d, i) => 250 + i * 32;
      txt.transition().delay(del).duration(700).attr("opacity", 1);
      mk.transition().delay(del).duration(500).ease(d3.easeCubicOut).attr("y", -8).attr("height", 16);
      ln.transition().delay((d, i) => del(d, i) + 120).duration(1000).ease(d3.easeExpOut)
        .attr("x1", (d) => x(d.r.value - d.r.err_low)).attr("x2", (d) => x(d.r.value + d.r.err_high));
      ends.forEach((e) => e.transition().delay((d, i) => del(d, i) + 700).duration(400).attr("y1", -4).attr("y2", 4));
    }
  }

  $("#mtabs").addEventListener("click", (e) => {
    const b = e.target.closest(".mtab");
    if (!b) return;
    const m = b.dataset.m;
    // First click isolates a method; clicking the only active one restores all.
    if (state.methods.size === used.length) state.methods = new Set([m]);
    else if (state.methods.has(m) && state.methods.size === 1) state.methods = new Set(used);
    else state.methods.has(m) ? state.methods.delete(m) : state.methods.add(m);
    el.querySelectorAll(".mtab").forEach((t) => t.setAttribute("aria-pressed", state.methods.has(t.dataset.m)));
    draw();
  });
  $("#sort").addEventListener("click", (e) => {
    const s = e.target.dataset?.s;
    if (!s) return;
    state.sort = s;
    el.querySelectorAll("#sort button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === s));
    draw();
  });
  $("#sup").addEventListener("change", (e) => { state.sup = e.target.checked; draw(); });

  draw(true);
  let lastW = $("#chart").clientWidth;
  ro = new ResizeObserver(() => {
    const w = $("#chart").clientWidth;
    if (Math.abs(w - lastW) > 40) { lastW = w; draw(false); }
  });
  ro.observe($("#chart"));
}
