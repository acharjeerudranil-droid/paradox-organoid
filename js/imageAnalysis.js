/* =========================================================
   imageAnalysis.js — classical image analysis in the browser
   1. find the organoid (large bright region)
   2. find nuclei / neuron bodies inside it (local threshold)
   3. measure each one (area, brightness, elongation)
   4. flag defective neurons by comparing to the organoid's
      own typical neuron (or to a baseline organoid's)
   No AI model is needed for this part — these are real
   measurements of the uploaded image.
   ========================================================= */
const OrganoidAnalysis = (() => {
  const TYPES = {
    healthy:    { label: "Healthy",               color: [52, 211, 153] },
    fragmented: { label: "Broken into pieces",    color: [251, 113, 133] },
    pyknotic:   { label: "Shrinking & dying",     color: [251, 146, 60] },
    swollen:    { label: "Swollen",               color: [244, 114, 182] },
    irregular:  { label: "Odd shape",             color: [250, 204, 21] },
    manual:     { label: "Marked damaged by you", color: [251, 113, 133] },
    puncta:     { label: "Protein-like clumps",   color: [232, 121, 249] },
    cluster:    { label: "Merged cells (skipped)", color: [148, 163, 184] },
  };
  const DEFECT_TYPES = ["fragmented", "pyknotic", "swollen", "irregular", "manual"];

  /* ---------- image helpers ---------- */
  function fitToCanvas(img, maxSide) {
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, w, h);
    return c;
  }

  // brightest channel works for any stain colour (DAPI blue, GFP green, …)
  function maxChannel(d, n) {
    const g = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = Math.max(d[p], d[p + 1], d[p + 2]);
    return g;
  }

  function boxMean(src, w, h, r) {
    const W = w + 1;
    const I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += src[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        const s = I[(y1 + 1) * W + x1 + 1] - I[y0 * W + x1 + 1] - I[(y1 + 1) * W + x0] + I[y0 * W + x0];
        out[y * w + x] = s / ((x1 - x0 + 1) * (y1 - y0 + 1));
      }
    }
    return out;
  }

  function otsu(values, mask) {
    const hist = new Float64Array(256);
    let n = 0;
    for (let i = 0; i < values.length; i++) {
      if (mask && !mask[i]) continue;
      hist[Math.max(0, Math.min(255, values[i] | 0))]++; n++;
    }
    if (!n) return 128;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  }

  /* 8-connected component labelling */
  function label(mask, w, h) {
    const labels = new Int32Array(w * h);
    const stack = new Int32Array(w * h);
    let count = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || labels[i]) continue;
      count++;
      let sp = 0; stack[sp++] = i; labels[i] = count;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p / w) | 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy; if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx; if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx;
            if (mask[q] && !labels[q]) { labels[q] = count; stack[sp++] = q; }
          }
        }
      }
    }
    return { labels, count };
  }

  function erode(m, w, h) {
    const o = new Uint8Array(m.length);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      o[i] = m[i] && m[i - 1] && m[i + 1] && m[i - w] && m[i + w] ? 1 : 0;
    }
    return o;
  }
  function dilate(m, w, h) {
    const o = new Uint8Array(m.length);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      o[i] = m[i] || m[i - 1] || m[i + 1] || m[i - w] || m[i + w] ? 1 : 0;
    }
    return o;
  }
  function fillHoles(m, w, h) {
    const outside = new Uint8Array(m.length);
    const stack = [];
    const push = (i) => { if (!m[i] && !outside[i]) { outside[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0;
      if (x > 0) push(p - 1); if (x < w - 1) push(p + 1);
      if (y > 0) push(p - w); if (y < h - 1) push(p + w);
    }
    const o = new Uint8Array(m.length);
    for (let i = 0; i < m.length; i++) o[i] = outside[i] ? 0 : 1;
    return o;
  }
  const median = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  function weightedMedian(sizes) {
    if (!sizes.length) return 1;
    const s = [...sizes].sort((a, b) => a - b);
    const total = s.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (const v of s) { acc += v; if (acc >= total / 2) return v; }
    return s[s.length - 1];
  }

  /**
   * Analyse a canvas.
   * opts.imageType  "auto" | "fluorescence" | "brightfield"
   * opts.sensitivity 1–10 (higher = stricter, more neurons flagged)
   * opts.micronsPerPixel optional, for real-world sizes
   * reference: {medArea, medIntensity} of a baseline organoid, so drug-treated
   *            organoids are judged against the same "normal neuron"
   */
  function analyze(canvas, opts = {}, reference = null) {
    const w = canvas.width, h = canvas.height, n = w * h;
    const data = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    let g = maxChannel(data, n);

    // decide image type from the border (bright border = brightfield)
    let imageType = opts.imageType || "auto";
    if (imageType === "auto") {
      let s = 0, k = 0;
      for (let x = 0; x < w; x++) { s += g[x] + g[(h - 1) * w + x]; k += 2; }
      for (let y = 0; y < h; y++) { s += g[y * w] + g[y * w + w - 1]; k += 2; }
      imageType = s / k > 120 ? "brightfield" : "fluorescence";
    }
    if (imageType === "brightfield") for (let i = 0; i < n; i++) g[i] = 255 - g[i];

    // 1. organoid mask
    const big = boxMean(boxMean(g, w, h, 8), w, h, 8);
    const tOrg = otsu(big);
    let org = new Uint8Array(n);
    for (let i = 0; i < n; i++) org[i] = big[i] > tOrg * 0.75 ? 1 : 0;
    const orgLab = label(org, w, h);
    const sizes = new Int32Array(orgLab.count + 1);
    for (let i = 0; i < n; i++) sizes[orgLab.labels[i]]++;
    let bestL = 0;
    for (let l = 1; l <= orgLab.count; l++) if (sizes[l] > sizes[bestL] || !bestL) bestL = l;
    for (let i = 0; i < n; i++) org[i] = orgLab.labels[i] === bestL ? 1 : 0;
    org = fillHoles(org, w, h);
    let orgArea = 0;
    for (let i = 0; i < n; i++) orgArea += org[i];
    const fillsFrame = orgArea / n > 0.85 || orgArea / n < 0.01;
    if (fillsFrame) { org.fill(1); orgArea = n; }

    // 2. nuclei: brighter than their surroundings and than the tissue
    const sm = boxMean(g, w, h, 1);
    const local = boxMean(sm, w, h, 12);
    const tIn = otsu(sm, org);
    const floor = Math.max(25, tIn * 0.55);
    let fg = new Uint8Array(n);
    for (let i = 0; i < n; i++) fg[i] = org[i] && sm[i] > local[i] + 10 && sm[i] > floor ? 1 : 0;
    fg = dilate(erode(fg, w, h), w, h); // remove single-pixel noise
    const { labels, count } = label(fg, w, h);

    // 3. measure every object
    const st = Array.from({ length: count + 1 }, () => ({ a: 0, s: 0, mx: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, x0: 1e9, y0: 1e9, x1: 0, y1: 0 }));
    for (let i = 0; i < n; i++) {
      const l = labels[i]; if (!l) continue;
      const o = st[l], x = i % w, y = (i / w) | 0;
      o.a++; o.s += g[i]; if (g[i] > o.mx) o.mx = g[i]; o.sx += x; o.sy += y; o.sxx += x * x; o.syy += y * y; o.sxy += x * y;
      if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y;
    }
    // "core" size = pixels brighter than half the object's peak. Unlike the raw
    // area, this does not grow just because an object is brighter.
    const core = new Int32Array(count + 1);
    for (let i = 0; i < n; i++) { const l = labels[i]; if (l && g[i] >= st[l].mx * 0.5) core[l]++; }
    const MIN_AREA = 5;
    const comps = [];
    for (let l = 1; l <= count; l++) {
      const o = st[l];
      if (o.a < MIN_AREA) { continue; }
      const cx = o.sx / o.a, cy = o.sy / o.a;
      const vxx = o.sxx / o.a - cx * cx, vyy = o.syy / o.a - cy * cy, vxy = o.sxy / o.a - cx * cy;
      const tr = vxx + vyy, det = vxx * vyy - vxy * vxy;
      const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      const l1 = tr / 2 + disc, l2 = Math.max(0.05, tr / 2 - disc);
      comps.push({
        id: l, area: o.a, size: core[l], cx, cy, mean: o.s / o.a, peak: o.mx, elong: Math.sqrt(l1 / l2),
        bbox: [o.x0, o.y0, o.x1, o.y1],
      });
    }
    const tooSmall = new Set();
    for (let l = 1; l <= count; l++) if (st[l].a < MIN_AREA) tooSmall.add(l);
    for (let i = 0; i < n; i++) if (tooSmall.has(labels[i])) labels[i] = 0;

    // 4. the "typical neuron" for this organoid (or the baseline's)
    // size-weighted median: many tiny fragments/specks can't drag it down
    const ownMedArea = weightedMedian(comps.map((c) => c.size));
    const typical = comps.filter((c) => c.size > ownMedArea * 0.5 && c.size < ownMedArea * 2);
    const ownMedI = median(typical.map((c) => c.peak)); // typical peak brightness
    const ref = reference || { medArea: ownMedArea, medIntensity: ownMedI };

    const result = {
      width: w, height: h, imageType, labels, comps, reference: ref,
      organoid: { areaPx: orgArea, fraction: orgArea / n, diameterPx: 2 * Math.sqrt(orgArea / Math.PI), fillsFrame, mask: org },
      opts: { sensitivity: opts.sensitivity ?? 5, micronsPerPixel: opts.micronsPerPixel || null },
      overrides: {},
    };
    classify(result);
    return result;
  }

  /* label each object; re-run when sensitivity changes */
  function classify(result) {
    const sens = result.opts.sensitivity;
    const k = (sens - 5) / 5; // -0.8 … +1
    const small = 0.36 + 0.12 * k;    // below this × typical area → fragment / condensed
    const large = 2.4 - 0.4 * k;      // above → swollen
    const elongMax = 2.6 - 0.4 * k;   // above → irregular
    const { medArea, medIntensity } = result.reference;
    for (const c of result.comps) {
      const relA = c.size / medArea, relI = c.peak / medIntensity;
      let type;
      if (relA < 0.24 && relI > 1.15) type = "puncta";
      else if (relA > 4) type = "cluster";
      else if (relA < small) type = relI > 1.12 ? "pyknotic" : "fragmented";
      else if (relA > large) type = "swollen";
      else if (c.elong > elongMax) type = "irregular";
      else type = "healthy";
      c.auto = type;
      const ov = result.overrides[c.id];
      c.type = ov === "healthy" ? "healthy" : ov === "defective" ? (DEFECT_TYPES.includes(type) ? type : "manual") : type;
    }
    return result;
  }

  /* click on the image → flip that neuron between healthy and defective */
  function toggleAt(result, x, y) {
    // look for the nearest cell within 8 pixels, so a click just beside a small cell still counts
    let id = 0, best = Infinity;
    const R = 8, cx = Math.round(x), cy = Math.round(y);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = cx + dx, yy = cy + dy, d = dx * dx + dy * dy;
      if (d > R * R || d >= best || xx < 0 || yy < 0 || xx >= result.width || yy >= result.height) continue;
      const l = result.labels[yy * result.width + xx];
      const comp = l && result.comps.find((o) => o.id === l);
      if (comp && comp.type !== "puncta" && comp.type !== "cluster") { id = l; best = d; }
    }
    const c = result.comps.find((o) => o.id === id);
    if (!c || c.type === "puncta" || c.type === "cluster") return null;
    const isDefect = DEFECT_TYPES.includes(c.type);
    result.overrides[c.id] = isDefect ? "healthy" : "defective";
    classify(result);
    return c;
  }

  /* summary numbers used by the dashboard, phenotype and drug scoring */
  function summarize(result) {
    const counts = Object.fromEntries(Object.keys(TYPES).map((t) => [t, 0]));
    let neuronArea = 0;
    for (const c of result.comps) {
      counts[c.type]++;
      if (c.type !== "puncta" && c.type !== "cluster") neuronArea += c.area;
    }
    const neurons = result.comps.filter((c) => c.type !== "puncta" && c.type !== "cluster").length;
    const defective = DEFECT_TYPES.reduce((s, t) => s + counts[t], 0);
    const pct = (v) => (neurons ? (100 * v) / neurons : 0);
    const um = result.opts.micronsPerPixel;
    const orgAreaPx = result.organoid.areaPx;
    return {
      neurons, defective, healthy: counts.healthy,
      defectPct: pct(defective),
      fragPct: pct(counts.fragmented), pyknPct: pct(counts.pyknotic),
      swolPct: pct(counts.swollen), irrPct: pct(counts.irregular), manualPct: pct(counts.manual),
      puncta: counts.puncta, punctaPer100: pct(counts.puncta), clusters: counts.cluster,
      coverage: orgAreaPx ? neuronArea / orgAreaPx : 0,                    // fraction of organoid covered by neurons
      densityPer10k: orgAreaPx ? (neurons / orgAreaPx) * 1e4 : 0,          // neurons per 10,000 px²
      densityPerMm2: um && orgAreaPx ? neurons / (orgAreaPx * um * um * 1e-6) : null,
      organoidFraction: result.organoid.fraction,
      fillsFrame: result.organoid.fillsFrame,
      diameterPx: result.organoid.diameterPx,
      diameterUm: um ? result.organoid.diameterPx * um : null,
      typicalAreaPx: result.reference.medArea,
      counts,
    };
  }

  /* draw the image with coloured outlines on every object */
  function renderOverlay(result, srcCanvas, outCanvas, showOverlay = true) {
    const { width: w, height: h, labels } = result;
    outCanvas.width = w; outCanvas.height = h;
    const ctx = outCanvas.getContext("2d");
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    if (!showOverlay) return;
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const colorOf = new Map(result.comps.map((c) => [c.id, TYPES[c.type].color]));
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, l = labels[i];
      if (!l) continue;
      if (labels[i - 1] !== l || labels[i + 1] !== l || labels[i - w] !== l || labels[i + w] !== l) {
        const col = colorOf.get(l); if (!col) continue;
        const p = i * 4; d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
      }
    }
    // organoid boundary in yellow
    const m = result.organoid.mask;
    if (!result.organoid.fillsFrame) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (m[i] && (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w])) {
        const p = i * 4; d[p] = 34; d[p + 1] = 211; d[p + 2] = 238;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* per-object table for CSV export */
  function toCSV(result) {
    const um = result.opts.micronsPerPixel;
    const rows = [["id", "x_px", "y_px", "area_px", um ? "area_um2" : null, "mean_intensity", "peak_intensity", "elongation", "auto_call", "final_call", "edited_by_researcher"].filter(Boolean)];
    for (const c of result.comps) {
      rows.push([c.id, c.cx.toFixed(1), c.cy.toFixed(1), c.area, um ? (c.area * um * um).toFixed(2) : null,
        c.mean.toFixed(1), c.peak.toFixed(0), c.elong.toFixed(2), c.auto, c.type, result.overrides[c.id] ? "yes" : "no"].filter((v) => v !== null));
    }
    return rows.map((r) => r.join(",")).join("\n");
  }

  return { analyze, classify, summarize, renderOverlay, toggleAt, toCSV, fitToCanvas, TYPES, DEFECT_TYPES };
})();
