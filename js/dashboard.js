/* =========================================================
   dashboard.js — everything that happens after you log in
   Sections: Welcome · Analyze · Drug Lab · Report · History · Learn
   ========================================================= */
(() => {
  const user = Auth.requireUser();
  if (!user) return;

  /* ---------- small helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pct = (v) => v.toFixed(1) + "%";
  const rgb = (c) => `rgb(${c.join(",")})`;
  const TYPES = OrganoidAnalysis.TYPES;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  };
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* everything the page remembers while you use it */
  const state = {
    source: null,            // the picture: { canvas, name, sampleKind }
    result: null,            // full analysis (every cell)
    summary: null,           // the important numbers
    pheno: null,             // disease guess
    scene: null,             // 3D model dots
    dirty3d: false,          // numbers changed → rebuild 3D
    drugs: [], nextDrugId: 1,
    drugResult: null,
    analyzedAt: null,
  };

  /* =====================================================
     TOP BAR + ROLE
     ===================================================== */
  let role = Auth.ROLES[user.role] || Auth.ROLES.neuroscientist;
  const first = user.name.split(" ")[0];
  $("userName").textContent = user.name;
  $("avatar").textContent = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  $("logoutBtn").addEventListener("click", Auth.logOut);

  // explain mode: blue notes. On by default for students.
  const explainKey = "paradox_explain_" + user.id;
  const saved = store.get(explainKey);
  const explainOn = saved === null ? user.role === "student" : saved === "1";
  $("explainToggle").checked = explainOn;
  document.body.classList.toggle("explain-on", explainOn);
  $("explainToggle").addEventListener("change", (e) => {
    document.body.classList.toggle("explain-on", e.target.checked);
    store.set(explainKey, e.target.checked ? "1" : "0");
  });

  /* =====================================================
     NAVIGATION between sections
     ===================================================== */
  function showView(name) {
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + name));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    if (name === "drugs") renderBaseline();
    if (name === "report") renderReport();
    if (name === "history") renderHistory();
    if (name === "welcome") renderWelcomeStats();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) showView(go.dataset.go);
  });

  /* =====================================================
     WELCOME
     ===================================================== */
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  $("welcomeTitle").innerHTML = `${hello}, <span class="grad-text">${esc(first)}</span>`;
  $("todayText").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const welcomeBrain = Viewer3D.create($("welcomeBrain"), { scale: 0.44, rotX: -0.2, spin: 0.3 });
  welcomeBrain.setScene(Models3D.buildBrain(900, 5));

  const histKey = "paradox_history_" + user.id;
  const readHistory = () => { try { return JSON.parse(store.get(histKey)) || []; } catch { return []; } };
  function renderWelcomeStats() {
    const h = readHistory();
    $("statSaved").textContent = h.length;
    $("statLast").textContent = h[0] ? h[0].phenotype.split(" ")[0] : "—";
    $("statRole").textContent = role.label.split(" ")[0];
  }

  /* =====================================================
     ROLE: show it everywhere, and let the user change it
     ===================================================== */
  function applyRole() {
    role = Auth.ROLES[user.role] || Auth.ROLES.neuroscientist;
    $("userRole").textContent = role.label;
    $("welcomeRole").textContent = `You are signed in as a ${role.label}. ${role.desc}`;
    $("focusList").innerHTML = role.focus.map((f) => `<li>${esc(f)}</li>`).join("");
    document.querySelectorAll(".quick-card").forEach((c) => c.classList.toggle("star", c.dataset.star === role.star));
    renderWelcomeStats();
    // the role menu
    $("roleOptions").innerHTML = Object.entries(Auth.ROLES).map(([key, r]) => `
      <button class="role-opt ${key === user.role ? "current" : ""}" role="menuitemradio" aria-checked="${key === user.role}" data-role="${key}" type="button">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${Auth.ROLE_ICONS[key]}</svg>
        <b>${r.label}</b><span>${r.desc}</span><i class="tick">✓</i>
      </button>`).join("");
    // parts of the page that depend on the role
    if (state.result) renderRolePanels();
    if (state.drugResult) renderDrugResults();
    if (!$("view-report").classList.contains("hidden")) renderReport();
  }

  function openRoleMenu(open) {
    $("roleMenu").classList.toggle("hidden", !open);
    $("roleMenuBtn").setAttribute("aria-expanded", open);
    if (open) { const cur = $("roleMenu").querySelector(".role-opt.current") || $("roleMenu").querySelector(".role-opt"); cur.focus(); }
  }
  $("roleMenuBtn").addEventListener("click", (e) => { e.stopPropagation(); openRoleMenu($("roleMenu").classList.contains("hidden")); });
  $("changeRoleBtn").addEventListener("click", (e) => { e.stopPropagation(); window.scrollTo({ top: 0, behavior: "smooth" }); openRoleMenu(true); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".role-wrap")) openRoleMenu(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("roleMenu").classList.contains("hidden")) { openRoleMenu(false); $("roleMenuBtn").focus(); }
  });
  $("roleOptions").addEventListener("click", (e) => {
    const b = e.target.closest(".role-opt"); if (!b) return;
    const key = b.dataset.role;
    openRoleMenu(false);
    if (key === user.role) return;
    try {
      const updated = Auth.setRole(key);
      user.role = updated.role;
    } catch (err) { toast(err.message); return; }
    // students get the blue explanation notes switched on
    const explain = key === "student" ? true : $("explainToggle").checked;
    $("explainToggle").checked = explain;
    document.body.classList.toggle("explain-on", explain);
    store.set(explainKey, explain ? "1" : "0");
    applyRole();
    toast("You are now: " + Auth.ROLES[key].label);
  });

  /* =====================================================
     ANALYZE: choose a picture
     ===================================================== */
  $("sampleChips").innerHTML = Object.entries(SampleImages.PROFILES)
    .map(([k, p]) => `<button class="chip" data-kind="${k}">${p.label}</button>`).join("");
  $("sampleChips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    loadSample(b.dataset.kind);
  });

  function loadSample(kind) {
    document.querySelectorAll("#sampleChips .chip").forEach((c) => c.classList.toggle("active", c.dataset.kind === kind));
    setSource(SampleImages.generate(kind, { seed: 7 }), "Sample: " + SampleImages.PROFILES[kind].label, kind);
    $("sampleId").value = "Demo " + SampleImages.PROFILES[kind].label;
  }

  function thumb(canvas, size = 160) {
    const s = size / Math.max(canvas.width, canvas.height);
    const c = document.createElement("canvas");
    c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
    c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  }
  function setSource(canvas, name, sampleKind = null) {
    state.source = { canvas, name, sampleKind };
    $("previewThumb").src = thumb(canvas, 260);
    $("previewThumb").classList.remove("hidden");
    $("dropHint").textContent = `${name} · ${canvas.width}×${canvas.height}px`;
    $("runBtn").disabled = false;
    $("runStatus").textContent = "Ready! Press Run analysis.";
  }
  function fileToCanvas(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/") || /tiff?/.test(file.type)) {
        reject(new Error("Please choose a PNG, JPG or WebP picture.")); return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve(OrganoidAnalysis.fitToCanvas(img, CONFIG.MAX_ANALYSIS_SIDE)); URL.revokeObjectURL(url); };
      img.onerror = () => { reject(new Error("This file is not a picture we can open.")); URL.revokeObjectURL(url); };
      img.src = url;
    });
  }
  async function handleFile(file) {
    try {
      const c = await fileToCanvas(file);
      document.querySelectorAll("#sampleChips .chip").forEach((x) => x.classList.remove("active"));
      setSource(c, file.name);
      $("sampleId").value = file.name.replace(/\.[^.]+$/, "");
    } catch (e) { toast(e.message); }
  }
  $("fileInput").addEventListener("change", (e) => handleFile(e.target.files[0]));
  const dz = $("dropzone");
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove("drag")));
  dz.addEventListener("drop", (e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });

  const options = () => ({
    imageType: $("imageType").value,
    sensitivity: +$("sensitivity").value,
    micronsPerPixel: parseFloat($("umPerPx").value) || null,
  });
  $("sensitivity").addEventListener("input", (e) => {
    $("sensVal").textContent = e.target.value;
    if (!state.result) return;
    state.result.opts.sensitivity = +e.target.value;
    OrganoidAnalysis.classify(state.result);
    refreshNumbers();
  });

  /* =====================================================
     ANALYZE: run it (with a step-by-step progress animation)
     ===================================================== */
  const STEPS = ["Reading the picture", "Finding the organoid", "Spotting every neuron", "Checking each neuron for damage", "Guessing the disease", "Building the 3D model"];
  $("runBtn").addEventListener("click", () => runAnalysis());

  async function runAnalysis(fast = false) {
    if (!state.source) return;
    $("runBtn").disabled = true;
    const box = $("progressSteps");
    box.classList.remove("hidden");
    box.innerHTML = STEPS.map((s) => `<div class="pstep"><i></i>${s}</div>`).join("");
    const rows = box.querySelectorAll(".pstep");
    const tick = async (i) => {
      if (i > 0) { rows[i - 1].classList.remove("doing"); rows[i - 1].classList.add("done"); }
      if (i < rows.length) rows[i].classList.add("doing");
      await sleep(fast ? 120 : 320);
    };
    $("runStatus").textContent = "Working…";
    try {
      await tick(0); await tick(1);
      state.result = OrganoidAnalysis.analyze(state.source.canvas, options());
      await tick(2);
      state.summary = OrganoidAnalysis.summarize(state.result);
      await tick(3);
      state.pheno = await Phenotype.predict(state.summary, state.source.canvas);
      await tick(4); await tick(5); await tick(6);
      state.analyzedAt = new Date();
      state.drugResult = null;
      $("drugResults").classList.add("hidden");
      $("badgeDrugs").classList.add("hidden");
      $("results").classList.remove("hidden");
      $("badgeAnalyze").classList.remove("hidden");
      renderResults(true);
      $("runStatus").textContent = `Done! ${state.summary.neurons} neurons checked.`;
      $("results").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      console.error(e);
      $("runStatus").textContent = "Something went wrong: " + e.message;
    } finally {
      $("runBtn").disabled = false;
    }
  }

  // after a click-fix or a strictness change
  async function refreshNumbers() {
    state.summary = OrganoidAnalysis.summarize(state.result);
    state.pheno = await Phenotype.predict(state.summary, state.source.canvas);
    state.dirty3d = true;
    renderResults(false);
  }

  /* =====================================================
     ANALYZE: show the results
     ===================================================== */
  function healthLabel(score) {
    return score >= 85 ? ["Healthy", "#34d399", "green"] : score >= 70 ? ["Some damage", "#fbbf24", "amber"] : ["Lots of damage", "#fb7185", "red"];
  }
  function countUp(el, to, decimals = 0, suffix = "") {
    const start = performance.now();
    function step(now) {
      const t = Math.min(1, (now - start) / 900);
      el.textContent = (to * (1 - Math.pow(1 - t, 3))).toFixed(decimals) + suffix;
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function renderResults(fresh) {
    const s = state.summary;
    const score = Math.round(100 - s.defectPct);
    const [hl, hc, tone] = healthLabel(score);

    // 1. health score ring + 3 numbers
    const C = 2 * Math.PI * 46;
    $("scoreRow").innerHTML = `
      <div class="glass gauge">
        <svg viewBox="0 0 110 110"><circle class="track" cx="55" cy="55" r="46" fill="none" stroke-width="10"/>
          <circle class="arc" id="gaugeArc" cx="55" cy="55" r="46" fill="none" stroke="${hc}" stroke-width="10" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div><b id="gaugeNum">0</b><span>Health score / 100</span><br><span class="pill ${tone}" style="margin-top:6px">${hl}</span></div>
      </div>
      <div class="glass stat"><div class="k">Neurons found</div><div class="v" id="nNeurons">0</div><div class="s">in this picture</div></div>
      <div class="glass stat good"><div class="k">Healthy</div><div class="v" id="nHealthy">0</div><div class="s">neurons</div></div>
      <div class="glass stat bad"><div class="k">Damaged</div><div class="v" id="nDamaged">0</div><div class="s">${pct(s.defectPct)} of all neurons</div></div>`;
    requestAnimationFrame(() => { $("gaugeArc").style.strokeDashoffset = C * (1 - score / 100); });
    countUp($("gaugeNum"), score); countUp($("nNeurons"), s.neurons); countUp($("nHealthy"), s.healthy); countUp($("nDamaged"), s.defective);

    // 2. what we found (short sentences)
    const types = [["broken into pieces", s.fragPct], ["shrinking and dying", s.pyknPct], ["swollen", s.swolPct], ["odd-shaped", s.irrPct]].sort((a, b) => b[1] - a[1]);
    const edits = Object.keys(state.result.overrides).length;
    const found = [
      ["#22d3ee", "N", `<b>${s.neurons} neurons</b> found in the organoid.`],
      [hc, "♥", `<b>${s.healthy} healthy</b> and <b>${s.defective} damaged</b> (${pct(s.defectPct)}).`],
      types[0][1] > 0 ? ["#fb7185", "!", `Most damaged neurons are <b>${types[0][0]}</b>.`] : null,
      s.puncta > 0 ? ["#e879f9", "•", `<b>${s.puncta} tiny protein-like clumps</b> between cells.`] : null,
      edits ? ["#a78bfa", "✎", `You corrected <b>${edits}</b> cell${edits > 1 ? "s" : ""} by hand.`] : null,
    ].filter(Boolean);
    $("foundList").innerHTML = found.map(([c, icon, text]) => `<li><span class="dot" style="color:${c}">${icon}</span><span>${text}</span></li>`).join("");

    // 3. damage types
    const bars = [
      { label: "Broken into pieces", value: s.fragPct, color: rgb(TYPES.fragmented.color) },
      { label: "Shrinking & dying", value: s.pyknPct, color: rgb(TYPES.pyknotic.color) },
      { label: "Swollen", value: s.swolPct, color: rgb(TYPES.swollen.color) },
      { label: "Odd shape", value: s.irrPct, color: rgb(TYPES.irregular.color) },
    ];
    if (s.manualPct > 0) bars.push({ label: "Marked by you", value: s.manualPct, color: "#a78bfa" });
    Charts.hbars($("damageBars"), bars.map((b) => ({ ...b, value: b.value })), { max: Math.max(20, ...bars.map((b) => b.value)), format: pct });

    // 4. disease guess
    const ph = state.pheno;
    const conf = Math.round(ph.confidence * 100);
    const mini = document.createElement("div");
    Charts.hbars(mini, ph.ranked.map((r) => ({ label: r.name, value: r.p * 100, color: r.key === ph.top ? "#22d3ee" : "rgba(148,197,255,0.35)" })),
      { max: 100, format: (v) => Math.round(v) + "%" });
    $("guessBox").innerHTML = `
      ${ph.lowConfidence ? `<div class="alert warn">⚠ Not sure: two answers are close. A researcher should check this one.</div>` : ""}
      <div class="guess"><span class="big">${esc(ph.name)}</span><span class="pill ${conf >= 75 ? "green" : "amber"}">${conf}% match</span></div>
      <p class="muted" style="margin-top:6px">${esc(ph.about)}</p>
      <h3>Why we think so</h3>
      <ul class="why">${ph.evidence.slice(0, 3).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
      <h3>All 5 possibilities</h3>
      ${mini.innerHTML}
      <p class="note">This is a smart guess from our prototype's rules, not a medical diagnosis. Real labs confirm with special stains and MEA.</p>`;

    // 5. a small extra panel depending on the role
    renderRolePanels();

    // 6. pictures
    render2d();
    if (fresh || state.dirty3d) build3d();
    const e = Object.keys(state.result.overrides).length;
    $("editCount").textContent = e ? `(${e} fixed)` : "";
  }

  /* the parts of the results that change with the role */
  function renderRolePanels() {
    const s = state.summary;
    let alert = "";
    if (user.role === "toxicologist") {
      alert = s.defectPct > 25
        ? `<div class="alert bad">⚠ Safety alert: ${pct(s.defectPct)} of neurons are damaged. Use the Drug Lab to see which treatment is harmful.</div>`
        : `<div class="alert good">✓ Safety check: damage is low (${pct(s.defectPct)}).</div>`;
    } else if (user.role === "drug_discovery") {
      alert = `<div class="alert good">✓ Baseline ready. Next, add the drugs you tested in the <b>Drug Lab</b>.</div>`;
    } else if (user.role === "student") {
      alert = `<div class="alert warn">Tip: switch between <b>3D model</b> and <b>2D picture</b>. The blue notes explain each result.</div>`;
    }
    $("roleAlert").innerHTML = alert;
    if (user.role === "neuroscientist") renderCellTable();
    else $("cellTablePanel").classList.add("hidden");

  }

  function renderCellTable() {
    $("cellTablePanel").classList.remove("hidden");
    const top = [...state.result.comps].filter((c) => c.type !== "cluster").sort((a, b) => b.area - a.area).slice(0, 12);
    $("cellTable").innerHTML = `<thead><tr><th>Cell #</th><th class="num">Size (px)</th><th class="num">Brightness</th><th class="num">Stretch</th><th>Result</th></tr></thead>
      <tbody>${top.map((c) => `<tr><td>${c.id}</td><td class="num">${c.area}</td><td class="num">${Math.round(c.peak)}</td><td class="num">${c.elong.toFixed(1)}</td>
      <td><span class="pill ${c.type === "healthy" ? "green" : "red"}">${TYPES[c.type].label}</span></td></tr>`).join("")}</tbody>`;
  }

  /* ---------- 2D picture with coloured circles ---------- */
  function render2d() {
    OrganoidAnalysis.renderOverlay(state.result, state.source.canvas, $("canvas2d"), true);
    const keys = ["healthy", "fragmented", "pyknotic", "swollen", "irregular", "puncta"];
    $("legend2d").innerHTML = keys.map((k) => `<span><i style="background:${rgb(TYPES[k].color)}"></i>${TYPES[k].label}</span>`).join("") +
      `<span><i style="background:#22d3ee"></i>Organoid edge</span>`;
  }
  $("canvas2d").addEventListener("click", (e) => {
    if (!state.result) return;
    const c = e.currentTarget, r = c.getBoundingClientRect();
    const hit = OrganoidAnalysis.toggleAt(state.result, ((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height);
    if (!hit) { toast("Click inside a circled cell"); return; }
    toast(hit.type === "healthy" ? "Marked as healthy" : "Marked as damaged");
    refreshNumbers();
  });
  $("resetEdits").addEventListener("click", () => {
    if (!state.result) return;
    state.result.overrides = {};
    OrganoidAnalysis.classify(state.result);
    refreshNumbers();
  });

  /* ---------- 3D / 2D switch ---------- */
  function setMode(mode) {
    document.querySelectorAll("#viewerPanel .seg button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    $("mode3d").classList.toggle("hidden", mode !== "3d");
    $("mode2d").classList.toggle("hidden", mode !== "2d");
    if (mode === "3d" && state.dirty3d) build3d();
  }
  document.querySelectorAll("#viewerPanel .seg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  /* =====================================================
     3D MODEL
     ===================================================== */
  let viewer = null, tourTimer = null, activePart = -1;
  const LAYERS = [
    ["neurons", "Healthy neurons", "#34d399"], ["damaged", "Damaged", "#fb7185"], ["rosettes", "Rosettes", "#67e8f9"],
    ["lumen", "Ventricles", "#38bdf8"], ["stem", "Stem cells", "#a78bfa"], ["aggregates", "Clumps", "#e879f9"],
    ["skin", "Surface", "#67e8f9"], ["mea", "MEA chip", "#fbbf24"],
  ];

  function build3d() {
    if (!viewer) {
      viewer = Viewer3D.create($("canvas3d"), {
        overlay: $("overlay3d"), wheelZoom: true, scale: 0.33, offsetY: -0.04, rotX: -0.38, spin: 0.16,
        onHotspot: (h) => showPart(state.scene.hotspots.indexOf(state.scene.hotspots.find((x) => x.num === h.num))),
      });
      // when a neuron fires, the electrode under it lights up
      viewer.onFire = (p) => {
        if (!state.scene || p.layer === "mea") return;
        const ix = Math.max(0, Math.min(7, Math.round((p.x + 0.84) / 0.24)));
        const iz = Math.max(0, Math.min(7, Math.round((p.z + 0.84) / 0.24)));
        const e = state.scene.points[state.scene.electrodes[ix * 8 + iz]];
        if (e) e.flash = 1;
      };
    }
    state.scene = Models3D.buildOrganoid(state.summary, 11);
    viewer.setScene(state.scene);
    state.dirty3d = false;
    $("drugTag").classList.add("hidden");
    activePart = -1;

    // list of parts on the right
    $("partList").innerHTML = state.scene.hotspots.map((h, i) => {
      const part = Models3D.PARTS[h.part];
      const color = (LAYERS.find((l) => l[0] === part.layer) || [])[2] || "#67e8f9";
      return `<button class="part-btn" data-i="${i}"><span class="n">${h.num}</span>${part.title}<span class="sw" style="background:${color}"></span></button>`;
    }).join("");
    $("partList").querySelectorAll(".part-btn").forEach((b) => b.addEventListener("click", () => { stopTour(); showPart(+b.dataset.i); }));

    // show/hide layers
    const present = new Set(state.scene.points.map((p) => p.layer).concat(state.scene.lines.map((l) => l.layer)));
    $("layerToggles").innerHTML = LAYERS.filter((l) => present.has(l[0]))
      .map(([k, name, c]) => `<button class="chip" data-layer="${k}"><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin-right:6px"></i>${name}</button>`).join("");
    $("layerToggles").querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => {
      const off = b.classList.toggle("off");
      viewer.setLayer(b.dataset.layer, !off);
    }));
    $("partCard").innerHTML = `<h4>Tap a number</h4><p>Click any numbered circle on the model, or a part in this list, to learn what it is.</p>`;
  }

  function showPart(i) {
    if (!state.scene || i < 0) return;
    const h = state.scene.hotspots[i];
    const part = Models3D.PARTS[h.part];
    if (activePart === i) {                    // click again = show everything
      activePart = -1; viewer.focus(null); viewer.reset();
      viewer.hotspots.forEach((x) => x.el.classList.remove("active"));
      $("partList").querySelectorAll(".part-btn").forEach((b) => b.classList.remove("on"));
      return;
    }
    activePart = i;
    viewer.focus(part.layer);
    viewer.setLayer(part.layer, true);
    viewer.flyToPoint(h.pos, part.layer === "mea" || part.layer === "skin" ? 1 : 1.35);
    viewer.hotspots.forEach((x, k) => x.el.classList.toggle("active", k === i));
    $("partList").querySelectorAll(".part-btn").forEach((b) => b.classList.toggle("on", +b.dataset.i === i));
    $("partCard").innerHTML = `<h4>${h.num}. ${part.title}</h4><p>${part.text}</p><p class="fact">${part.fact}</p>`;
  }

  // "Explore all parts": visits each part, one after another
  function startPartTour() {
    if (!state.scene) return;
    stopTour();
    let i = 0;
    $("tourBtn").textContent = "■ Stop tour";
    const next = () => {
      if (i >= state.scene.hotspots.length) { stopTour(); viewer.focus(null); viewer.reset(); return; }
      activePart = -1; showPart(i++);
      tourTimer = setTimeout(next, 3600);
    };
    next();
  }
  function stopTour() {
    clearTimeout(tourTimer); tourTimer = null;
    $("tourBtn").textContent = "▶ Explore all parts";
  }
  $("tourBtn").addEventListener("click", () => (tourTimer ? stopTour() : startPartTour()));
  $("zoomIn").addEventListener("click", () => viewer && viewer.flyTo({ zoom: Math.min(2.4, viewer.zoom * 1.25) }));
  $("zoomOut").addEventListener("click", () => viewer && viewer.flyTo({ zoom: Math.max(0.6, viewer.zoom / 1.25) }));
  $("spinBtn").addEventListener("click", () => { if (viewer) { viewer.autoRotate = !viewer.autoRotate; toast(viewer.autoRotate ? "Spinning" : "Spin paused"); } });
  $("resetView").addEventListener("click", () => { if (viewer) { stopTour(); activePart = -1; viewer.reset(); viewer.hotspots.forEach((x) => x.el.classList.remove("active")); } });

  /* ---------- downloads (CSV) ---------- */
  function download(name, text) {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {}
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast("Downloaded (also copied to clipboard)")).catch(() => {});
  }
  $("csvBtn").addEventListener("click", () => download(($("sampleId").value || "organoid").replace(/[^\w-]+/g, "_") + "_cells.csv", OrganoidAnalysis.toCSV(state.result)));
  $("saveBtn").addEventListener("click", saveHistory);

  /* =====================================================
     DRUG LAB
     ===================================================== */
  const MEA = DrugScoring.MEA_KEYS;
  $("baseMea").innerHTML = MEA.map((m) => `
    <div><label for="b_${m.key}">${m.name} <span class="dim">(${m.unit})</span> <i class="info-i" tabindex="0" data-tip="${esc(m.tip)}">i</i></label>
    <input type="number" id="b_${m.key}" min="0" step="0.01" placeholder="e.g. ${m.example}" /></div>`).join("");

  function renderBaseline() {
    const box = $("baselineBox");
    if (!state.result) {
      box.innerHTML = `<div><b>No baseline yet.</b> <span class="muted">Analyse the untreated organoid first, or load the sample drugs.</span></div>
        <button class="btn btn-small" data-go="analyze">Go to Analyze</button>`;
      return;
    }
    const s = state.summary;
    box.innerHTML = `<img src="${thumb(state.source.canvas, 150)}" alt="Untreated organoid" />
      <div><b>${esc($("sampleId").value || state.source.name)}</b><br>
      <span class="muted">${s.neurons} neurons · ${pct(s.defectPct)} damaged · ${esc(state.pheno.name)}</span></div>`;
  }

  function addDrug(data = {}) {
    state.drugs.push({ id: state.nextDrugId++, name: data.name || "", dose: data.dose || "", source: data.source || null, mea: data.mea || {}, summary: null });
    renderDrugs();
  }
  function renderDrugs() {
    const list = $("drugList");
    if (!state.drugs.length) {
      list.innerHTML = `<p class="empty">No drugs yet. Click <b>+ Add drug</b> for each treatment, or <b>Load 4 sample drugs</b>.</p>`;
      return;
    }
    list.innerHTML = state.drugs.map((d, i) => `
      <div class="drug-card" data-id="${d.id}">
        <label class="thumb" title="Upload the treated organoid picture">
          ${d.source ? `<img src="${thumb(d.source.canvas, 120)}" alt="Organoid after drug ${i + 1}" />` : "Upload<br>picture<br>after drug"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" data-act="file" aria-label="Picture for drug ${i + 1}" />
        </label>
        <div class="drug-fields">
          <div><label>Drug name</label><input type="text" data-act="name" value="${esc(d.name)}" placeholder="Drug ${i + 1}" /></div>
          <div><label>Dose</label><input type="text" data-act="dose" value="${esc(d.dose)}" placeholder="e.g. 10 µM, 7 days" /></div>
          <details ${Object.values(d.mea).some((v) => v !== null && v !== undefined) ? "open" : ""}>
            <summary>Brain activity after this drug (MEA)</summary>
            <div class="mea-grid">${MEA.map((m) => `<div><label>${m.name} <span class="dim">(${m.unit})</span></label>
              <input type="number" min="0" step="0.01" data-act="mea" data-key="${m.key}" value="${d.mea[m.key] ?? ""}" placeholder="optional" /></div>`).join("")}</div>
          </details>
        </div>
        <button class="icon-btn" data-act="remove" aria-label="Remove drug ${i + 1}" title="Remove">×</button>
      </div>`).join("");
  }
  $("drugList").addEventListener("input", (e) => {
    const card = e.target.closest(".drug-card"); if (!card) return;
    const d = state.drugs.find((x) => x.id === +card.dataset.id);
    const act = e.target.dataset.act;
    if (act === "name") d.name = e.target.value;
    if (act === "dose") d.dose = e.target.value;
    if (act === "mea") d.mea[e.target.dataset.key] = e.target.value === "" ? null : parseFloat(e.target.value);
  });
  $("drugList").addEventListener("change", async (e) => {
    if (e.target.dataset.act !== "file") return;
    const d = state.drugs.find((x) => x.id === +e.target.closest(".drug-card").dataset.id);
    try {
      d.source = { canvas: await fileToCanvas(e.target.files[0]), name: e.target.files[0].name };
      if (!d.name) d.name = e.target.files[0].name.replace(/\.[^.]+$/, "");
      renderDrugs();
    } catch (ex) { toast(ex.message); }
  });
  $("drugList").addEventListener("click", (e) => {
    if (e.target.dataset.act !== "remove") return;
    const id = +e.target.closest(".drug-card").dataset.id;
    state.drugs = state.drugs.filter((x) => x.id !== id);
    renderDrugs();
  });
  $("addDrugBtn").addEventListener("click", () => addDrug());

  // 4 made-up sample drugs that each behave differently
  async function loadDemoPanel() {
    let kind = state.source && state.source.sampleKind;
    if (!state.result || !kind || kind === "healthy") {
      kind = "alzheimers";
      loadSample(kind);
      $("drugStatus").innerHTML = '<span class="spinner"></span> Analysing a sample baseline first…';
      await runAnalysis(true);
      showView("drugs");
    }
    const base = { firing: 1.2, bursts: 2.0, sync: 0.25, active: 35, netBursts: 0.8, amplitude: 28 };
    MEA.forEach((m) => { $("b_" + m.key).value = base[m.key]; });
    const panel = [
      { name: "Compound A (sample)", dose: "10 µM · 7 days", gen: { recovery: 0.9, seed: 11 }, mea: { firing: 2.6, bursts: 5.2, sync: 0.52, active: 78, netBursts: 2.4, amplitude: 46 } },
      { name: "Compound B (sample)", dose: "5 µM · 7 days", gen: { recovery: 0.6, seed: 12 }, mea: { firing: 1.25, bursts: 2.1, sync: 0.26, active: 37, netBursts: 0.85, amplitude: 29 } },
      { name: "Compound C (sample)", dose: "20 µM · 7 days", gen: { recovery: 0.05, seed: 13 }, mea: { firing: 2.0, bursts: 3.9, sync: 0.43, active: 64, netBursts: 1.7, amplitude: 40 } },
      { name: "Compound D (sample)", dose: "50 µM · 7 days", gen: { toxic: 0.75, seed: 14 }, mea: { firing: 0.7, bursts: 1.0, sync: 0.15, active: 20, netBursts: 0.3, amplitude: 18 } },
    ];
    state.drugs = [];
    panel.forEach((p) => addDrug({ name: p.name, dose: p.dose, mea: { ...p.mea }, source: { canvas: SampleImages.generate(kind, p.gen), name: p.name } }));
    renderBaseline();
    $("drugStatus").textContent = "4 sample drugs loaded (made-up compounds, generated pictures). Press Compare drugs.";
  }
  $("demoPanelBtn").addEventListener("click", loadDemoPanel);

  $("compareBtn").addEventListener("click", () => compareDrugs());
  async function compareDrugs() {
    const status = $("drugStatus");
    if (!state.result) { status.textContent = "First analyse the untreated organoid in Analyze."; return; }
    if (!state.drugs.length) { status.textContent = "Add at least one drug."; return; }
    const missing = state.drugs.findIndex((d) => !d.source);
    if (missing >= 0) { status.textContent = `Drug ${missing + 1} needs a picture.`; return; }
    status.innerHTML = '<span class="spinner"></span> Checking every treated organoid…';
    await sleep(40);
    for (const d of state.drugs) {
      // judged with the SAME "normal neuron" size as the baseline → fair comparison
      d.summary = OrganoidAnalysis.summarize(OrganoidAnalysis.analyze(d.source.canvas, options(), state.result.reference));
      await sleep(0);
    }
    const baseMEA = {};
    let any = false;
    MEA.forEach((m) => { const v = parseFloat($("b_" + m.key).value); baseMEA[m.key] = Number.isFinite(v) ? v : null; if (Number.isFinite(v)) any = true; });
    state.drugResult = DrugScoring.compare(
      { summary: state.summary, mea: any ? baseMEA : null },
      state.drugs.map((d, i) => ({ name: d.name || `Drug ${i + 1}`, dose: d.dose, summary: d.summary, mea: d.mea })),
    );
    renderDrugResults();
    status.textContent = `Compared ${state.drugs.length} drugs.`;
    $("drugResults").classList.remove("hidden");
    $("badgeDrugs").classList.remove("hidden");
    $("drugResults").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderDrugResults() {
    const res = state.drugResult, rows = res.rows, best = rows[0];
    const r = (v) => (v === null ? "—" : Math.round(v));
    const ok = best.overall >= CONFIG.RECOVERY_THRESHOLD;
    const sparks = [...Array(10)].map((_, i) => `<i class="spark" style="left:${8 + i * 9}%;bottom:10px;animation-delay:${i * 0.25}s"></i>`).join("");
    $("winner").innerHTML = `${sparks}
      <div class="trophy"><svg viewBox="0 0 24 24"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/></svg></div>
      <div><span class="muted small">${ok ? "Winner" : "No winner yet"}</span>
      <h2>${ok ? esc(best.name) + " heals best" : "No drug passed the mark"}</h2>
      <p class="muted">${ok ? `${r(best.overall)} points · ${esc(best.response)}` : `Best try: ${esc(best.name)} with ${r(best.overall)} points`}</p></div>`;

    Charts.groupedBars($("drugChart"), rows.map((x) => x.name), [
      { name: "Shape (pictures)", color: "#a78bfa", values: rows.map((x) => x.S) },
      { name: "Activity (MEA)", color: "#22d3ee", values: rows.map((x) => x.F) },
      { name: "Overall", color: "#34d399", values: rows.map((x) => x.overall) },
    ], { min: -25, max: 100, threshold: CONFIG.RECOVERY_THRESHOLD, thresholdLabel: `pass mark (${CONFIG.RECOVERY_THRESHOLD})`, title: "Recovery scores by drug" });

    // heat map of MEA changes
    const cell = (v) => {
      if (v === null) return `<td class="cell dim">—</td>`;
      const a = Math.min(1, Math.abs(v) / 100) * 0.55 + 0.08;
      const bg = v >= 0 ? `rgba(52,211,153,${a})` : `rgba(251,113,133,${a})`;
      return `<td class="cell" style="background:${bg}">${v >= 0 ? "+" : ""}${Math.round(v)}%</td>`;
    };
    $("heatTable").innerHTML = `<thead><tr><th>Drug</th>${MEA.map((m) => `<th class="num">${m.name}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((x) => `<tr><td><b>${esc(x.name)}</b></td>${MEA.map((m) => cell(x.changes[m.key])).join("")}</tr>`).join("")}</tbody>`;

    // ranking (toxicologists see Safety first)
    const safetyFirst = user.role === "toxicologist";
    const safetyTh = `<th>Safety</th>`, safetyTd = (x) => `<td><span class="pill ${x.safety.tone}">${x.safety.text}</span></td>`;
    $("rankTable").innerHTML = `<thead><tr><th>#</th><th>Drug</th>${safetyFirst ? safetyTh : ""}<th class="num">Shape</th><th class="num">Activity</th><th class="num">Overall</th><th>Damaged before → after</th><th>Result</th>${safetyFirst ? "" : safetyTh}</tr></thead>
      <tbody>${rows.map((x) => `<tr class="${x.rank === 1 && ok ? "best" : ""}">
        <td>${x.rank}</td><td><b>${esc(x.name)}</b>${x.dose ? `<br><span class="dim small">${esc(x.dose)}</span>` : ""}</td>
        ${safetyFirst ? safetyTd(x) : ""}
        <td class="num">${r(x.S)}</td><td class="num">${r(x.F)}</td><td class="num"><b>${r(x.overall)}</b></td>
        <td>${x.defectBefore.toFixed(0)}% → ${x.defectAfter.toFixed(0)}%</td>
        <td><span class="pill ${x.tone}">${esc(x.response)}</span>${x.flags.filter((f) => f.tone !== "grey").map((f) => `<div class="dim small" style="margin-top:4px">${esc(f.text)}</div>`).join("")}</td>
        ${safetyFirst ? "" : safetyTd(x)}</tr>`).join("")}</tbody>`;
    $("drugSummary").innerHTML = res.summary;
  }
  $("drugCsvBtn").addEventListener("click", () => download("drug_ranking.csv", DrugScoring.toCSV(state.drugResult)));

  // show the winning drug's effect on the 3D model
  function seeBestIn3d() {
    if (!state.drugResult) return;
    const best = state.drugResult.rows[0];
    showView("analyze");
    setMode("3d");
    if (state.dirty3d || !state.scene) build3d();
    setTimeout(() => {
      $("viewerPanel").scrollIntoView({ behavior: "smooth", block: "start" });
      Models3D.applyTreatment(viewer, state.scene, best.S, best.F);
      stopTour(); activePart = -1;
      viewer.focus(null); viewer.reset();
      viewer.hotspots.forEach((x) => x.el.classList.remove("active"));
      $("partList").querySelectorAll(".part-btn").forEach((b) => b.classList.remove("on"));
      $("drugTag").textContent = `Showing: after ${best.name} · click to undo`;
      $("drugTag").classList.remove("hidden");
      toast("Watch the damaged (red) neurons turn green");
    }, 400);
  }
  $("see3dBtn").addEventListener("click", seeBestIn3d);
  $("drugTag").addEventListener("click", () => {
    Models3D.applyTreatment(viewer, state.scene, null, null);
    $("drugTag").classList.add("hidden");
  });

  /* =====================================================
     REPORT
     ===================================================== */
  function renderReport() {
    const box = $("reportSheet");
    if (!state.result) { box.innerHTML = `<p class="empty">Nothing to report yet. Run an analysis first.</p>`; return; }
    const s = state.summary, ph = state.pheno, dr = state.drugResult;
    const pic = document.createElement("canvas");
    OrganoidAnalysis.renderOverlay(state.result, state.source.canvas, pic, true);
    box.innerHTML = `
      <h2>Organoid analysis report</h2>
      <p class="muted">${esc(user.name)} · ${esc(role.label)}${user.institution ? " · " + esc(user.institution) : ""} · ${state.analyzedAt.toLocaleString()}</p>
      <section class="report-grid">
        <img src="${pic.toDataURL("image/jpeg", 0.85)}" alt="Analysed organoid" />
        <dl class="kv">
          <dt>Sample</dt><dd>${esc($("sampleId").value || state.source.name)}</dd>
          <dt>Health score</dt><dd>${Math.round(100 - s.defectPct)} / 100</dd>
          <dt>Neurons found</dt><dd>${s.neurons}</dd>
          <dt>Damaged neurons</dt><dd>${s.defective} (${pct(s.defectPct)})</dd>
          <dt>Broken / shrinking</dt><dd>${pct(s.fragPct)} / ${pct(s.pyknPct)}</dd>
          <dt>Swollen / odd shape</dt><dd>${pct(s.swolPct)} / ${pct(s.irrPct)}</dd>
          <dt>Protein-like clumps</dt><dd>${s.puncta}</dd>
          <dt>Disease guess</dt><dd>${esc(ph.name)} (${Math.round(ph.confidence * 100)}% match)</dd>
          <dt>Cells fixed by hand</dt><dd>${Object.keys(state.result.overrides).length}</dd>
        </dl>
      </section>
      <section><h2>Drug results</h2>${dr ? `<p>${dr.summary}</p>
        <div class="scroll"><table class="rank"><thead><tr><th>#</th><th>Drug</th><th class="num">Shape</th><th class="num">Activity</th><th class="num">Overall</th><th>Result</th><th>Safety</th></tr></thead>
        <tbody>${dr.rows.map((x) => `<tr><td>${x.rank}</td><td>${esc(x.name)}</td><td class="num">${Math.round(x.S)}</td><td class="num">${x.F === null ? "—" : Math.round(x.F)}</td><td class="num"><b>${Math.round(x.overall)}</b></td><td>${esc(x.response)}</td><td>${x.safety.text}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="muted">No drugs compared yet.</p>`}</section>
      <section><p class="note">Prototype by Team PARADOX. Neuron counts are measured from the picture. The disease guess uses simple rules, not a trained medical model. Sample pictures and compounds are made up for the demo.</p></section>`;
  }
  $("printBtn").addEventListener("click", () => { try { window.print(); } catch {} });

  /* =====================================================
     HISTORY
     ===================================================== */
  function saveHistory() {
    if (!state.result) return;
    const s = state.summary, best = state.drugResult && state.drugResult.rows[0];
    const entry = {
      id: Date.now(), date: new Date().toISOString(), sampleId: $("sampleId").value || state.source.name,
      phenotype: state.pheno.name, confidence: state.pheno.confidence, neurons: s.neurons, defectPct: s.defectPct,
      bestDrug: best ? `${best.name} (${Math.round(best.overall)})` : null, thumb: thumb(state.source.canvas, 96),
    };
    toast(store.set(histKey, JSON.stringify([entry, ...readHistory()].slice(0, CONFIG.HISTORY_LIMIT))) ? "Saved to history" : "Could not save (browser storage is full or blocked)");
  }
  function renderHistory() {
    const list = readHistory();
    if (!list.length) { $("historyBox").innerHTML = `<p class="empty">Nothing saved yet. Use <b>Save to history</b> after an analysis.</p>`; return; }
    $("historyBox").innerHTML = `<div class="scroll"><table class="rank history-table"><thead><tr><th></th><th>Sample</th><th>Date</th><th class="num">Neurons</th><th class="num">Damaged</th><th>Disease guess</th><th>Best drug</th><th></th></tr></thead>
      <tbody>${list.map((h) => `<tr><td><img src="${h.thumb}" alt=""></td><td><b>${esc(h.sampleId)}</b></td><td>${new Date(h.date).toLocaleString()}</td>
      <td class="num">${h.neurons}</td><td class="num">${pct(h.defectPct)}</td><td>${esc(h.phenotype)}</td><td>${h.bestDrug ? esc(h.bestDrug) : "—"}</td>
      <td><button class="icon-btn" data-del="${h.id}" aria-label="Delete">×</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  $("historyBox").addEventListener("click", (e) => {
    const id = e.target.dataset.del; if (!id) return;
    store.set(histKey, JSON.stringify(readHistory().filter((h) => String(h.id) !== id)));
    renderHistory();
  });

  /* =====================================================
     LEARN (glossary)
     ===================================================== */
  function renderGlossary(filter = "") {
    const f = filter.trim().toLowerCase();
    const items = GLOSSARY.filter((g) => !f || g.word.toLowerCase().includes(f) || g.meaning.toLowerCase().includes(f));
    $("glossary").innerHTML = items.length
      ? items.map((g) => `<div class="glass term"><h3>${esc(g.word)}</h3><p>${esc(g.meaning)}</p><p class="who">Explained in our talk by ${esc(g.who)}</p></div>`).join("")
      : `<p class="empty">No word matches “${esc(filter)}”.</p>`;
  }
  $("learnSearch").addEventListener("input", (e) => renderGlossary(e.target.value));
  renderGlossary();

  renderDrugs();
  applyRole();

  /* the guided demo (tour.js) uses these */
  window.App = { showView, loadSample, runAnalysis, setMode, startPartTour, stopTour, loadDemoPanel, compareDrugs, seeBestIn3d, state };
})();
