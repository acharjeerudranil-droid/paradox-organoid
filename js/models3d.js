/* =========================================================
   models3d.js — builds the dots for our 3D models
   1. buildBrain()    : a glowing human brain (welcome page)
   2. buildOrganoid() : a mini-brain (organoid) built from the
                        numbers our image analysis measured
   Each dot = { x, y, z, r (size), color, layer }
   ========================================================= */
const Models3D = (() => {
  // same random numbers every time (so the model doesn't jump around)
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // random direction on a sphere
  function randDir(rand) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    return { x: s * Math.cos(a), y: u, z: s * Math.sin(a) };
  }
  // connect each dot to its nearest neighbours (makes the network lines)
  function connect(points, maxDist, perPoint, filter) {
    const cell = maxDist, grid = new Map(), links = [];
    const key = (x, y, z) => `${x},${y},${z}`;
    points.forEach((p, i) => {
      if (filter && !filter(p)) return;
      const k = key(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    const seen = new Set();
    points.forEach((p, i) => {
      if (filter && !filter(p)) return;
      const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell), gz = Math.floor(p.z / cell);
      const near = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        for (const j of grid.get(key(gx + a, gy + b, gz + c)) || []) {
          if (j === i) continue;
          const q = points[j], d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
          if (d < maxDist) near.push([d, j]);
        }
      }
      near.sort((m, n) => m[0] - n[0]);
      for (const [, j] of near.slice(0, perPoint)) {
        const id = i < j ? i + "-" + j : j + "-" + i;
        if (!seen.has(id)) { seen.add(id); links.push([i, j]); }
      }
    });
    return links;
  }

  /* ================= 1. THE BRAIN (welcome page) ================= */
  const BRAIN_COLORS = ["#22d3ee", "#38bdf8", "#67e8f9", "#818cf8", "#a78bfa", "#2dd4bf"];
  function buildBrain(count = 1500, seed = 4) {
    const rand = rng(seed);
    const pts = [];
    const colorFor = (x, z) => {
      const t = Math.max(0, Math.min(1, (z + 0.9) / 1.8 + (rand() - 0.5) * 0.35));
      return BRAIN_COLORS[Math.min(5, Math.floor((1 - t) * 4 + rand() * 2))];
    };
    // two halves (hemispheres) with folds (wrinkles)
    for (let i = 0; i < count * 0.8; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const d = randDir(rand);
      const theta = Math.atan2(d.z, d.x), phi = Math.acos(d.y);
      const fold = 1 + 0.07 * Math.sin(9 * theta + 3 * phi) * Math.cos(7 * phi) + 0.03 * Math.sin(17 * phi);
      const depth = rand() < 0.12 ? 0.6 + rand() * 0.3 : 0.97 + rand() * 0.05;
      let x = side * 0.3 + d.x * 0.5 * fold * depth;
      let y = 0.08 + d.y * 0.52 * fold * depth;
      const z = d.z * 0.82 * fold * depth;
      if (x * side < 0.035) x = side * (0.035 + rand() * 0.02);   // gap between the halves
      if (y < -0.3) y = -0.3 + (y + 0.3) * 0.35;                   // flatter underneath
      pts.push({ x, y, z, r: 0.016 + rand() * 0.012, color: colorFor(x, z), layer: "cerebrum" });
    }
    // cerebellum (the small striped part at the back)
    for (let i = 0; i < count * 0.14; i++) {
      const d = randDir(rand);
      const k = 1 + 0.07 * Math.sin(40 * d.y);
      pts.push({ x: d.x * 0.4 * k, y: -0.36 + d.y * 0.19 * k, z: -0.58 + d.z * 0.27 * k,
        r: 0.014 + rand() * 0.01, color: rand() < 0.5 ? "#a78bfa" : "#c084fc", layer: "cerebellum" });
    }
    // brain stem
    for (let i = 0; i < count * 0.06; i++) {
      const a = rand() * Math.PI * 2, t = rand();
      pts.push({ x: Math.cos(a) * 0.1, y: -0.35 - t * 0.55, z: -0.25 - t * 0.12 + Math.sin(a) * 0.1,
        r: 0.014, color: "#2dd4bf", layer: "stem" });
    }
    return {
      points: pts,
      links: connect(pts, 0.13, 2),
      activity: 1.6,
      hotspots: [
        { pos: { x: 0.35, y: 0.62, z: 0.25 }, label: "Cerebrum", layer: "cerebrum" },
        { pos: { x: 0, y: -0.38, z: -0.85 }, label: "Cerebellum", layer: "cerebellum" },
        { pos: { x: 0, y: -0.9, z: -0.37 }, label: "Brain stem", layer: "stem" },
      ],
    };
  }

  /* ================= 2. THE ORGANOID (dashboard) ================= */
  const COLORS = {
    healthy: "#34d399", fragmented: "#fb7185", pyknotic: "#fb923c", swollen: "#f472b6",
    irregular: "#facc15", stem: "#a78bfa", lumen: "#38bdf8", aggregate: "#e879f9",
    electrode: "#fbbf24",
  };

  // the parts we explain when someone clicks a number
  const PARTS = [
    { layer: "neurons", title: "Healthy neurons",
      text: "Green dots are healthy brain cells. The thin lines are their connections, and the moving sparks are signals (neurons \"talking\").",
      fact: "More green = healthier organoid." },
    { layer: "damaged", title: "Damaged neurons",
      text: "Red, orange, pink and yellow dots are damaged cells our analysis found: broken, shrunk, swollen or oddly shaped.",
      fact: "The number of these comes from your real image." },
    { layer: "rosettes", title: "Neural rosettes",
      text: "Flower-like rings where new brain cells are made. They are a sign the organoid is growing like a real developing brain.",
      fact: "Real organoids show these rings under the microscope." },
    { layer: "lumen", title: "Ventricles (fluid spaces)",
      text: "The blue glow in the middle of each rosette is a small fluid-filled space, like the ventricles in a real brain.",
      fact: "Neurons are born around these spaces." },
    { layer: "stem", title: "Stem cells",
      text: "Purple dots are young cells (progenitors) that can still become neurons.",
      fact: "Some drugs work by helping these cells grow." },
    { layer: "aggregates", title: "Protein clumps",
      text: "Pink specks are tiny clumps between cells. Clumps like these are a typical sign of Alzheimer's-type damage.",
      fact: "A good drug should reduce them." },
    { layer: "skin", title: "Outer surface",
      text: "The organoid is a small 3D ball of tissue, a few millimetres wide, grown from human stem cells.",
      fact: "That is why it is called a \"mini-brain\"." },
    { layer: "mea", title: "MEA chip",
      text: "The organoid sits on a chip with tiny electrodes. When neurons fire, the electrodes light up. This measures if the brain cells actually WORK.",
      fact: "MEA = microelectrode array." },
  ];

  /**
   * summary: numbers from OrganoidAnalysis.summarize()
   * Built from the 2D measurements: the 3D model is a visual model,
   * not a true 3D scan (that would need images at many depths).
   */
  function buildOrganoid(summary, seed = 11) {
    const rand = rng(seed);
    const pts = [], lines = [], hotspots = [];
    const size = summary.fillsFrame ? 1 : Math.max(0.6, Math.min(1, Math.sqrt(summary.organoidFraction / 0.45)));
    const R = 0.95 * size;
    const bumps = [...Array(4)].map((_, i) => ({ f: i + 2, a: 0.05 / (i + 1), ph: rand() * 6 }));
    const surface = (d) => R * (1 + bumps.reduce((s, b) => s + b.a * Math.sin(b.f * Math.atan2(d.z, d.x) + b.ph) * Math.sin(b.f * Math.acos(d.y)), 0));

    // rosettes (rings with a fluid space in the middle)
    const nRos = size < 0.75 ? 2 : 4;
    const rosettes = [];
    let tries = 0;
    for (let k = 0; k < nRos && tries < 200; tries++) {
      const d = randDir(rand), dist = R * (0.3 + rand() * 0.2);
      const c = { x: d.x * dist, y: d.y * dist * 0.8, z: d.z * dist };
      if (rosettes.some((o) => Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 0.5 * size)) continue; // keep them apart
      k++;
      rosettes.push(c);
      pts.push({ ...c, r: 0.11 * size, color: COLORS.lumen, layer: "lumen", alpha: 0.55 });
      for (let i = 0; i < 26; i++) {
        const dd = randDir(rand), rr = 0.16 * size + rand() * 0.04;
        pts.push({ x: c.x + dd.x * rr, y: c.y + dd.y * rr, z: c.z + dd.z * rr, r: 0.022, color: COLORS.stem, layer: "stem" });
      }
      // the ring itself (neurons lining up around the space)
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2, rr = 0.24 * size;
        pts.push({ x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr * 0.9, z: c.z + Math.sin(a * 2) * 0.03,
          r: 0.028, color: COLORS.healthy, layer: "rosettes" });
      }
    }

    // neurons in the outer layer; how many are damaged comes from the analysis
    const n = Math.round(420 * Math.max(0.35, Math.min(1.15, summary.coverage / 0.2)) * size);
    const share = {
      fragmented: summary.fragPct / 100, pyknotic: summary.pyknPct / 100,
      swollen: summary.swolPct / 100, irregular: (summary.irrPct + (summary.manualPct || 0)) / 100,
    };
    const neuronIdx = [];
    for (let i = 0; i < n; i++) {
      const d = randDir(rand), s = surface(d) * (0.55 + Math.pow(rand(), 0.6) * 0.42);
      const p = { x: d.x * s, y: d.y * s, z: d.z * s, r: 0.03 + rand() * 0.01, color: COLORS.healthy, layer: "neurons", kind: "healthy" };
      const u = rand();
      let acc = 0;
      for (const [kind, f] of Object.entries(share)) {
        acc += f;
        if (u < acc) { p.kind = kind; p.color = COLORS[kind]; p.layer = "damaged"; break; }
      }
      if (p.kind === "swollen") p.r = 0.05;
      if (p.kind === "pyknotic") p.r = 0.02;
      p.baseColor = p.color; p.baseKind = p.kind;
      neuronIdx.push(pts.length);
      pts.push(p);
      if (p.kind === "fragmented") {               // broken cells = little pieces around it
        for (let j = 0; j < 2; j++) {
          pts.push({ x: p.x + (rand() - 0.5) * 0.07, y: p.y + (rand() - 0.5) * 0.07, z: p.z + (rand() - 0.5) * 0.07,
            r: 0.016, color: COLORS.fragmented, layer: "damaged", kind: "piece", parent: pts.length - 1 - j, baseColor: COLORS.fragmented });
        }
      }
    }

    // protein clumps (only if the image had them)
    const nAgg = Math.round(n * Math.min(0.25, summary.punctaPer100 / 100) * 1.2);
    for (let i = 0; i < nAgg; i++) {
      const d = randDir(rand), s = surface(d) * (0.5 + rand() * 0.45);
      pts.push({ x: d.x * s, y: d.y * s, z: d.z * s, r: 0.014, color: COLORS.aggregate, layer: "aggregates", alpha: 1 });
    }

    // outer skin: a wire globe
    for (let lat = -60; lat <= 60; lat += 30) {
      const ring = [];
      for (let a = 0; a <= 360; a += 10) {
        const d = { x: Math.cos(lat * Math.PI / 180) * Math.cos(a * Math.PI / 180), y: Math.sin(lat * Math.PI / 180), z: Math.cos(lat * Math.PI / 180) * Math.sin(a * Math.PI / 180) };
        const s = surface(d) * 1.03;
        ring.push({ x: d.x * s, y: d.y * s, z: d.z * s });
      }
      lines.push({ pts: ring, layer: "skin", color: "103,232,249", alpha: 0.18 });
    }
    for (let a = 0; a < 180; a += 30) {
      const ring = [];
      for (let b = 0; b <= 360; b += 10) {
        const d = { x: Math.cos(b * Math.PI / 180) * Math.cos(a * Math.PI / 180), y: Math.sin(b * Math.PI / 180), z: Math.cos(b * Math.PI / 180) * Math.sin(a * Math.PI / 180) };
        const s = surface(d) * 1.03;
        ring.push({ x: d.x * s, y: d.y * s, z: d.z * s });
      }
      lines.push({ pts: ring, layer: "skin", color: "103,232,249", alpha: 0.1 });
    }

    // MEA chip under the organoid: a plate with an 8×8 grid of electrodes
    const chipY = -R - 0.28, half = 1.05;
    lines.push({ pts: [{ x: -half, y: chipY, z: -half }, { x: half, y: chipY, z: -half }, { x: half, y: chipY, z: half }, { x: -half, y: chipY, z: half }],
      closed: true, layer: "mea", color: "251,191,36", alpha: 0.45 });
    const electrodes = [];
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const e = { x: -0.84 + i * 0.24, y: chipY, z: -0.84 + j * 0.24, r: 0.022, color: COLORS.electrode, layer: "mea", alpha: 0.5 };
      electrodes.push(pts.length);
      pts.push(e);
    }
    for (let i = 0; i < 8; i++) {
      lines.push({ pts: [{ x: -0.84 + i * 0.24, y: chipY, z: -0.95 }, { x: -0.84 + i * 0.24, y: chipY, z: 0.95 }], layer: "mea", color: "251,191,36", alpha: 0.12 });
    }

    // network connections between neurons
    const links = connect(pts, 0.2 * size + 0.05, 2, (p) => p.layer === "neurons" || p.layer === "damaged" || p.layer === "rosettes");

    // numbered labels (positions taken from real dots of each part)
    const pick = (fn) => pts.find(fn);
    const healthyDot = pick((p) => p.layer === "neurons" && p.z > 0.3) || pick((p) => p.layer === "neurons");
    const damagedDot = pick((p) => p.layer === "damaged" && p.kind !== "piece" && p.z > 0.2) || pick((p) => p.layer === "damaged");
    const aggDot = pick((p) => p.layer === "aggregates");
    const r0 = rosettes[0], r1 = rosettes[1] || rosettes[0], r2 = rosettes[2] || rosettes[0];
    const list = [
      healthyDot && { part: 0, pos: healthyDot },
      damagedDot && { part: 1, pos: damagedDot },
      { part: 2, pos: { x: r0.x + 0.24 * size, y: r0.y, z: r0.z } },
      { part: 3, pos: r1 },
      { part: 4, pos: { x: r2.x, y: r2.y + 0.17 * size, z: r2.z } },
      aggDot && { part: 5, pos: aggDot },
      { part: 6, pos: { x: 0, y: R * 1.03, z: 0 } },
      { part: 7, pos: pts[electrodes[27]] },
    ].filter(Boolean);
    list.forEach((h, i) => hotspots.push({ num: i + 1, part: h.part, layer: PARTS[h.part].layer, pos: { x: h.pos.x, y: h.pos.y, z: h.pos.z }, label: "" }));

    // healthier organoids "talk" more
    const activity = 0.6 + 1.2 * (1 - summary.defectPct / 100);
    return { points: pts, links, lines, hotspots, activity, electrodes, neuronIdx, size };
  }

  /**
   * Show a drug's effect on the model (animated).
   * structural / functional: scores from −100 to 100
   */
  function applyTreatment(viewer, scene, structural, functional) {
    const pts = scene.points;
    // 1. go back to the untreated look
    for (const i of scene.neuronIdx) {
      const p = pts[i];
      p.kind = p.baseKind; viewer.setColor(p, p.baseColor);
      p.layer = p.kind === "healthy" ? "neurons" : "damaged";
    }
    for (const p of pts) {
      if (p.kind === "piece") { viewer.setColor(p, p.baseColor); p.alpha = 1; }
      if (p.layer === "aggregates") p.alpha = 1;
    }
    if (structural === null) { viewer.activity = scene.activity; return; }

    const S = Math.max(-100, Math.min(100, structural)) / 100;
    const damaged = scene.neuronIdx.filter((i) => pts[i].baseKind !== "healthy");
    const healthy = scene.neuronIdx.filter((i) => pts[i].baseKind === "healthy");
    if (S > 0) {
      // some damaged cells heal → turn green (pieces fade away)
      damaged.slice(0, Math.round(damaged.length * S)).forEach((i, k) => {
        setTimeout(() => {
          const p = pts[i];
          p.kind = "healthy"; p.layer = "neurons"; viewer.setColor(p, COLORS.healthy);
          pts.forEach((q) => { if (q.parent === i) q.alpha = 0; });
        }, k * 12);
      });
      let k = 0;
      for (const p of pts) if (p.layer === "aggregates" && k++ < Math.round(pts.filter((q) => q.layer === "aggregates").length * S)) p.alpha = 0.05;
    } else if (S < 0) {
      // a harmful drug damages more cells → turn red
      healthy.slice(0, Math.round(healthy.length * -S * 0.6)).forEach((i, k) => {
        setTimeout(() => {
          const p = pts[i];
          p.kind = "fragmented"; p.layer = "damaged"; viewer.setColor(p, COLORS.fragmented);
        }, k * 8);
      });
    }
    const F = functional === null || functional === undefined ? S : Math.max(-1, Math.min(1, functional / 100));
    viewer.activity = Math.max(0.15, scene.activity * (1 + F));
  }

  return { buildBrain, buildOrganoid, applyTreatment, PARTS, COLORS };
})();
