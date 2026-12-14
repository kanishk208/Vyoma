// Connections: results joined through the data and calibrators they share.
const d3 = window.d3; // loaded by a classic script tag in index.html
import { esc, label, methodColor, METHOD_ORDER, fmtValue, href, replaceParams, resourceName, showTip, hideTip,
  recordTip, reveal, footer, listJoin, reducedMotion } from "./util.js";

let sim = null;
export function leave() { sim?.stop(); sim = null; hideTip(); }

export function render(el, { params }, DATA) {
  const V = DATA.vocab;
  const state = { sup: params.sup === "1", all: params.all === "1", focus: params.focus || null };
  if (state.focus && DATA.byId[state.focus]?.superseded_by.length) state.sup = true;
  if (state.focus && !DATA.byId[state.focus] && new Set(DATA.links.filter((l) => l.resource === state.focus).map((l) => l.record)).size < 2) state.all = true;

  el.innerHTML = `
    <div class="page">
      <div class="eyebrow reveal">Connections</div>
      <h1 class="display reveal">Which results are <em>truly independent?</em></h1>
      <p class="lead reveal">Many measurements lean on the same galaxy, the same telescope data or the same calibration.
        When two results share a source, they can share its mistakes too. Click anything to trace it.</p>
      <div class="section" style="margin-top:64px">
        <div class="controls reveal">
          <div class="toggles">
            <label class="toggle"><input type="checkbox" id="g-sup" ${state.sup ? "checked" : ""}> Earlier versions</label>
            <label class="toggle"><input type="checkbox" id="g-all" ${state.all ? "checked" : ""}> Unshared sources</label>
          </div>
          <span class="faint small" id="g-summary"></span>
        </div>
        <div class="graph-wrap reveal" id="g-wrap">
          <div class="g-legend">
            ${METHOD_ORDER.filter((m) => DATA.records.some((r) => r.method === m)).map((m) => `<span><span class="g-key" style="background:${methodColor(m)}"></span>${esc(V.methods[m].label)}</span>`).join("")}
            <span><span class="g-key" style="border:1px solid #a29d92"></span>Dataset</span>
            <span><span class="g-key" style="border:1px solid #ece6da;transform:rotate(45deg) scale(.85)"></span>Anchor or object</span>
          </div>
          <aside class="g-side" id="g-side"></aside>
        </div>
      </div>
    </div>
    ${footer(DATA)}`;
  const $ = (s) => el.querySelector(s);
  reveal(el);
  const wrap = $("#g-wrap");

  function build() {
    leave();
    wrap.querySelector("svg")?.remove();
    const recs = DATA.records.filter((r) => state.sup || !r.superseded_by.length);
    const recSet = new Set(recs.map((r) => r.id));
    const links = DATA.links.filter((l) => recSet.has(l.record));
    const degree = d3.rollup(links, (v) => new Set(v.map((l) => l.record)).size, (l) => l.resource);
    const keep = new Set([...degree].filter(([, n]) => state.all || n >= 2).map(([k]) => k));
    const nodes = [
      ...recs.map((r) => ({ id: r.id, type: "record", r })),
      ...[...keep].map((k) => ({ id: k, type: k.startsWith("ds:") ? "dataset" : "object", name: resourceName(DATA, k), n: degree.get(k) })),
    ];
    const L = links.filter((l) => keep.has(l.resource)).map((l) => ({ source: l.record, target: l.resource, kind: l.kind }));
    const pairs = recs.reduce((s, r) => s + Object.keys(r.shared_with).filter((o) => recSet.has(o)).length, 0) / 2;
    $("#g-summary").textContent = `${recs.length} results · ${pairs} pairs share a source`;

    const W = wrap.clientWidth, H = wrap.clientHeight;
    const svg = d3.select(wrap).insert("svg", ":first-child").attr("viewBox", [0, 0, W, H]).attr("aria-label", "Network of shared sources");
    const root = svg.append("g");
    svg.call(d3.zoom().scaleExtent([0.4, 4]).on("zoom", (ev) => root.attr("transform", ev.transform)));
    svg.on("click", (ev) => { if (ev.target === svg.node()) setFocus(null); });

    const link = root.append("g").selectAll("line").data(L).join("line").attr("class", (d) => `g-link ${d.kind}`);
    const node = root.append("g").selectAll("g").data(nodes).join("g").attr("class", "g-node").style("cursor", "pointer");
    const inner = node.append("g");
    inner.filter((d) => d.type === "record").append("rect").attr("x", -6).attr("y", -6).attr("width", 12).attr("height", 12)
      .attr("fill", (d) => methodColor(d.r.method)).attr("opacity", (d) => (d.r.superseded_by.length ? 0.45 : 1));
    inner.filter((d) => d.type === "dataset").append("rect").attr("x", -5).attr("y", -5).attr("width", 10).attr("height", 10)
      .attr("fill", "#050608").attr("stroke", "#a29d92");
    inner.filter((d) => d.type === "object").append("path").attr("d", "M0,-7 L7,0 L0,7 L-7,0 Z").attr("fill", "#050608").attr("stroke", "#ece6da");
    node.append("text").attr("class", (d) => (d.type === "record" ? "g-label" : "g-rlabel")).attr("x", 13).attr("y", 4)
      .text((d) => (d.type === "record" ? label(d.r) : d.name));
    node.on("mousemove", (ev, d) => showTip(d.type === "record" ? recordTip(DATA, d.r)
        : `<div class="tt-name">${esc(d.name)}</div><div class="tt-sub">${d.type === "dataset" ? "Dataset" : "Anchor or object"} used by ${d.n} result${d.n === 1 ? "" : "s"}</div>`, ev))
      .on("mouseleave", hideTip)
      .on("click", (ev, d) => { ev.stopPropagation(); setFocus(d.id); });

    // entrance
    if (!reducedMotion()) {
      node.attr("opacity", 0).transition().delay((d, i) => 200 + i * 14).duration(700).attr("opacity", 1);
      link.attr("opacity", 0).transition().delay(700).duration(900).attr("opacity", 1);
    }

    const ms = METHOD_ORDER;
    nodes.forEach((n) => {
      if (n.type === "record") {
        const ang = (ms.indexOf(n.r.method) / ms.length) * 2 * Math.PI;
        n.x = W / 2 + Math.cos(ang) * W * 0.3 + Math.random() * 30;
        n.y = H / 2 + Math.sin(ang) * H * 0.3 + Math.random() * 30;
      } else { n.x = W / 2 + (Math.random() - 0.5) * 100; n.y = H / 2 + (Math.random() - 0.5) * 100; }
    });
    sim = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(L).id((d) => d.id).distance(72).strength(0.45))
      .force("charge", d3.forceManyBody().strength(-420))
      .force("collide", d3.forceCollide(30))
      .force("x", d3.forceX(W * 0.42).strength(0.06))
      .force("y", d3.forceY(H / 2).strength(0.09))
      .on("tick", () => {
        link.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
        node.attr("transform", (d) => `translate(${d.x},${d.y})`);
      });
    node.call(d3.drag()
      .on("start", (ev, d) => { if (!ev.active) sim.alphaTarget(0.25).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (ev, d) => { d.fx = ev.x; d.fy = ev.y; })
      .on("end", (ev, d) => { if (!ev.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));

    function setFocus(id) {
      state.focus = id && nodes.some((n) => n.id === id) ? id : null;
      sync();
      if (!state.focus) { node.classed("dim", false); link.classed("dim", false).classed("lit", false); side(null); return; }
      const keepN = new Set([state.focus]);
      const isRec = !!DATA.byId[state.focus];
      const sid = (l) => l.source.id ?? l.source, tid = (l) => l.target.id ?? l.target;
      for (const l of L) { if (sid(l) === state.focus) keepN.add(tid(l)); if (tid(l) === state.focus) keepN.add(sid(l)); }
      if (isRec) for (const l of L) if (keepN.has(tid(l)) && tid(l) !== state.focus) keepN.add(sid(l));
      node.classed("dim", (d) => !keepN.has(d.id));
      const on = (d) => keepN.has(sid(d)) && keepN.has(tid(d)) && (isRec || tid(d) === state.focus);
      link.classed("dim", (d) => !on(d)).classed("lit", (d) => on(d));
      side(state.focus);
    }

    function side(id) {
      const s = $("#g-side");
      s.style.animation = "none"; void s.offsetWidth; s.style.animation = "";
      const item = (o, sub) => `<a href="#" data-f="${esc(o.id)}"><span class="sw" style="background:${methodColor(o.method)}"></span>
        <span><div class="t">${esc(label(o))}</div><div class="s">${sub}</div></span></a>`;
      if (!id) {
        const top = [...degree].filter(([k]) => keep.has(k)).sort((p, q) => q[1] - p[1]).slice(0, 7);
        s.innerHTML = `<div class="eyebrow">Most relied on</div>
          <p class="muted small" style="margin:12px 0 0">If one of these is off, every result that uses it moves together.</p>
          <div class="list" style="margin-top:14px">${top.map(([k, n]) => `<a href="#" data-f="${esc(k)}"><span class="sw" style="background:${k.startsWith("ds:") ? "#a29d92" : "#ece6da"}"></span>
            <span><div class="t">${esc(resourceName(DATA, k))}</div><div class="s">${n} results</div></span></a>`).join("")}</div>`;
        return;
      }
      const r = DATA.byId[id];
      if (r) {
        const sharing = Object.entries(r.shared_with).filter(([o]) => recSet.has(o));
        const indep = recs.filter((o) => o.id !== r.id && !r.shared_with[o.id]).length;
        s.innerHTML = `<div class="eyebrow">Result</div><div class="h">${esc(label(r))}</div>
          <div class="v">${esc(fmtValue(r, { unit: true }))}</div>
          <div class="sec">Shares sources with ${sharing.length}</div>
          <div class="list" style="margin-top:8px">${sharing.map(([o, res]) => item(DATA.byId[o], esc(listJoin(res.slice(0, 2).map((x) => resourceName(DATA, x)))))).join("") || '<p class="muted small">None. Fully independent here.</p>'}</div>
          <p class="faint small" style="margin-top:14px">Independent of the other ${indep}.</p>
          <a class="btn" style="margin-top:14px" href="${href("record", r.id)}">Open <span class="arr">→</span></a>`;
      } else {
        const users = DATA.links.filter((l) => l.resource === id && recSet.has(l.record));
        const [kind, rid] = id.split(":");
        const obj = kind === "obj" ? DATA.objects[rid] : null;
        s.innerHTML = `<div class="eyebrow">${kind === "ds" ? "Dataset" : "Anchor or object"}</div><div class="h">${esc(resourceName(DATA, id))}</div>
          <div class="sec">Used by ${users.length}</div>
          <div class="list" style="margin-top:8px">${users.map((u) => item(DATA.byId[u.record], esc(fmtValue(DATA.byId[u.record])))).join("")}</div>
          ${obj && obj.ra != null ? `<a class="btn" style="margin-top:18px" href="${href("sky", null, { obj: rid })}">See on the sky <span class="arr">→</span></a>` : ""}`;
      }
    }
    $("#g-side").onclick = (e) => { const a = e.target.closest("[data-f]"); if (a) { e.preventDefault(); setFocus(a.dataset.f); } };
    setFocus(state.focus);
  }

  const sync = () => {
    const p = {};
    if (state.sup) p.sup = "1";
    if (state.all) p.all = "1";
    if (state.focus) p.focus = state.focus;
    replaceParams("graph", null, p);
  };
  $("#g-sup").addEventListener("change", (e) => { state.sup = e.target.checked; build(); });
  $("#g-all").addEventListener("change", (e) => { state.all = e.target.checked; build(); });
  build();
}
