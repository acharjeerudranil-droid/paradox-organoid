/* =========================================================
   landing.js — the welcome (home) page
   ========================================================= */
(() => {
  /* 1. the big 3D brain */
  const brain = Viewer3D.create(document.getElementById("heroBrain"), {
    overlay: document.getElementById("heroOverlay"), scale: 0.46, rotX: -0.15, rotY: 1.1, spin: 0.2,
  });
  brain.setScene(Models3D.buildBrain(1500));
  // labels just show names here
  brain.hotspots.forEach((h) => {
    h.el.querySelector("em") || h.el.insertAdjacentHTML("beforeend", `<em>${h.label}</em>`);
  });

  /* 2. the explainer video */
  Explainer.mount(document.getElementById("player"));

  /* 3. sections slide in when you scroll to them */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("show"); io.unobserve(e.target); } });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((el, i) => {
    el.style.transitionDelay = (i % 5) * 0.08 + "s";
    io.observe(el);
  });

  /* 4. numbers count up */
  document.querySelectorAll("[data-count]").forEach((el) => {
    const goal = +el.dataset.count;
    let n = 0;
    const timer = setInterval(() => { n++; el.textContent = n; if (n >= goal) clearInterval(timer); }, 160);
  });

  /* 5. small animations in "Our big idea" */
  function sharpCanvas(c) {
    const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = r.width * dpr; c.height = r.height * dpr;
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: r.width, H: r.height };
  }
  const sc = document.getElementById("structCanvas"), fc = document.getElementById("funcCanvas");
  const cells = [...Array(70)].map(() => ({ x: Math.random(), y: Math.random(), bad: Math.random() < 0.25, p: Math.random() * 6 }));
  let s = sharpCanvas(sc), f = sharpCanvas(fc);
  window.addEventListener("resize", () => { s = sharpCanvas(sc); f = sharpCanvas(fc); });
  let t = 0;
  function animate() {
    t += 0.016;
    // structure: glowing cells, damaged ones get a red ring
    s.ctx.clearRect(0, 0, s.W, s.H);
    s.ctx.globalCompositeOperation = "lighter";
    for (const c of cells) {
      const x = 12 + c.x * (s.W - 24), y = 12 + c.y * (s.H - 24), size = 18 + 3 * Math.sin(t * 2 + c.p);
      s.ctx.drawImage(Viewer3D.sprite(c.bad ? "#fb7185" : "#38bdf8"), x - size / 2, y - size / 2, size, size);
    }
    s.ctx.globalCompositeOperation = "source-over";
    // function: a scrolling MEA signal with spikes
    f.ctx.clearRect(0, 0, f.W, f.H);
    f.ctx.strokeStyle = "#fbbf24"; f.ctx.lineWidth = 2; f.ctx.beginPath();
    for (let x = 0; x <= f.W; x += 2) {
      const k = x / 9 + t * 6;
      const spike = Math.sin(k * 0.9) > 0.97 ? -42 : Math.sin(k * 0.9) > 0.94 ? 22 : 0;
      const y = f.H / 2 + Math.sin(k) * 3 + Math.sin(k * 2.3) * 2 + spike;
      x ? f.ctx.lineTo(x, y) : f.ctx.moveTo(x, y);
    }
    f.ctx.stroke();
    requestAnimationFrame(animate);
  }
  animate();
})();
