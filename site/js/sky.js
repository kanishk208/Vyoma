// Sky: Aladin Lite v3, result layers, object panel, intro.
import { SURVEYS, CUTOUT_SURVEY, REPO_URL } from "./config.js";
import { esc, label, methodColor, fmtValue, METHOD_ORDER, href, replaceParams, plainType } from "./util.js";

let DATA, aladin = null, initPromise = null, baseCat = null, identifyCat = null;
const layerCats = new Map();
const active = new Set();
let surveyKey = "dss", identify = false, openObj = null, lastHash = null;
const $ = (s) => document.querySelector(s);

export function show(params, D) {
  DATA = D;
  if (!initPromise) {
    initPromise = init().catch((e) => {
      console.error(e);
      $("#aladin").innerHTML = `<div class="intro"><div class="intro-inner"><p class="tag">The sky could not load.</p>
        <p class="sub">Aladin Lite and the survey images stream from the CDS servers, so an internet connection is needed.</p>
        <div class="go"><a class="btn" href="#/results">See the measurements <span class="arr">→</span></a></div></div></div>`;
      throw e;
    });
  }
  initPromise.then(() => apply(params)).catch(() => {});
}
export function hide() { lastHash = null; }

function waitForAladin(timeoutMs = 15000) {
  return new Promise((res, rej) => {
    const t0 = performance.now();
    (function poll() {
      if (window.A?.init) return res(window.A);
      if (performance.now() - t0 > timeoutMs) return rej(new Error("Aladin Lite did not load"));
      setTimeout(poll, 100);
    })();
  });
}

async function init() {
  buildUI();
  maybeIntro();
  const A = await waitForAladin();
  await A.init;
  aladin = A.aladin("#aladin", {
    survey: SURVEYS[0].id, fov: 180, target: "184.74 47.30", projection: "AIT", cooFrame: "ICRSd",
    showReticle: false, showZoomControl: true, showFullscreenControl: false, showLayersControl: false,
    showGotoControl: false, showSimbadPointerControl: false, showCooGridControl: false, showSettingsControl: false,
    showShareControl: false, showProjectionControl: false, showFrame: false, showCooLocation: false, showFov: false,
    showContextMenu: false,
  });
  baseCat = A.catalog({ name: "Vyoma", sourceSize: 9, shape: "square", color: "rgba(236,230,218,0.85)" });
  aladin.addCatalog(baseCat);
  baseCat.addSources(Object.values(DATA.objects).filter((o) => o.ra != null).map((o) => A.source(o.ra, o.dec, { name: o.name, vyoma_id: o.id })));
  if (!$("#sky-intro").hidden) baseCat.hide(); // markers appear when the intro lifts
  identifyCat = A.catalog({ name: "Here", sourceSize: 16, shape: "cross", color: "#ffb454" });
  aladin.addCatalog(identifyCat);

  aladin.on("objectClicked", (obj) => { const id = obj?.data?.vyoma_id; if (id) openObject(id, { goto: false }); });
  aladin.on("click", (e) => { if (identify && e && !e.isDragging && e.ra != null) identifyAt(e.ra, e.dec); });

  const ro = $(".sky-readout");
  const fmtFov = (f) => (f >= 1 ? `${f.toFixed(1)}°` : f * 60 >= 1 ? `${(f * 60).toFixed(1)}′` : `${(f * 3600).toFixed(0)}″`);
  const showPos = (ra, dec) => { ro.textContent = `${ra.toFixed(3)}°  ${dec >= 0 ? "+" : ""}${dec.toFixed(3)}°    ${fmtFov(aladin.getFov()[0])}`; };
  aladin.on("mouseMove", (e) => e?.ra != null && showPos(e.ra, e.dec));
  aladin.on("zoomChanged", () => showPos(...aladin.getRaDec()));
  aladin.on("positionChanged", (p) => p?.ra != null && showPos(p.ra, p.dec));
  showPos(...aladin.getRaDec());
}

// ---- UI chrome ------------------------------------------------------------------------
const layerRecords = () => DATA.records.filter((r) => (r.layer_objects.length || r.footprint) && !r.superseded_by.length);

function buildUI() {
  const ui = $("#sky-ui");
  const groups = METHOD_ORDER.map((m) => ({ m, recs: layerRecords().filter((r) => r.method === m).sort((a, b) => b.year - a.year) })).filter((g) => g.recs.length);
  ui.innerHTML = `
    <div class="sky-tools">
      <button id="layers-btn" aria-pressed="false" aria-expanded="false"><span class="sq"></span>Layers <span class="count" id="layer-count"></span></button>
      <button id="identify-btn" aria-pressed="false" title="Click anywhere on the sky to ask SIMBAD what is there"><span class="sq"></span>Identify</button>
    </div>
    <div class="drawer" id="drawer">
      ${groups.map((g) => `<div class="grp">${esc(DATA.vocab.methods[g.m].label)}</div>
        ${g.recs.map((r) => `<div class="layer" role="button" tabindex="0" data-layer="${esc(r.id)}" aria-pressed="false">
          <span class="sw" style="background:${methodColor(r.method)}"></span><span>${esc(label(r))}</span>
          <span class="n">${r.footprint?.type === "allsky" ? "sky" : r.layer_objects.length}</span></div>`).join("")}`).join("")}
      <div class="hint">Squares are the objects a result uses. Diamonds are its distance anchors.</div>
    </div>
    <div class="sky-surveys" id="surveys"><span class="lbl">See the sky in</span>
      ${SURVEYS.map((s) => `<button data-s="${s.key}" aria-pressed="${s.key === surveyKey}">${esc(s.short)}</button>`).join("")}</div>
    <div class="sky-credit" id="credit"></div>
    <div class="sky-readout"></div>`;
  const drawer = $("#drawer");
  $("#layers-btn").addEventListener("click", (e) => {
    const open = !drawer.classList.contains("open");
    drawer.classList.toggle("open", open);
    e.currentTarget.setAttribute("aria-pressed", open);
    e.currentTarget.setAttribute("aria-expanded", open);
    if (open) hideIntro();
  });
  $("#identify-btn").addEventListener("click", (e) => {
    identify = !identify;
    e.currentTarget.setAttribute("aria-pressed", identify);
  });
  const toggle = (el) => {
    const id = el.dataset.layer;
    if (active.has(id)) disableLayer(id);
    else { enableLayer(id); frameRecord(DATA.byId[id]); }
    syncUrl();
  };
  drawer.addEventListener("click", (e) => { const l = e.target.closest(".layer"); if (l) toggle(l); });
  drawer.addEventListener("keydown", (e) => { const l = e.target.closest(".layer"); if (l && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(l); } });
  $("#surveys").addEventListener("click", (e) => {
    const k = e.target.dataset?.s;
    if (!k) return;
    setSurvey(k);
    const s = SURVEYS.find((x) => x.key === k);
    if (s.fly && aladin) { aladin.gotoRaDec(s.fly.ra, s.fly.dec); aladin.setFoV(s.fly.fov); }
  });
  setSurvey(surveyKey);
}

function setSurvey(key) {
  const s = SURVEYS.find((x) => x.key === key) || SURVEYS[0];
  surveyKey = s.key;
  document.querySelectorAll("#surveys button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === s.key));
  $("#credit").textContent = s.credit;
  if (!aladin) return;
  if (typeof aladin.setImageSurvey === "function") aladin.setImageSurvey(s.id);
  else aladin.setBaseImageLayer(s.id);
}

function updateLayerUI() {
  document.querySelectorAll(".layer").forEach((l) => l.setAttribute("aria-pressed", active.has(l.dataset.layer)));
  $("#layer-count").textContent = active.size ? active.size : "";
}

function syncUrl() {
  const p = {};
  if (active.size) p.layer = [...active].join(",");
  if (openObj) p.obj = openObj;
  lastHash = href("sky", null, p);
  replaceParams("sky", null, p);
}

// ---- layers -----------------------------------------------------------------------------
function enableLayer(id) {
  if (active.has(id) || !aladin) return;
  const r = DATA.byId[id];
  if (!r) return;
  const color = methodColor(r.method);
  const made = [];
  const calib = new Set(r.calibrators);
  const mk = (ids, shape, size) => {
    const pts = ids.map((i) => DATA.objects[i]).filter((o) => o?.ra != null);
    if (!pts.length) return;
    const cat = A.catalog({ name: label(r), sourceSize: size, shape, color, displayLabel: true, labelColumn: "name",
      labelColor: color, labelFont: "12px Inter, system-ui, sans-serif" });
    aladin.addCatalog(cat);
    cat.addSources(pts.map((o) => A.source(o.ra, o.dec, { name: o.name, vyoma_id: o.id })));
    made.push(cat);
  };
  mk(r.layer_objects.filter((i) => !calib.has(i)), "square", 15);
  mk(r.layer_objects.filter((i) => calib.has(i)), "rhomb", 20);
  const fp = r.footprint;
  if (fp?.type === "circle") {
    const ov = A.graphicOverlay({ color, lineWidth: 1.5 });
    aladin.addOverlay(ov);
    ov.add(A.circle(fp.ra, fp.dec, fp.radius_deg));
    made.push(ov);
  } else if (fp?.type === "moc" && fp.url) {
    const moc = A.MOCFromURL(fp.url, { color, opacity: 0.2, lineWidth: 1 });
    aladin.addMOC(moc);
    made.push(moc);
  }
  layerCats.set(id, made);
  active.add(id);
  updateLayerUI();
}
function disableLayer(id) {
  for (const c of layerCats.get(id) || []) {
    try { typeof aladin.removeLayer === "function" ? aladin.removeLayer(c) : c.hide(); } catch { c.hide?.(); }
  }
  layerCats.delete(id);
  active.delete(id);
  updateLayerUI();
}
const clearLayers = () => [...active].forEach(disableLayer);

const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
function angSep(a, b) {
  const s = Math.sin(rad(a.dec)) * Math.sin(rad(b.dec)) + Math.cos(rad(a.dec)) * Math.cos(rad(b.dec)) * Math.cos(rad(a.ra - b.ra));
  return deg(Math.acos(Math.min(1, Math.max(-1, s))));
}
const fovFor = (o) => ({ "satellite-galaxy": 16, galaxy: 0.35, "lensed-quasar": 0.03, "lensed-supernova": 0.06, "gw-host": 0.12 })[o.kind] ?? 0.4;

function framePoints(objs) {
  if (!objs.length) return;
  if (objs.length === 1) { aladin.gotoRaDec(objs[0].ra, objs[0].dec); aladin.setFoV(fovFor(objs[0])); return; }
  let x = 0, y = 0, z = 0;
  for (const o of objs) { x += Math.cos(rad(o.dec)) * Math.cos(rad(o.ra)); y += Math.cos(rad(o.dec)) * Math.sin(rad(o.ra)); z += Math.sin(rad(o.dec)); }
  const c = { ra: (deg(Math.atan2(y, x)) + 360) % 360, dec: deg(Math.atan2(z, Math.hypot(x, y))) };
  aladin.gotoRaDec(c.ra, c.dec);
  aladin.setFoV(Math.min(360, Math.max(1, Math.max(...objs.map((o) => angSep(c, o))) * 2.6)));
}
function frameRecord(r) {
  if (!r) return;
  if (r.footprint?.type === "allsky") { if (r.footprint.survey) setSurvey(r.footprint.survey); aladin.setFoV(360); return; }
  if (r.footprint?.type === "circle") { aladin.gotoRaDec(r.footprint.ra, r.footprint.dec); aladin.setFoV(r.footprint.radius_deg * 3); return; }
  framePoints(r.layer_objects.map((i) => DATA.objects[i]));
}

// ---- URL state ---------------------------------------------------------------------------
function apply(params) {
  const h = location.hash || "#/sky";
  if (h === lastHash) return;
  lastHash = h;
  if (params.survey) setSurvey(params.survey);
  if (params.layer) {
    clearLayers();
    const ids = params.layer.split(",").filter((i) => DATA.byId[i]);
    ids.forEach(enableLayer);
    if (ids.length === 1) frameRecord(DATA.byId[ids[0]]);
    else framePoints(ids.flatMap((i) => DATA.byId[i].layer_objects.map((o) => DATA.objects[o])));
    hideIntro();
  }
  if (params.obj && DATA.objects[params.obj]) { openObject(params.obj, { goto: !params.layer }); hideIntro(); }
  else if (params.ra && params.dec) {
    aladin.gotoRaDec(+params.ra, +params.dec);
    aladin.setFoV(+params.fov || 0.5);
    identifyAt(+params.ra, +params.dec, { radiusDeg: Math.min(0.05, (+params.fov || 0.5) / 20) });
    hideIntro();
  } else if (params.q) { hideIntro(); resolveName(params.q); }
}

function resolveName(q) {
  const n = q.toLowerCase().replace(/\s+/g, "");
  const hit = Object.values(DATA.objects).find((o) => [o.name, o.main_id, ...(o.aliases || [])].some((x) => String(x || "").toLowerCase().replace(/\s+/g, "") === n));
  if (hit?.ra != null) return openObject(hit.id);
  panel(`<div class="loading">Searching the sky for ${esc(q)}</div>`);
  aladin.gotoObject(q, {
    success: ([ra, dec]) => { aladin.setFoV(0.3); identifyAt(ra, dec, { radiusDeg: 0.01, title: q }); },
    error: () => panel(`<div class="body" style="margin-top:20px"><h2 class="nm">${esc(q)}</h2><p class="empty">No catalog knows this name. Try another designation, or coordinates like 184.74 47.30.</p></div>`),
  });
}

// ---- panel ----------------------------------------------------------------------------------
function panel(html) {
  const p = $("#sky-panel");
  p.innerHTML = `<button class="close" aria-label="Close">×</button>${html}`;
  p.scrollTop = 0;
  requestAnimationFrame(() => p.classList.add("open"));
  p.querySelector(".close").addEventListener("click", () => {
    p.classList.remove("open");
    openObj = null;
    identifyCat?.removeAll?.();
    syncUrl();
  });
  p.querySelectorAll("img").forEach((img) => {
    if (img.complete) img.classList.add("ld");
    else img.addEventListener("load", () => img.classList.add("ld"));
  });
  return p;
}

function cutoutURL(ra, dec, fov) {
  const q = new URLSearchParams({ hips: CUTOUT_SURVEY, width: 520, height: 434, fov: Math.min(fov, 3), projection: "TAN", coordsys: "icrs", ra, dec, format: "jpg", stretch: "linear" });
  return `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?${q}`;
}
function ext(name, ra, dec) {
  const coo = `${ra.toFixed(5)} ${dec >= 0 ? "+" : ""}${dec.toFixed(5)}`;
  const nm = encodeURIComponent(name || coo);
  return `<div class="ext">
    <a href="https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${nm}" target="_blank" rel="noopener">SIMBAD ↗</a>
    <a href="https://ned.ipac.caltech.edu/byname?objname=${nm}" target="_blank" rel="noopener">NED ↗</a>
    <a href="https://sky.esa.int/esasky/?target=${encodeURIComponent(coo)}&fov=0.3" target="_blank" rel="noopener">ESASky ↗</a>
    ${name ? `<a href="https://ui.adsabs.harvard.edu/search/q=${encodeURIComponent(`object:"${name}"`)}" target="_blank" rel="noopener">Papers ↗</a>` : ""}
  </div>`;
}
function roleText(o) {
  const r = o.role || "";
  if (/^SN Ia host/.test(r)) return "Home of a Type Ia supernova, a rung on the cosmic distance ladder";
  if (/^Megamaser/.test(r)) return "Water masers orbit its black hole, giving a direct geometric distance";
  if (/^Time-delay lens/.test(r)) return "A quasar split into several images by a foreground galaxy";
  if (/^Lensed supernova/.test(r)) return "A galaxy cluster that bent a supernova's light into multiple images";
  if (/^Host of GW170817/.test(r)) return "Home of the first neutron-star merger seen in both gravitational waves and light";
  if (/Geometric anchor/.test(r)) return `${o.kind === "satellite-galaxy" ? "A neighbour of the Milky Way" : "A nearby galaxy"} whose distance is measured directly, anchoring the ladder`;
  return r || plainType(o.otype);
}

function openObject(id, { goto = true } = {}) {
  const o = DATA.objects[id];
  if (!o) return;
  openObj = id;
  if (goto && o.ra != null && aladin) { aladin.gotoRaDec(o.ra, o.dec); aladin.setFoV(fovFor(o)); }
  hideIntro();
  const used = o.used_in.map((u) => ({ ...u, r: DATA.byId[u.record] })).filter((u) => u.r).sort((a, b) => a.r.superseded_by.length - b.r.superseded_by.length || b.r.year - a.r.year);
  panel(`
    ${o.ra != null ? `<div class="cut"><img alt="${esc(o.name)}" src="${cutoutURL(o.ra, o.dec, fovFor(o))}"></div>` : `<div style="height:60px"></div>`}
    <div class="body">
      <h2 class="nm">${esc(o.name)}</h2>
      <div class="role">${esc(roleText(o))}</div>
      <div class="facts">
        <div><div class="k">Type</div><div class="v">${esc(plainType(o.otype))}</div></div>
        <div><div class="k">Redshift</div><div class="v num">${o.z != null ? o.z.toPrecision(3) : "—"}</div></div>
        ${o.aliases?.length || o.main_id ? `<div><div class="k">Also</div><div class="v">${esc((o.aliases || [o.main_id]).slice(0, 2).join(", "))}</div></div>` : ""}
        ${o.ra != null ? `<div><div class="k">Position</div><div class="v num">${o.ra.toFixed(2)}° ${o.dec >= 0 ? "+" : ""}${o.dec.toFixed(2)}°</div></div>` : ""}
      </div>
      <div class="sec"><span class="h">Measurements</span><span class="c">${used.length}</span></div>
      <div class="list">${used.map((u) => `<a href="${href("record", u.r.id)}"><span class="sw" style="background:${methodColor(u.r.method)}"></span>
        <span><div class="t">${esc(label(u.r))}</div><div class="s">${u.as === "calibrator" ? "Anchor" : "In sample"}${u.r.superseded_by.length ? " · earlier version" : ""}</div></span>
        <span class="r">${esc(fmtValue(u.r))}</span></a>`).join("")}</div>
      ${o.ra != null ? ext(o.main_id || o.name, o.ra, o.dec) : ""}
    </div>`);
  syncUrl();
}

async function simbadNearest(ra, dec, r) {
  const q = `SELECT TOP 1 main_id, ra, dec, otype, rvz_redshift, DISTANCE(POINT('ICRS', ra, dec), POINT('ICRS', ${ra}, ${dec})) AS dist
    FROM basic WHERE CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', ${ra}, ${dec}, ${r})) = 1 ORDER BY dist ASC`;
  const res = await fetch(`https://simbad.cds.unistra.fr/simbad/sim-tap/sync?${new URLSearchParams({ request: "doQuery", lang: "adql", format: "json", query: q })}`);
  if (!res.ok) throw new Error(`SIMBAD ${res.status}`);
  const j = await res.json();
  if (!j.data?.length) return null;
  return Object.fromEntries(j.metadata.map((m, i) => [m.name, j.data[0][i]]));
}

async function identifyAt(ra, dec, { radiusDeg, title } = {}) {
  const r = radiusDeg ?? Math.min(0.5, Math.max(0.002, aladin.getFov()[0] / 40));
  const near = Object.values(DATA.objects).filter((o) => o.ra != null).map((o) => ({ o, d: angSep(o, { ra, dec }) })).sort((a, b) => a.d - b.d)[0];
  if (near && near.d < Math.max(r, near.o.kind === "satellite-galaxy" ? 3 : 0)) return openObject(near.o.id, { goto: false });
  identifyCat.removeAll();
  identifyCat.addSources([A.source(ra, dec, { name: "" })]);
  panel(`<div class="loading">Asking SIMBAD what is here</div>`);
  try {
    const s = await simbadNearest(ra, dec, r);
    if (!s) {
      panel(`<div class="body" style="margin-top:20px"><h2 class="nm">${esc(title || "Empty sky")}</h2>
        <p class="empty">Nothing catalogued within ${(r * 3600).toFixed(0)}″ of this point.</p>${ext(null, ra, dec)}</div>`);
      return;
    }
    openObj = null;
    identifyCat.removeAll();
    identifyCat.addSources([A.source(s.ra, s.dec, { name: "" })]);
    panel(`<div class="cut"><img alt="${esc(s.main_id)}" src="${cutoutURL(s.ra, s.dec, 0.15)}"></div>
      <div class="body">
        <h2 class="nm">${esc(s.main_id)}</h2>
        <div class="role">${esc(plainType(s.otype))}</div>
        <div class="facts">
          <div><div class="k">Redshift</div><div class="v num">${s.rvz_redshift != null ? (+s.rvz_redshift).toPrecision(3) : "—"}</div></div>
          <div><div class="k">Position</div><div class="v num">${(+s.ra).toFixed(2)}° ${s.dec >= 0 ? "+" : ""}${(+s.dec).toFixed(2)}°</div></div>
        </div>
        <div class="sec"><span class="h">Measurements</span><span class="c">0</span></div>
        <p class="empty">No measurement in Vyoma uses this object yet.
          <a class="link" href="${REPO_URL}/issues/new?title=${encodeURIComponent(`Add a result using ${s.main_id}`)}" target="_blank" rel="noopener">Suggest one</a>.</p>
        ${ext(s.main_id, +s.ra, +s.dec)}
      </div>`);
  } catch (e) {
    panel(`<div class="body" style="margin-top:20px"><h2 class="nm">${esc(title || "Unreachable")}</h2><p class="empty">SIMBAD did not answer (${esc(e.message)}).</p>${ext(title, ra, dec)}</div>`);
  }
}

// ---- intro ---------------------------------------------------------------------------------
function maybeIntro() {
  let seen = false;
  try { seen = sessionStorage.getItem("vyoma-intro") === "1"; } catch {}
  if (seen || location.hash.includes("?")) return;
  const el = $("#sky-intro");
  el.hidden = false;
  el.innerHTML = `<div class="intro-inner">
      <h1 class="big" aria-label="Vyoma">${[..."Vyoma"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</h1>
      <div class="deva reveal in" style="--i:0">व्योम</div>
      <p class="tag reveal in" style="--i:1">The sky is the catalog.</p>
      <p class="sub reveal in" style="--i:2">Every square on this sky is something a measurement of the universe depends on. Click one to see which.</p>
      <div class="go reveal in" style="--i:3">
        <button class="btn primary" data-go="ngc4258">Begin at NGC 4258 <span class="arr">→</span></button>
        <a class="btn" href="#/results">The Hubble tension <span class="arr">→</span></a>
      </div>
    </div>
    <button class="skip" data-go="skip">Explore freely</button>`;
  el.addEventListener("click", (e) => {
    const g = e.target.closest("[data-go]")?.dataset.go;
    if (!g) return;
    hideIntro();
    if (g === "ngc4258") location.hash = href("sky", null, { obj: "ngc4258" });
  });
}
function hideIntro() {
  const el = $("#sky-intro");
  if (el.hidden || el.classList.contains("out")) return;
  try { sessionStorage.setItem("vyoma-intro", "1"); } catch {}
  el.classList.add("out");
  setTimeout(() => { el.hidden = true; baseCat?.show(); }, 600);
}
