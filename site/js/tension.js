// Tension: a sentence, a number, two curves, and the caveats.
const d3 = window.d3; // loaded by a classic script tag in index.html
import { esc, label, methodColor, METHOD_ORDER, fmtValue, replaceParams, tension, comparisonWarnings,
  sharedBetween, authorLabel, go, reveal, countUp, footer, reducedMotion } from "./util.js";

export function render(el, { params }, DATA) {
  const V = DATA.vocab;
  const recs = DATA.records.filter((r) => r.parameter === "H0");
  let a = DATA.byId[params.a] || DATA.byId["h0-2018-planck"] || recs[0];
  let b = DATA.byId[params.b] || DATA.byId["h0-2022-riess-shoes"] || recs[1];

  const options = (sel) => METHOD_ORDER.filter((m) => recs.some((r) => r.method === m)).map((m) =>
    `<optgroup label="${esc(V.methods[m].label)}">${recs.filter((r) => r.method === m).sort((x, y) => y.year - x.year)
      .map((r) => `<option value="${r.id}" ${r.id === sel.id ? "selected" : ""}>${esc(label(r))}</option>`).join("")}</optgroup>`).join("");

  el.innerHTML = `
    <div class="page">
      <div class="eyebrow reveal">Tension</div>
      <h1 class="sentence reveal"><span class="w">How far apart are</span>
        <span class="pick"><select id="t-a" aria-label="First measurement">${options(a)}</select></span>
        <span class="w">and</span>
        <span class="pick"><select id="t-b" aria-label="Second measurement">${options(b)}</select></span><span class="w">?</span></h1>
      <div id="t-out"></div>
      <div class="section">
        <div class="section-head reveal"><h2 class="h2">Against <em>everything else</em></h2>
          <span class="faint small">Dashed bars share data or assume a different model</span></div>
        <div class="ranks reveal" id="t-all"></div>
      </div>
    </div>
    ${footer(DATA)}`;
  const $ = (s) => el.querySelector(s);
  reveal(el);

  // Size each select to its chosen option so the sentence reads naturally.
  const meas = document.createElement("span");
  meas.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font:inherit";
  $(".sentence").appendChild(meas);
  const fit = () => el.querySelectorAll(".pick select").forEach((s) => {
    meas.textContent = s.options[s.selectedIndex]?.text || "";
    s.style.width = `${meas.offsetWidth + 40}px`;
  });

  function update() {
    fit();
    replaceParams("tension", null, { a: a.id, b: b.id });
    const out = $("#t-out");
    if (a.id === b.id) {
      out.innerHTML = `<p class="lead">Pick two different measurements.</p>`;
      drawAll();
      return;
    }
    const t = tension(a, b);
    const W = comparisonWarnings(DATA, a, b);
    const hiR = a.value >= b.value ? a : b, loR = hiR === a ? b : a;
    out.innerHTML = `
      <div class="t-out">
        <div class="t-big">
          <div class="k">Separation</div>
          <div class="v"><span id="nsig">0.0</span><small>σ</small></div>
          <div class="d">${hiR.value} − ${loR.value} = ${Math.abs(t.diff).toFixed(2)} ± ${t.sigma.toFixed(2)} km/s/Mpc</div>
          <div class="note">${t.n < 2 ? "Within normal scatter. These agree." : t.n < 3 ? "A mild disagreement, often just chance." : t.n < 5 ? "A strong disagreement, unlikely to be chance." : "Beyond 5σ, the bar physicists set for a discovery."}</div>
        </div>
        <div class="t-plot" id="t-plot"></div>
      </div>
      ${W.length ? `<div class="section" style="margin-top:72px">
        <div class="section-head"><h2 class="h2">Before you <em>quote it</em></h2></div>
        <div class="caveats">${W.map((w, i) => `<div class="caveat ${w.level} reveal in" style="--i:${i}"><div class="ck">${esc(w.kind)}</div><div class="ct">${esc(w.text)}</div></div>`).join("")}</div>
      </div>` : ""}`;
    countUp($("#nsig"), t.n, 1, 1500);
    drawPlot();
    drawAll();
  }

  function drawPlot() {
    const host = $("#t-plot");
    const Wd = Math.max(360, host.clientWidth), Ht = 260, M = { t: 30, r: 6, b: 30, l: 6 };
    const lo = Math.min(a.value - 4 * a.err_low, b.value - 4 * b.err_low);
    const hi = Math.max(a.value + 4 * a.err_high, b.value + 4 * b.err_high);
    const x = d3.scaleLinear().domain([lo, hi]).range([M.l, Wd - M.r]);
    const pdf = (r, v) => { const s = v < r.value ? r.err_low : r.err_high; return Math.exp(-0.5 * ((v - r.value) / s) ** 2) / s; };
    const xs = d3.range(lo, hi, (hi - lo) / 320);
    const ymax = d3.max(xs, (v) => Math.max(pdf(a, v), pdf(b, v)));
    const y = d3.scaleLinear().domain([0, ymax * 1.05]).range([Ht - M.b, M.t]);
    const svg = d3.select(host).html("").append("svg").attr("viewBox", [0, 0, Wd, Ht]).attr("height", Ht)
      .attr("role", "img").attr("aria-label", `Probability curves for ${label(a)} and ${label(b)}`);
    svg.append("g").attr("transform", `translate(0,${Ht - M.b})`).call(d3.axisBottom(x).ticks(7).tickSize(6).tickSizeOuter(0));
    const anim = !reducedMotion();
    const same = a.method === b.method;
    [a, b].forEach((r, i) => {
      const c = methodColor(r.method);
      const area = d3.area().x((v) => x(v)).y0(y(0)).y1((v) => y(pdf(r, v))).curve(d3.curveBasis);
      const fill = svg.append("path").attr("d", area(xs)).attr("fill", c).attr("opacity", 0);
      fill.transition().delay(anim ? 900 + i * 200 : 0).duration(900).attr("opacity", 0.12);
      const path = svg.append("path").attr("d", area.lineY1()(xs)).attr("fill", "none").attr("stroke", c).attr("stroke-width", 1.5)
        .attr("stroke-dasharray", same && i === 1 ? "4 4" : null);
      if (anim && !(same && i === 1)) {
        const L = path.node().getTotalLength();
        path.attr("stroke-dasharray", `${L} ${L}`).attr("stroke-dashoffset", L)
          .transition().delay(i * 250).duration(1500).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0);
      }
      svg.append("line").attr("x1", x(r.value)).attr("x2", x(r.value)).attr("y1", y(0)).attr("y2", y(pdf(r, r.value)))
        .attr("stroke", c).attr("stroke-opacity", 0.5).attr("stroke-dasharray", "2 3");
      svg.append("text").attr("x", x(r.value)).attr("y", y(pdf(r, r.value)) - 10).attr("text-anchor", "middle")
        .attr("fill", "#ece6da").style("font", "italic 17px 'Instrument Serif', serif").text(label(r))
        .attr("opacity", 0).transition().delay(anim ? 1200 + i * 200 : 0).duration(600).attr("opacity", 1);
    });
  }

  function drawAll() {
    const rows = recs.filter((r) => r.id !== a.id && !r.superseded_by.length).map((r) => {
      const t = tension(a, r);
      return { r, t, flag: r.model !== a.model || sharedBetween(a, r).length > 0 };
    }).sort((p, q) => q.t.n - p.t.n);
    const max = Math.max(5, ...rows.map((x) => x.t.n));
    const host = $("#t-all");
    host.innerHTML = rows.map(({ r, t, flag }) => `<div class="rank" data-b="${esc(r.id)}">
        <div class="rn">${esc(label(r))}<small>${esc(authorLabel(r))}</small></div>
        <div class="track"><div class="fill${flag ? " hatched" : ""}" style="width:${(t.n / max) * 100}%;background:${methodColor(r.method)};color:${methodColor(r.method)}"></div></div>
        <div class="rv">${t.n.toFixed(1)}σ</div></div>`).join("");
    requestAnimationFrame(() => requestAnimationFrame(() =>
      host.querySelectorAll(".fill").forEach((f, i) => { f.style.transitionDelay = `${i * 30}ms`; f.style.transform = "scaleX(1)"; })));
  }

  $("#t-a").addEventListener("change", (e) => { a = DATA.byId[e.target.value]; update(); });
  $("#t-b").addEventListener("change", (e) => { b = DATA.byId[e.target.value]; update(); });
  $("#t-all").addEventListener("click", (e) => {
    const row = e.target.closest(".rank");
    if (!row) return;
    b = DATA.byId[row.dataset.b];
    $("#t-b").value = b.id;
    update();
    scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  });
  update();
}
