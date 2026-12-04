/* =========================================================
   explainer.js — our animated explainer "video"
   It is not a video file: every frame is drawn live on a
   <canvas>. We keep a clock (time in seconds). Each chapter
   has a start and end time, and a draw function that gets
   "t" = how far through that chapter we are (0 → 1).
   ========================================================= */
const Explainer = (() => {
  const CHAPTERS = [
    { start: 0,  end: 6,  name: "Stem cells",      caption: "1 · It starts with human stem cells." },
    { start: 6,  end: 12, name: "Mini-brain",      caption: "2 · In about a month they grow into a mini-brain: an organoid." },
    { start: 12, end: 18, name: "Microscope + MEA", caption: "3 · We photograph it and record its electrical activity (MEA)." },
    { start: 18, end: 25, name: "AI check",        caption: "4 · Our software finds every neuron and marks damaged ones." },
    { start: 25, end: 33, name: "Best drug",       caption: "5 · We test drugs and rank which one heals it best: shape AND activity." },
  ];
  const LENGTH = 33;

  function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t)); // smooth start and stop

  function mount(root) {
    const canvas = root.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const caption = root.querySelector(".player-caption");
    const bigPlay = root.querySelector(".player-big-play");
    const playBtn = root.querySelector("[data-play]");
    const progress = root.querySelector(".player-progress");
    const fill = progress.querySelector("i");
    const time = root.querySelector(".player-time");
    const chapterBox = root.querySelector(".chapters");

    chapterBox.innerHTML = CHAPTERS.map((c, i) => `<button class="chapter" data-i="${i}">${c.name}</button>`).join("");

    // fixed random positions for the cells
    const rand = rng(42);
    const cells = [...Array(140)].map(() => {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      return { a, r, dmg: rand() < 0.3, kind: rand(), delay: rand() };
    });
    const drugs = [
      { name: "Drug A", s: 0.82, f: 0.9 }, { name: "Drug B", s: 0.55, f: 0.12 },
      { name: "Drug C", s: 0.08, f: 0.7 }, { name: "Drug D", s: -0.3, f: -0.4 },
    ];

    let W = 0, H = 0, clock = 0, playing = false, last = 0, started = false;
    function resize() {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render();
    }
    new ResizeObserver(resize).observe(canvas);

    function glow(x, y, size, color, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(Viewer3D.sprite(color), x - size / 2, y - size / 2, size, size);
      ctx.globalAlpha = 1;
    }
    function label(text, x, y, color = "#e8f1ff", size = 18, align = "center") {
      ctx.fillStyle = color; ctx.font = `700 ${size}px Segoe UI, system-ui, sans-serif`; ctx.textAlign = align;
      ctx.fillText(text, x, y);
    }

    /* ----- the 5 chapters ----- */
    const scenes = [
      // 1. stem cells appear and gather
      (t) => {
        const cx = W / 2, cy = H * 0.45, R = Math.min(W, H) * 0.12;
        ctx.globalCompositeOperation = "lighter";
        cells.slice(0, 40).forEach((c, i) => {
          const show = ease((t * 1.4 - c.delay * 0.6) * 3);
          const spread = 1 - ease(t * 1.2) * 0.6;
          const x = cx + Math.cos(c.a + t) * c.r * R * 2.6 * spread, y = cy + Math.sin(c.a + t) * c.r * R * 2.6 * spread;
          glow(x, y, 22 + 6 * Math.sin(t * 8 + i), "#a78bfa", show);
        });
        ctx.globalCompositeOperation = "source-over";
        label("Human stem cells", cx, H * 0.82, "#c4b5fd");
      },
      // 2. they grow into an organoid with rosettes
      (t) => {
        const cx = W / 2, cy = H * 0.45, R = Math.min(W, H) * (0.12 + 0.2 * ease(t));
        const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.1);
        g.addColorStop(0, "rgba(34,211,238,0.18)"); g.addColorStop(1, "rgba(34,211,238,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.1, 0, 7); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        cells.forEach((c, i) => {
          if (c.delay > t * 1.3) return;
          glow(cx + Math.cos(c.a) * c.r * R, cy + Math.sin(c.a) * c.r * R, 16, i % 5 ? "#34d399" : "#a78bfa", 0.9);
        });
        [[-0.35, -0.2], [0.3, 0.25], [0.1, -0.45]].forEach(([dx, dy], k) => {   // rosette rings
          const show = ease((t - 0.4 - k * 0.12) * 4);
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            glow(cx + dx * R + Math.cos(a) * R * 0.16, cy + dy * R + Math.sin(a) * R * 0.16, 14, "#67e8f9", show);
          }
        });
        ctx.globalCompositeOperation = "source-over";
        label("Brain organoid (~3 mm)", cx, H * 0.88, "#67e8f9");
      },
      // 3. microscope picture + MEA signal
      (t) => {
        const cx = W * 0.32, cy = H * 0.45, R = Math.min(W, H) * 0.3;
        ctx.strokeStyle = "rgba(103,232,249,0.35)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
        ctx.globalCompositeOperation = "lighter";
        cells.forEach((c) => glow(cx + Math.cos(c.a) * c.r * R * 0.95, cy + Math.sin(c.a) * c.r * R * 0.95, 14, "#38bdf8", 0.9));
        ctx.globalCompositeOperation = "source-over";
        const scanY = cy - R + (t * 2 % 1) * R * 2;                                   // scanning line
        ctx.fillStyle = "rgba(52,211,153,0.25)"; ctx.fillRect(cx - R, scanY - 2, R * 2, 4);
        label("Microscope image", cx, cy + R + 30, "#93c5fd", 16);
        // MEA trace on the right
        const x0 = W * 0.6, x1 = W * 0.93, y0 = H * 0.45;
        ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 2; ctx.beginPath();
        for (let x = x0; x <= x1; x += 2) {
          const k = (x - x0) / (x1 - x0) * 30 + t * 40;
          const spike = Math.sin(k * 1.7) > 0.96 ? -35 - 30 * Math.abs(Math.sin(k * 13)) : 0;
          const y = y0 + Math.sin(k) * 4 + spike;
          x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        label("MEA: neurons firing", (x0 + x1) / 2, y0 + 70, "#fde68a", 16);
      },
      // 4. AI marks every neuron
      (t) => {
        const cx = W * 0.4, cy = H * 0.45, R = Math.min(W, H) * 0.3;
        ctx.globalCompositeOperation = "lighter";
        cells.forEach((c) => glow(cx + Math.cos(c.a) * c.r * R * 0.95, cy + Math.sin(c.a) * c.r * R * 0.95, 14, "#38bdf8", 0.7));
        ctx.globalCompositeOperation = "source-over";
        let good = 0, bad = 0;
        cells.forEach((c) => {
          if (c.delay > t * 1.2) return;
          const x = cx + Math.cos(c.a) * c.r * R * 0.95, y = cy + Math.sin(c.a) * c.r * R * 0.95;
          ctx.strokeStyle = c.dmg ? "#fb7185" : "#34d399"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.stroke();
          c.dmg ? bad++ : good++;
        });
        const bx = W * 0.75;
        label(`${good}`, bx, H * 0.38, "#34d399", 44); label("healthy", bx, H * 0.38 + 24, "#93a6c4", 15);
        label(`${bad}`, bx, H * 0.62, "#fb7185", 44); label("damaged", bx, H * 0.62 + 24, "#93a6c4", 15);
      },
      // 5. drugs race, best one wins
      (t) => {
        const x0 = W * 0.24, maxW = W * 0.55, rowH = H * 0.13, y0 = H * 0.2;
        ctx.strokeStyle = "rgba(148,197,255,0.4)"; ctx.beginPath(); ctx.moveTo(x0, y0 - 20); ctx.lineTo(x0, y0 + rowH * 4); ctx.stroke();
        drugs.forEach((d, i) => {
          const y = y0 + i * rowH, grow = ease(t * 1.6 - i * 0.12);
          const score = ((d.s + d.f) / 2) * grow;
          label(d.name, x0 - 16, y + rowH * 0.45, "#e8f1ff", 17, "right");
          ctx.fillStyle = score >= 0 ? (i === 0 ? "#34d399" : "#38bdf8") : "#fb7185";
          const w = Math.abs(score) * maxW;
          ctx.fillRect(score >= 0 ? x0 : x0 - w, y + rowH * 0.15, w, rowH * 0.45);
          label(Math.round(score * 100) + "", score >= 0 ? x0 + w + 10 : x0 - w - 10, y + rowH * 0.5, "#e8f1ff", 15, score >= 0 ? "left" : "right");
        });
        if (t > 0.65) {
          const a = ease((t - 0.65) * 4);
          ctx.globalAlpha = a;
          label("Drug A heals best", W / 2, H * 0.84, "#34d399", 26);
          ctx.globalAlpha = 1;
        }
      },
    ];

    function render() {
      if (!W) return;
      ctx.clearRect(0, 0, W, H);
      const i = CHAPTERS.findIndex((c) => clock >= c.start && clock < c.end);
      const idx = i < 0 ? CHAPTERS.length - 1 : i;
      const c = CHAPTERS[idx];
      const local = Math.min(1, (clock - c.start) / (c.end - c.start));
      // fade between chapters
      ctx.globalAlpha = 1;
      scenes[idx](local);
      const fadeIn = ease((clock - c.start) / 0.6), fadeOut = ease((c.end - clock) / 0.6);
      const cover = 1 - Math.min(fadeIn, fadeOut);
      if (cover > 0 && clock > 0.01) { ctx.fillStyle = `rgba(2,6,15,${cover})`; ctx.fillRect(0, 0, W, H); }
      caption.textContent = c.caption;
      fill.style.width = (clock / LENGTH) * 100 + "%";
      time.textContent = fmt(clock) + " / " + fmt(LENGTH);
      chapterBox.querySelectorAll(".chapter").forEach((b, k) => b.classList.toggle("on", k === idx));
    }
    const fmt = (s) => `0:${String(Math.floor(s)).padStart(2, "0")}`;

    function loop(now) {
      if (!playing) return;
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      clock += dt;
      if (clock >= LENGTH) { clock = LENGTH - 0.001; setPlaying(false); bigPlay.classList.remove("hidden"); }
      render();
      if (playing) requestAnimationFrame(loop);
    }
    function setPlaying(on) {
      playing = on;
      playBtn.innerHTML = on ? "❚❚" : "▶";
      playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
      if (on) {
        if (clock >= LENGTH - 0.01) clock = 0;
        bigPlay.classList.add("hidden");
        last = 0; requestAnimationFrame(loop);
      }
    }
    bigPlay.addEventListener("click", () => { if (!started) { started = true; clock = 0; } setPlaying(true); });
    playBtn.addEventListener("click", () => { if (!started) { started = true; clock = 0; } setPlaying(!playing); });
    progress.addEventListener("click", (e) => {
      const r = progress.getBoundingClientRect();
      started = true;
      clock = ((e.clientX - r.left) / r.width) * LENGTH;
      render();
    });
    chapterBox.addEventListener("click", (e) => {
      const b = e.target.closest(".chapter"); if (!b) return;
      started = true;
      clock = CHAPTERS[+b.dataset.i].start + 0.01;
      if (!playing) setPlaying(true); else render();
    });
    clock = 13.5; // the paused picture shows the microscope chapter
    resize();
    return { play: () => setPlaying(true), pause: () => setPlaying(false) };
  }

  return { mount, CHAPTERS };
})();
