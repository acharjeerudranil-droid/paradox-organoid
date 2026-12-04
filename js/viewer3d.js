/* =========================================================
   viewer3d.js — our own small 3D engine (no libraries!)

   The idea in 4 steps:
   1. Every cell is just a dot with x, y, z numbers.
   2. To turn the model we rotate every dot with sin/cos.
   3. Dots further away are drawn smaller (perspective).
   4. We draw far dots first and near dots last, so near
      dots cover far ones ("painter's method").
   Glow = a small picture of a soft circle (a "sprite")
   that we stamp at every dot's position.
   ========================================================= */
const Viewer3D = (() => {
  /* ---------- glowing dot pictures, made once per colour ---------- */
  const spriteCache = {};
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function sprite(hex) {
    if (spriteCache[hex]) return spriteCache[hex];
    const size = 64;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    const [r, gr, b] = hexToRgb(hex);
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255,255,255,1)");          // bright white centre
    grad.addColorStop(0.2, `rgba(${r},${gr},${b},1)`);      // the cell's colour
    grad.addColorStop(0.5, `rgba(${r},${gr},${b},0.35)`);   // soft glow
    grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);        // fades out
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    spriteCache[hex] = c;
    return c;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /**
   * Make a 3D viewer on a <canvas>.
   * opts: overlay (div for labels), wheelZoom, spin, scale, linkColor, rotX
   */
  function create(canvas, opts = {}) {
    const ctx = canvas.getContext("2d");
    const v = {
      points: [], links: [], lines: [], hotspots: [], pulses: [],
      rotX: opts.rotX ?? -0.3, rotY: opts.rotY ?? 0.6, zoom: 1,
      velX: 0, velY: 0, target: null,
      autoRotate: !reduceMotion, spin: opts.spin ?? 0.18,
      activity: 1, pulseBank: 0,
      layerOn: {}, layerAlpha: {}, focusLayer: null,
      linkColor: opts.linkColor || "120,220,255",
      scale: opts.scale ?? 0.36,
      running: false, onScreen: true, lastT: 0, dragging: false,
      onFire: null,
    };

    /* ---------- size: keep the canvas sharp on every screen ---------- */
    let W = 0, H = 0, dpr = 1;
    function resize() {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    /* ---------- pause when the canvas is not on screen (saves battery) ---------- */
    const io = new IntersectionObserver((entries) => {
      v.onScreen = entries[0].isIntersecting;
      if (v.onScreen) start();
    });
    io.observe(canvas);

    /* ---------- mouse / touch: drag to turn, wheel to zoom ---------- */
    let lastX = 0, lastY = 0, idleTimer = null;
    canvas.addEventListener("pointerdown", (e) => {
      v.dragging = true; lastX = e.clientX; lastY = e.clientY;
      v.target = null;
      canvas.setPointerCapture(e.pointerId);
      clearTimeout(idleTimer);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!v.dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      v.rotY += dx * 0.008; v.rotX += dy * 0.008;
      v.velY = dx * 0.004; v.velX = dy * 0.004;
    });
    const endDrag = () => {
      if (!v.dragging) return;
      v.dragging = false;
      if (opts.autoResume !== false) {
        const wasAuto = v.autoRotate;
        v.autoRotate = false;
        idleTimer = setTimeout(() => { v.autoRotate = wasAuto && !reduceMotion; }, 2500);
      }
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    if (opts.wheelZoom) {
      canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        v.zoom = clamp(v.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 2.4);
      }, { passive: false });
    }

    /* ---------- the animation loop ---------- */
    function start() {
      if (v.running || !v.onScreen) return;
      v.running = true;
      v.lastT = 0;
      requestAnimationFrame(frame);
    }
    function frame(t) {
      if (!v.onScreen || document.hidden) { v.running = false; return; }
      const dt = v.lastT ? Math.min(0.05, (t - v.lastT) / 1000) : 0.016;
      v.lastT = t;
      update(dt);
      draw(dt);
      requestAnimationFrame(frame);
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });

    function update(dt) {
      if (!v.dragging) {
        if (v.autoRotate) v.rotY += v.spin * dt;
        v.rotY += v.velY; v.rotX += v.velX;      // keep sliding a little after a drag
        v.velX *= 0.92; v.velY *= 0.92;
      }
      if (v.target) {                             // smooth "fly to" a view
        const k = 1 - Math.exp(-dt * 3.5);
        let d = v.target.rotY - v.rotY;
        d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest way round
        v.rotY += d * k;
        v.rotX += (v.target.rotX - v.rotX) * k;
        v.zoom += (v.target.zoom - v.zoom) * k;
        if (Math.abs(d) < 0.002 && Math.abs(v.target.rotX - v.rotX) < 0.002) v.target = null;
      }
      v.rotX = clamp(v.rotX, -1.35, 1.35);
      // layers fade in/out smoothly
      for (const name of Object.keys(v.layerOn)) {
        const goal = v.layerOn[name] ? 1 : 0;
        const a = v.layerAlpha[name] ?? goal;
        v.layerAlpha[name] = a + (goal - a) * (1 - Math.exp(-dt * 6));
      }
      // new "signals" travel along the connections (neurons firing)
      if (v.links.length && !reduceMotion) {
        v.pulseBank += v.activity * dt * 7;
        while (v.pulseBank >= 1) {
          v.pulseBank -= 1;
          const li = (Math.random() * v.links.length) | 0;
          const [a, b] = v.links[li];
          if (alphaOf(v.points[a]) > 0.3 && alphaOf(v.points[b]) > 0.3) {
            v.pulses.push({ a: Math.random() < 0.5 ? a : b, b: 0, li, t: 0 });
            const p = v.pulses[v.pulses.length - 1];
            p.b = p.a === a ? b : a;
          }
        }
      }
      for (const p of v.pulses) {
        p.t += dt * 1.8;
        if (p.t >= 1 && !p.done) {
          p.done = true;
          const target = v.points[p.b];
          target.flash = 1;
          if (v.onFire) v.onFire(target);
        }
      }
      v.pulses = v.pulses.filter((p) => p.t < 1.15);
      for (const p of v.points) {
        if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 2.2);
        if (p.mix < 1) p.mix = Math.min(1, p.mix + dt / 1.4);
      }
    }

    function alphaOf(p) {
      let a = (v.layerAlpha[p.layer] ?? 1) * (p.alpha ?? 1);
      if (v.focusLayer && p.layer !== v.focusLayer) a *= 0.18;
      return a;
    }

    /* rotate + perspective: turns (x, y, z) into a spot on the screen */
    const CAM = 3.2;
    function project(p, out, R, cx, cy, cY, sY, cX, sX) {
      const x1 = p.x * cY + p.z * sY;
      const z1 = -p.x * sY + p.z * cY;
      const y2 = p.y * cX - z1 * sX;
      const z2 = p.y * sX + z1 * cX;
      const f = CAM / (CAM - z2);
      out.sx = cx + x1 * R * f;
      out.sy = cy - y2 * R * f;
      out.f = f;
      out.depth = z2;
    }

    const order = [];
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const R = Math.min(W, H) * v.scale * v.zoom;
      const cx = W / 2, cy = H / 2 + (opts.offsetY || 0) * H;
      const cY = Math.cos(v.rotY), sY = Math.sin(v.rotY), cX = Math.cos(v.rotX), sX = Math.sin(v.rotX);

      for (const p of v.points) project(p, p, R, cx, cy, cY, sY, cX, sX);

      // 1. thin lines (outer skin, MEA chip)
      ctx.lineWidth = 1;
      const tmp = {}, tmp2 = {};
      for (const line of v.lines) {
        const la = (v.layerAlpha[line.layer] ?? 1) * (v.focusLayer && v.focusLayer !== line.layer ? 0.18 : 1);
        if (la < 0.02) continue;
        ctx.strokeStyle = `rgba(${line.color},${(line.alpha ?? 0.25) * la})`;
        ctx.beginPath();
        line.pts.forEach((q, i) => {
          project(q, tmp, R, cx, cy, cY, sY, cX, sX);
          i ? ctx.lineTo(tmp.sx, tmp.sy) : ctx.moveTo(tmp.sx, tmp.sy);
        });
        if (line.closed) ctx.closePath();
        ctx.stroke();
      }

      // 2. connections between neurons (3 brightness groups: far, middle, near)
      const groups = [[], [], []];
      for (const [a, b] of v.links) {
        const pa = v.points[a], pb = v.points[b];
        const al = Math.min(alphaOf(pa), alphaOf(pb));
        if (al < 0.05) continue;
        const d = (pa.depth + pb.depth) / 2;
        groups[d < -0.3 ? 0 : d < 0.3 ? 1 : 2].push(pa, pb);
      }
      [0.05, 0.1, 0.17].forEach((alpha, gi) => {
        ctx.strokeStyle = `rgba(${v.linkColor},${alpha})`;
        ctx.beginPath();
        const g = groups[gi];
        for (let i = 0; i < g.length; i += 2) { ctx.moveTo(g[i].sx, g[i].sy); ctx.lineTo(g[i + 1].sx, g[i + 1].sy); }
        ctx.stroke();
      });

      // 3. cells, far ones first
      order.length = v.points.length;
      for (let i = 0; i < v.points.length; i++) order[i] = i;
      order.sort((i, j) => v.points[i].depth - v.points[j].depth);
      ctx.globalCompositeOperation = "lighter"; // glows add up like real light
      for (const i of order) {
        const p = v.points[i];
        let a = alphaOf(p);
        if (a < 0.02) continue;
        a *= 0.45 + 0.55 * clamp((p.depth + 1.2) / 2.4, 0, 1); // far cells are dimmer
        const size = p.r * R * p.f * 2.4;
        if (p.mix < 1 && p.prev) {                              // colour change animation
          ctx.globalAlpha = a * (1 - p.mix);
          ctx.drawImage(sprite(p.prev), p.sx - size / 2, p.sy - size / 2, size, size);
        }
        ctx.globalAlpha = a * (p.mix < 1 && p.prev ? p.mix : 1);
        ctx.drawImage(sprite(p.color), p.sx - size / 2, p.sy - size / 2, size, size);
        if (p.flash > 0) {                                       // neuron just fired
          const s2 = size * (1.6 + p.flash);
          ctx.globalAlpha = a * p.flash * 0.8;
          ctx.drawImage(sprite("#ffffff"), p.sx - s2 / 2, p.sy - s2 / 2, s2, s2);
        }
      }

      // 4. signals travelling along connections
      for (const pu of v.pulses) {
        const pa = v.points[pu.a], pb = v.points[pu.b];
        const t = Math.min(1, pu.t);
        const x = pa.sx + (pb.sx - pa.sx) * t, y = pa.sy + (pb.sy - pa.sy) * t;
        const s = 9 * pa.f;
        ctx.globalAlpha = Math.min(alphaOf(pa), alphaOf(pb)) * (pu.t > 1 ? 1 - (pu.t - 1) / 0.15 : 1);
        ctx.drawImage(sprite("#e0fbff"), x - s / 2, y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      // 5. numbered labels that follow the model
      for (const h of v.hotspots) {
        project(h.pos, tmp2, R, cx, cy, cY, sY, cX, sX);
        const la = (v.layerAlpha[h.layer] ?? 1) * (v.focusLayer && v.focusLayer !== h.layer ? 0.25 : 1);
        const behind = tmp2.depth < -0.15;
        h.el.style.transform = `translate(${tmp2.sx}px, ${tmp2.sy}px)`;
        h.el.style.opacity = la < 0.05 ? 0 : behind ? 0.35 * la : la;
        h.el.style.pointerEvents = la < 0.05 ? "none" : "auto";
        h.el.classList.toggle("behind", behind);
      }
    }

    /* ---------- things other code can call ---------- */
    v.setScene = (scene) => {
      v.points = scene.points; v.links = scene.links || []; v.lines = scene.lines || [];
      v.pulses = [];
      v.activity = scene.activity ?? 1;
      v.layerOn = {}; v.layerAlpha = {};
      for (const p of v.points) { p.mix = p.mix ?? 1; p.flash = 0; v.layerOn[p.layer] = true; }
      for (const l of v.lines) v.layerOn[l.layer] = true;
      // labels
      if (opts.overlay) {
        opts.overlay.innerHTML = "";
        v.hotspots = (scene.hotspots || []).map((h, i) => {
          const el = document.createElement("button");
          el.className = "hotspot";
          el.type = "button";
          el.innerHTML = `<span>${h.num ?? i + 1}</span>${h.label ? `<em>${h.label}</em>` : ""}`;
          el.setAttribute("aria-label", h.label || "Part " + (i + 1));
          el.addEventListener("click", () => opts.onHotspot && opts.onHotspot(h, i));
          opts.overlay.appendChild(el);
          return { ...h, el };
        });
      }
      start();
    };
    v.setLayer = (name, on) => { v.layerOn[name] = on; };
    v.focus = (layer) => { v.focusLayer = layer; };
    v.flyTo = (view) => { v.target = { rotX: view.rotX ?? v.rotX, rotY: view.rotY ?? v.rotY, zoom: view.zoom ?? v.zoom }; };
    // turn the model so a 3D point faces the viewer
    v.flyToPoint = (p, zoom = 1.35) => {
      const rotY = Math.atan2(-p.x, p.z);
      const z1 = Math.hypot(p.x, p.z);
      v.flyTo({ rotY, rotX: clamp(-Math.atan2(p.y, z1 || 0.001), -1.2, 1.2), zoom });
    };
    v.setColor = (p, hex) => {
      if (p.color === hex) return;
      p.prev = p.color; p.color = hex; p.mix = 0;
    };
    v.reset = () => { v.flyTo({ rotX: opts.rotX ?? -0.3, rotY: v.rotY, zoom: 1 }); v.focusLayer = null; };
    v.destroy = () => { v.onScreen = false; ro.disconnect(); io.disconnect(); };
    return v;
  }

  return { create, sprite };
})();
