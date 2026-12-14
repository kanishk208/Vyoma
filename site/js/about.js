// About: what Vyoma is, how numbers get in, credits.
import { esc, reveal, footer } from "./util.js";
import { REPO_URL, SURVEYS } from "./config.js";

export function render(el, _args, DATA) {
  const c = DATA.counts;
  el.innerHTML = `
    <div class="page">
      <div class="eyebrow reveal">About</div>
      <h1 class="display reveal">The sky is <em>the catalog.</em></h1>
      <div class="prose">
        <p class="reveal"><strong>Vyoma</strong> (व्योम, Sanskrit for sky) is a free, open atlas of cosmology results.
          Every galaxy, supernova and lens that a published measurement depends on is marked on the sky, and every measurement
          links back to the paper it came from.</p>
        <p class="reveal">It starts with one question: how fast is the universe expanding? There are ${c.records} measurements of the
          Hubble constant here so far. Next come the clumpiness of matter (S₈) and the nature of dark energy.</p>
      </div>

      <div class="section">
        <div class="section-head reveal"><h2 class="h2">How a number <em>gets in</em></h2></div>
        <div class="steps">
          <div class="step reveal"><div class="n">01</div><div class="t">Read from the paper</div>
            <p>Someone enters the value exactly as the paper states it, with its method, data and assumptions.</p></div>
          <div class="step reveal"><div class="n">02</div><div class="t">Checked by machine</div>
            <p>The entry is validated, and the value is compared against the paper's abstract on arXiv.</p></div>
          <div class="step reveal"><div class="n">03</div><div class="t">Checked by a person</div>
            <p>A second reader verifies it against the paper. Only then is it marked verified.</p></div>
        </div>
        <p class="faint small reveal" style="margin-top:20px">${c.verified} of ${c.records} measurements have passed step three. Until they do, treat each as a pointer to its paper.</p>
      </div>

      <div class="section">
        <div class="section-head reveal"><h2 class="h2">Three <em>rules</em></h2></div>
        <div class="steps">
          <div class="step reveal"><div class="t">One unit</div><p>Every Hubble constant is in km/s/Mpc. The paper's own wording is always kept.</p></div>
          <div class="step reveal"><div class="t">No conversions across models</div><p>A result that assumes one cosmology is never rewritten into another.</p></div>
          <div class="step reveal"><div class="t">Nothing hidden</div><p>If Vyoma computed anything itself, such as combining error bars, the record says so.</p></div>
        </div>
      </div>

      <div class="section">
        <div class="section-head reveal"><h2 class="h2">Open <em>data</em></h2></div>
        <div class="prose"><p class="reveal">Everything is downloadable as CSV, JSON or BibTeX, and the whole atlas is one file,
          <a class="link" href="data/vyoma.json">vyoma.json</a>. The records live as plain text in a
          <a class="link" href="${REPO_URL}" target="_blank" rel="noopener">public repository</a>, where anyone can propose a correction.</p></div>
      </div>

      <div class="section">
        <div class="section-head reveal"><h2 class="h2"><em>With thanks</em></h2></div>
        <div class="credits reveal">
          <div><b>Aladin Lite</b>Sky viewer by CDS, Strasbourg Astronomical Observatory</div>
          <div><b>SIMBAD, NED, VizieR</b>Object names, types and positions</div>
          <div><b>arXiv</b>Paper metadata and abstracts</div>
          ${SURVEYS.map((s) => `<div><b>${esc(s.label)}</b>${esc(s.credit)}</div>`).join("")}
          <div><b>H₀ compilation</b>The 88-measurement list in arXiv:2601.00650, used for cross-checking</div>
        </div>
      </div>
    </div>
    ${footer(DATA)}`;
  reveal(el);
}
