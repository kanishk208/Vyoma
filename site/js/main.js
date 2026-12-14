// Vyoma app entry: data, routing, global search, starfield, nav indicator.
import { esc, go, label, parseHash, authorLabel, fmtValue, reducedMotion } from "./util.js";
import * as sky from "./sky.js";
import * as results from "./results.js";
import * as record from "./record.js";
import * as graph from "./graph.js";
import * as tensionView from "./tension.js";
import * as about from "./about.js";

const MAIN_VIEWS = { results, record, graph, tension: tensionView, about };
const TITLES = { results: "Measurements", graph: "Connections", tension: "Tension", about: "About" };
let DATA;
let currentMain = null;

async function boot() {
  stars.init();
  try {
    const res = await fetch("data/vyoma.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    DATA = await res.json();
  } catch (e) {
    const m = document.getElementById("view-main");
    m.hidden = false;
    m.innerHTML = `<div class="page"><div class="eyebrow">Missing data</div><h1 class="display">The atlas is <em>empty.</em></h1>
      <p class="lead">Could not load data/vyoma.json (${esc(e.message)}). Run <span class="mono">python tools/build.py</span>, then serve the site folder over HTTP.</p></div>`;
    return;
  }
  DATA.byId = Object.fromEntries(DATA.records.map((r) => [r.id, r]));
  for (const r of DATA.records) {
    const ids = [...new Set([...(r.calibrators || []), ...(r.sky_objects || [])])];
    r.layer_objects = ids.filter((i) => DATA.objects[i] && DATA.objects[i].ra != null);
  }
  setupSearch();
  addEventListener("hashchange", route);
  addEventListener("resize", () => moveIndicator());
  addEventListener("scroll", () => document.getElementById("top").classList.toggle("solid", scrollY > 30 && parseHash().view !== "sky"), { passive: true });
  route();
}

function moveIndicator() {
  const nav = document.querySelector(".nav");
  const ind = nav.querySelector(".nav-ind");
  const a = nav.querySelector("a.active");
  if (!a) { ind.style.opacity = 0; return; }
  ind.style.opacity = 1;
  ind.style.left = `${a.offsetLeft}px`;
  ind.style.width = `${a.offsetWidth}px`;
}

function route() {
  const { view, arg, params } = parseHash();
  document.querySelectorAll(".nav a").forEach((a) => {
    const v = a.dataset.view;
    a.classList.toggle("active", v === view || (view === "record" && v === "results"));
  });
  moveIndicator();
  const skyEl = document.getElementById("view-sky");
  const mainEl = document.getElementById("view-main");
  const top = document.getElementById("top");
  if (view === "sky") {
    currentMain?.leave?.();
    currentMain = null;
    mainEl.hidden = true;
    skyEl.hidden = false;
    top.classList.remove("solid");
    stars.pause();
    sky.show(params, DATA);
    document.title = "Vyoma · The sky is the catalog";
    return;
  }
  const mod = MAIN_VIEWS[view];
  if (!mod) return go("sky");
  skyEl.hidden = true;
  sky.hide();
  stars.resume();
  mainEl.hidden = false;
  currentMain?.leave?.();
  currentMain = mod;
  mainEl.innerHTML = "";
  mainEl.classList.remove("enter");
  void mainEl.offsetWidth;
  mainEl.classList.add("enter");
  window.scrollTo(0, 0);
  top.classList.remove("solid");
  mod.render(mainEl, { arg, params }, DATA);
  if (view !== "record") document.title = `Vyoma · ${TITLES[view]}`;
}

// ---- starfield behind the pages ---------------------------------------------------------
const stars = (() => {
  let cv, ctx, pts = [], raf = 0, running = false, w = 0, h = 0, dpr = 1;
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((w * h) / 3800);
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: Math.random() < 0.06 ? 1.3 : Math.random() * 0.8 + 0.25,
      a: Math.random() * 0.55 + 0.1, p: Math.random() * Math.PI * 2, s: Math.random() * 0.8 + 0.2,
      warm: Math.random() < 0.12,
    }));
  }
  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.72, h * 0.08, 0, w * 0.72, h * 0.08, Math.max(w, h) * 0.7);
    g.addColorStop(0, "rgba(255,180,84,0.05)");
    g.addColorStop(1, "rgba(255,180,84,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const drift = (t || 0) * 0.0035;
    for (const s of pts) {
      const tw = 0.55 + 0.45 * Math.sin((t || 0) * 0.0009 * s.s + s.p);
      const y = (s.y - drift * s.s * 6 + h) % h;
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = s.warm ? "#ffd7a3" : "#e9e6f2";
      ctx.fillRect(s.x, y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }
  function loop(t) { draw(t); if (running) raf = requestAnimationFrame(loop); }
  return {
    init() {
      cv = document.getElementById("stars");
      ctx = cv.getContext("2d");
      size();
      addEventListener("resize", () => { size(); if (!running) draw(0); });
    },
    pause() { running = false; cancelAnimationFrame(raf); cv.style.opacity = 0; },
    resume() {
      cv.style.opacity = 1;
      if (reducedMotion()) return draw(0);
      if (!running) { running = true; raf = requestAnimationFrame(loop); }
    },
  };
})();

// ---- global search ---------------------------------------------------------------------
const COORD_RE = /^\s*([+-]?\d+(?:\.\d+)?)[\s,]+([+-]?\d+(?:\.\d+)?)\s*$/;
const SEXA_RE = /^\s*(\d{1,2})[:h\s]+(\d{1,2})[:m\s]+(\d{1,2}(?:\.\d+)?)s?[\s,]+([+-]?\d{1,2})[:d°\s]+(\d{1,2})[:'m\s]+(\d{1,2}(?:\.\d+)?)["s]?\s*$/;
function parseCoords(q) {
  let m = q.match(COORD_RE);
  if (m) { const ra = +m[1], dec = +m[2]; if (ra >= 0 && ra < 360 && dec >= -90 && dec <= 90) return { ra, dec }; }
  m = q.match(SEXA_RE);
  if (m) {
    const ra = 15 * (+m[1] + m[2] / 60 + m[3] / 3600);
    const sign = m[4].startsWith("-") ? -1 : 1;
    return { ra, dec: sign * (Math.abs(+m[4]) + m[5] / 60 + m[6] / 3600) };
  }
  return null;
}
const norm = (s) => String(s || "").toLowerCase().replace(/[\s_-]+/g, "");

function searchItems(q) {
  const n = norm(q);
  if (!n) return [];
  const items = [];
  const c = parseCoords(q);
  if (c) items.push({ kind: "Position", text: `${c.ra.toFixed(3)}°, ${c.dec.toFixed(3)}°`, act: () => go("sky", null, { ra: c.ra.toFixed(5), dec: c.dec.toFixed(5), fov: 0.5 }) });
  for (const o of Object.values(DATA.objects)) {
    if ([o.name, o.id, o.main_id, ...(o.aliases || [])].some((x) => norm(x).includes(n)))
      items.push({ kind: "Object", text: o.name, sub: `${o.used_in.length}`, act: () => go("sky", null, { obj: o.id }) });
  }
  for (const r of DATA.records) {
    const hay = [r.id, r.short_name, r.paper?.first_author, r.paper?.title, DATA.vocab.probes[r.probe]?.label].map(norm).join("|");
    if (hay.includes(n)) items.push({ kind: "Result", text: label(r), sub: fmtValue(r), act: () => go("record", r.id) });
  }
  for (const d of Object.values(DATA.datasets)) {
    if (norm(d.name).includes(n)) items.push({ kind: "Dataset", text: d.name, act: () => go("graph", null, { focus: `ds:${d.id}` }) });
  }
  if (!c) items.push({ kind: "Sky", text: `Find “${q.trim()}”`, act: () => go("sky", null, { q: q.trim() }) });
  return items.slice(0, 12);
}

function setupSearch() {
  const input = document.getElementById("search");
  const list = document.getElementById("search-results");
  let items = [], sel = 0;
  const draw = () => {
    list.hidden = !items.length;
    list.innerHTML = items.map((it, i) => `<li class="${i === sel ? "sel" : ""}" data-i="${i}"><span class="kind">${it.kind}</span>
      <span>${esc(it.text)}</span><span class="sub">${esc(it.sub || "")}</span></li>`).join("");
  };
  const pick = (i) => { const it = items[i]; if (!it) return; items = []; draw(); input.value = ""; input.blur(); it.act(); };
  input.addEventListener("input", () => { items = searchItems(input.value); sel = 0; draw(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === "Enter") pick(sel);
    else if (e.key === "Escape") { items = []; draw(); input.blur(); }
  });
  list.addEventListener("mousedown", (e) => { const li = e.target.closest("li"); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
  input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 120));
  input.addEventListener("focus", () => { if (items.length) list.hidden = false; });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
}

boot();
