/* =========================================================
   charts.js — small SVG charts, no external library needed
   ========================================================= */
const Charts = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /**
   * Horizontal grouped bar chart.
   * labels: ["Drug A", ...]
   * series: [{ name, color, values: [number|null, ...] }]
   * opts: { min, max, threshold, thresholdLabel }
   */
  function groupedBars(container, labels, series, opts = {}) {
    const all = series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined);
    const min = Math.floor(Math.min(opts.min ?? 0, ...all, 0) / 25) * 25;
    const max = Math.ceil(Math.max(opts.max ?? 100, ...all) / 25) * 25;
    const W = 820, left = 200, right = 60, top = 46, barH = 18, gap = 4, groupGap = 22;
    const groupH = series.length * (barH + gap) - gap;
    const H = top + labels.length * (groupH + groupGap) + 10;
    const plotW = W - left - right;
    const x = (v) => left + ((v - min) / (max - min)) * plotW;

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title || "Bar chart")}" font-family="inherit">`;
    // legend
    let lx = left;
    for (const s of series) {
      svg += `<rect x="${lx}" y="8" width="14" height="14" rx="3" fill="${s.color}"/>`;
      svg += `<text x="${lx + 20}" y="20" font-size="13" fill="#e8f1ff" font-weight="600">${esc(s.name)}</text>`;
      lx += 30 + s.name.length * 7.6;
    }
    // grid
    const ticks = [];
    for (let t = Math.ceil(min / 25) * 25; t <= max; t += 25) ticks.push(t);
    for (const t of ticks) {
      svg += `<line x1="${x(t)}" x2="${x(t)}" y1="${top - 6}" y2="${H - 10}" stroke="${t === 0 ? "rgba(232,241,255,0.6)" : "rgba(148,197,255,0.12)"}" stroke-width="${t === 0 ? 1.5 : 1}"/>`;
      svg += `<text x="${x(t)}" y="${top - 10}" font-size="11" fill="#93a6c4" text-anchor="middle">${t}</text>`;
    }
    if (opts.threshold !== undefined) {
      const tx = x(opts.threshold);
      svg += `<line x1="${tx}" x2="${tx}" y1="${top - 6}" y2="${H - 10}" stroke="#fb7185" stroke-dasharray="5 4" stroke-width="1.5"/>`;
      svg += `<text x="${tx + 4}" y="${H - 14}" font-size="11" fill="#fb7185">${esc(opts.thresholdLabel || "threshold")}</text>`;
    }
    // bars
    labels.forEach((lab, gi) => {
      const gy = top + gi * (groupH + groupGap);
      const short = lab.length > 22 ? lab.slice(0, 21) + "…" : lab;
      svg += `<text x="${left - 12}" y="${gy + groupH / 2 + 5}" font-size="14" font-weight="700" fill="#e8f1ff" text-anchor="end">${esc(short)}<title>${esc(lab)}</title></text>`;
      series.forEach((s, si) => {
        const v = s.values[gi];
        const y = gy + si * (barH + gap);
        if (v === null || v === undefined) {
          svg += `<text x="${x(0) + 6}" y="${y + barH - 5}" font-size="12" fill="#64779a" font-style="italic">no data</text>`;
          return;
        }
        const x0 = x(Math.min(0, v)), w = Math.max(1, Math.abs(x(v) - x(0)));
        svg += `<rect class="bar" style="transform-box:fill-box;transform-origin:${v >= 0 ? "left" : "right"} center;animation-delay:${gi * 0.12 + si * 0.05}s" x="${x0}" y="${y}" width="${w}" height="${barH}" rx="4" fill="${s.color}"><title>${esc(s.name)}: ${v.toFixed(1)}</title></rect>`;
        // value label: after the bar, or (for negative bars) just right of zero so it never hits the drug name
        const tx = v >= 0 ? x(v) + 6 : x(0) + 6;
        svg += `<text x="${tx}" y="${y + barH - 4}" font-size="12" font-weight="700" fill="${v >= 0 ? "#e8f1ff" : "#fb7185"}" text-anchor="start">${Math.round(v)}</text>`;
      });
    });
    svg += `</svg>`;
    container.innerHTML = svg;
  }

  /* simple HTML bars (used for defect breakdown and phenotype probabilities) */
  function hbars(container, items, opts = {}) {
    const max = opts.max ?? Math.max(1, ...items.map((i) => i.value));
    container.innerHTML = items.map((i) => `
      <div class="hbar">
        <span>${esc(i.label)}</span>
        <span class="track"><span class="fill" style="width:${Math.max(0, Math.min(100, (i.value / max) * 100))}%;background:${i.color || "var(--cyan)"}"></span></span>
        <span class="num">${opts.format ? opts.format(i.value) : i.value}</span>
      </div>`).join("");
  }

  return { groupedBars, hbars };
})();
