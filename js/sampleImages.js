/* =========================================================
   sampleImages.js — synthetic organoid images for demos
   These are GENERATED pictures (not real microscopy). They let
   you show the full workflow without a real dataset: a stained
   organoid with nuclei, plus different kinds of damage.
   ========================================================= */
const SampleImages = (() => {
  /* seeded random numbers so the same sample always looks the same */
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* fractions of nuclei with each kind of damage */
  const PROFILES = {
    healthy:      { label: "Healthy control",          radius: 0.40, density: 1.00, frag: 0.02, pykn: 0.02, swol: 0.01, irr: 0.01, puncta: 0.00 },
    microcephaly: { label: "Microcephaly-like",        radius: 0.22, density: 0.95, frag: 0.03, pykn: 0.07, swol: 0.01, irr: 0.02, puncta: 0.00 },
    alzheimers:   { label: "Alzheimer's-like",         radius: 0.39, density: 0.85, frag: 0.08, pykn: 0.22, swol: 0.02, irr: 0.03, puncta: 0.55 },
    parkinsons:   { label: "Parkinson's-like",         radius: 0.39, density: 0.42, frag: 0.06, pykn: 0.05, swol: 0.02, irr: 0.03, puncta: 0.04 },
    neurotoxic:   { label: "Neurotoxic injury",        radius: 0.38, density: 0.80, frag: 0.12, pykn: 0.06, swol: 0.17, irr: 0.12, puncta: 0.02 },
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  function mix(p, q, t) {
    const out = {};
    for (const k of Object.keys(p)) out[k] = typeof p[k] === "number" ? lerp(p[k], q[k], t) : p[k];
    return out;
  }

  /* glowing blob (nucleus) */
  function blob(ctx, x, y, rx, ry, rot, rgb, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.65, `rgba(${rgb},${alpha * 0.85})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * kind: healthy | microcephaly | alzheimers | parkinsons | neurotoxic
   * opts.recovery 0..1 moves the picture toward healthy (drug worked)
   * opts.toxic    0..1 moves it toward neurotoxic damage (drug harmed)
   */
  function generate(kind = "healthy", opts = {}) {
    const size = opts.size || 640;
    const seed = opts.seed ?? 7;
    const rand = rng(seed);
    let p = PROFILES[kind] || PROFILES.healthy;
    if (opts.recovery) p = mix(p, PROFILES.healthy, Math.max(0, Math.min(1, opts.recovery)));
    if (opts.toxic) {
      // toxic exposure adds damage on top of whatever the organoid already has
      const t = Math.min(1, opts.toxic);
      p = { ...p,
        frag: lerp(p.frag, Math.max(p.frag, 0.2), t), pykn: lerp(p.pykn, Math.max(p.pykn, 0.2), t),
        swol: lerp(p.swol, 0.18, t), irr: lerp(p.irr, 0.1, t), density: p.density * (1 - 0.4 * t) };
    }

    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#050608";
    ctx.fillRect(0, 0, size, size);

    // organoid outline with a lumpy edge
    const cx = size / 2 + (rand() - 0.5) * size * 0.05;
    const cy = size / 2 + (rand() - 0.5) * size * 0.05;
    const R = p.radius * size;
    const waves = [...Array(5)].map((_, i) => ({ f: i + 2, a: (rand() * 0.06) / (i + 1), ph: rand() * 6.28 }));
    const edge = (a) => R * (1 + waves.reduce((s, w) => s + w.a * Math.sin(w.f * a + w.ph), 0));
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const a = (i / 180) * Math.PI * 2, r = edge(a);
      i ? ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : ctx.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    ctx.closePath();
    const tg = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.05);
    tg.addColorStop(0, "rgb(18,44,40)");
    tg.addColorStop(1, "rgb(26,62,46)");
    ctx.fillStyle = tg;
    ctx.fill();

    const inside = (x, y, margin = 6) => {
      const dx = x - cx, dy = y - cy;
      return Math.hypot(dx, dy) < edge(Math.atan2(dy, dx)) - margin;
    };

    // place nuclei without overlap (spatial hash)
    const minDist = 13.5;
    const cell = minDist;
    const gridMap = new Map();
    const key = (gx, gy) => gx + "," + gy;
    const pts = [];
    function free(x, y) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const arr = gridMap.get(key(gx + i, gy + j));
        if (arr) for (const q of arr) if (Math.hypot(q[0] - x, q[1] - y) < minDist) return false;
      }
      return true;
    }
    function add(x, y) {
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!gridMap.has(k)) gridMap.set(k, []);
      gridMap.get(k).push([x, y]);
      pts.push([x, y]);
    }

    // neural rosettes: rings of nuclei around an empty lumen
    const rosettes = Math.round(2 + rand() * 3 * (R / (0.4 * size)));
    for (let r = 0; r < rosettes; r++) {
      const ang = rand() * 6.28, dist = rand() * R * 0.55;
      const rx = cx + Math.cos(ang) * dist, ry = cy + Math.sin(ang) * dist;
      const ringR = 24 + rand() * 6;
      const n = Math.floor((2 * Math.PI * ringR) / minDist);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = rx + ringR * Math.cos(a), y = ry + ringR * Math.sin(a);
        if (inside(x, y) && free(x, y) && rand() < p.density + 0.1) add(x, y);
      }
    }
    const area = Math.PI * R * R;
    const target = Math.round((area / (minDist * minDist)) * 0.5 * p.density);
    let tries = 0;
    while (pts.length < target && tries < target * 40) {
      tries++;
      const x = cx + (rand() * 2 - 1) * R * 1.1, y = cy + (rand() * 2 - 1) * R * 1.1;
      if (inside(x, y) && free(x, y)) add(x, y);
    }

    // draw nuclei
    ctx.globalCompositeOperation = "lighter";
    const NORMAL = "40,92,150", BRIGHT = "215,235,255", DIM = "34,74,124";
    for (const [x, y] of pts) {
      const u = rand();
      let t = p.frag, kindOf = "ok";
      if (u < t) kindOf = "frag";
      else if (u < (t += p.pykn)) kindOf = "pykn";
      else if (u < (t += p.swol)) kindOf = "swol";
      else if (u < (t += p.irr)) kindOf = "irr";

      if (kindOf === "ok") {
        const r = 5.4 + rand() * 1.0;
        blob(ctx, x, y, r, r * (0.85 + rand() * 0.15), rand() * 3.14, NORMAL, 0.95);
      } else if (kindOf === "pykn") {
        blob(ctx, x, y, 3.1, 3.1, 0, BRIGHT, 1);
        blob(ctx, x, y, 2.2, 2.2, 0, BRIGHT, 1);
      } else if (kindOf === "frag") {
        const n = 2 + Math.floor(rand() * 2);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.28 + rand();
          blob(ctx, x + Math.cos(a) * 4.5, y + Math.sin(a) * 4.5, 2.4, 2.4, 0, DIM, 0.95);
        }
      } else if (kindOf === "swol") {
        const r = 10 + rand() * 1.5;
        blob(ctx, x, y, r, r * 0.95, 0, DIM, 0.9);
      } else {
        blob(ctx, x, y, 10, 3.6, rand() * 3.14, NORMAL, 0.95);
      }
    }

    // aggregate-like puncta (bright specks between cells)
    const nPuncta = Math.round(pts.length * p.puncta * 0.45);
    for (let i = 0; i < nPuncta; i++) {
      let x, y, k = 0;
      do { x = cx + (rand() * 2 - 1) * R; y = cy + (rand() * 2 - 1) * R; k++; } while ((!inside(x, y, 10) || !free(x, y)) && k < 50);
      blob(ctx, x, y, 2.6, 2.6, 0, "255,90,230", 1);
    }
    ctx.globalCompositeOperation = "source-over";

    // camera noise
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * 14;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  return { generate, PROFILES };
})();
