/* =========================================================
   bg.js — the moving "neuron network" behind every page
   Dots drift slowly. When two dots are close we draw a faint
   line between them, so it looks like a living network.
   ========================================================= */
(() => {
  const canvas = document.createElement("canvas");
  canvas.id = "bgCanvas";
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W, H, dots = [];

  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
    const count = Math.round(Math.min(90, (W * H) / 22000));
    dots = [];
    for (let i = 0; i < count; i++) {
      dots.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
        r: 1 + Math.random() * 1.6,
      });
    }
  }
  window.addEventListener("resize", resize);
  resize();

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const d of dots) {
      if (!still) { d.x += d.vx; d.y += d.vy; }
      if (d.x < 0 || d.x > W) d.vx *= -1;   // bounce off the edges
      if (d.y < 0 || d.y > H) d.vy *= -1;
    }
    // lines between close dots (closer = brighter)
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i], b = dots[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 140) {
          ctx.strokeStyle = `rgba(103,232,249,${0.12 * (1 - dist / 140)})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.fillStyle = "rgba(167,243,255,0.55)";
    for (const d of dots) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
    if (!still && !document.hidden) requestAnimationFrame(draw);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !still) requestAnimationFrame(draw); });
  draw();
})();
