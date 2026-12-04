/* =========================================================
   drugs.js — which drug helps the organoid most?
   Every treated organoid is compared with the SAME organoid
   before treatment (its "baseline").

   Shape score    (structure): from the image analysis
   Activity score (function) : from 6 MEA numbers
   Overall score             : the average of the two
   Scores go from -100 (much worse) to +100 (fully better).
   ========================================================= */
const DrugScoring = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const HEALTHY_TARGET = 0.9; // a healthy organoid still shows ~10 % "damage" from measuring noise

  /* The 6 brain-activity numbers an MEA chip gives us.
     For a damaged organoid, a higher number means more normal activity. */
  const MEA_KEYS = [
    { key: "firing",    name: "Firing rate",       unit: "Hz",   example: 1.2,
      tip: "How many signals (spikes) one neuron sends per second." },
    { key: "bursts",    name: "Burst rate",        unit: "/min", example: 2.0,
      tip: "How often neurons fire in quick groups (bursts). Healthy networks burst regularly." },
    { key: "sync",      name: "Synchrony",         unit: "0–1",  example: 0.25,
      tip: "How much neurons fire together, from 0 (never) to 1 (always). Shows they are connected." },
    { key: "active",    name: "Active electrodes", unit: "%",    example: 35,
      tip: "Share of chip electrodes that pick up any activity. More active spots = more working neurons." },
    { key: "netBursts", name: "Network bursts",    unit: "/min", example: 0.8,
      tip: "Bursts that spread across the WHOLE organoid at once — a sign of a connected network." },
    { key: "amplitude", name: "Spike amplitude",   unit: "µV",   example: 28,
      tip: "How strong each signal is, in microvolts. Weak signals can mean sick neurons." },
  ];

  /* shape score from the image numbers */
  function structuralScore(base, post) {
    const hB = 1 - base.defectPct / 100, hP = 1 - post.defectPct / 100;
    const healthyGain = clamp((hP - hB) / Math.max(HEALTHY_TARGET - hB, 0.05), -1, 1);  // how much of the gap to "healthy" was closed
    const coverageGain = base.coverage > 0 ? clamp(post.coverage / base.coverage - 1, -1, 1) : 0; // more neurons?
    const hasClumps = base.punctaPer100 > 1;
    const clumpDrop = hasClumps ? clamp((base.punctaPer100 - post.punctaPer100) / base.punctaPer100, -1, 1) : 0;
    const s = hasClumps
      ? 0.6 * healthyGain + 0.25 * coverageGain + 0.15 * clumpDrop
      : 0.7 * healthyGain + 0.3 * coverageGain;
    return clamp(s * 100, -100, 100);
  }

  /* % change of each MEA number (after vs before) */
  function meaChanges(baseMEA, postMEA) {
    const out = {};
    for (const m of MEA_KEYS) {
      const b = baseMEA ? baseMEA[m.key] : null, p = postMEA ? postMEA[m.key] : null;
      out[m.key] = b > 0 && p !== null && p !== undefined && !Number.isNaN(p) && p >= 0 ? (p / b - 1) * 100 : null;
    }
    return out;
  }
  /* activity score = average change, each capped at ±100 % */
  function functionalScore(changes) {
    const vals = Object.values(changes).filter((v) => v !== null).map((v) => clamp(v, -100, 100));
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  function compare(baseline, drugs) {
    const T = CONFIG.RECOVERY_THRESHOLD;
    const rows = drugs.map((d) => {
      const S = structuralScore(baseline.summary, d.summary);
      const changes = meaChanges(baseline.mea, d.mea);
      const F = functionalScore(changes);
      const hasF = F !== null;
      const overall = hasF ? CONFIG.STRUCTURE_WEIGHT * S + CONFIG.FUNCTION_WEIGHT * F : S;
      const sOK = S >= T, fOK = hasF && F >= T;

      let response, tone;
      if (hasF) {
        if (sOK && fOK) { response = "Shape + activity recovered"; tone = "green"; }
        else if (sOK) { response = "Only shape recovered"; tone = "amber"; }
        else if (fOK) { response = "Only activity recovered"; tone = "amber"; }
        else { response = "No recovery"; tone = "grey"; }
      } else {
        response = sOK ? "Shape recovered (no MEA data)" : "No shape recovery";
        tone = sOK ? "blue" : "grey";
      }

      // safety check (for toxicologists)
      const damageRise = d.summary.defectPct - baseline.summary.defectPct;
      let safety = { tone: "green", text: "Safe" };
      if (damageRise > 8 || S < -15 || (hasF && F < -15)) {
        safety = { tone: "red", text: "Harmful" };
        if (tone !== "green") { response = "Made it worse"; tone = "red"; }
      } else if (damageRise > 3) safety = { tone: "amber", text: "Watch" };

      const flags = [];
      if (safety.tone === "red") flags.push({ tone: "red", text: "More damaged neurons or weaker activity after this drug" });
      if (hasF && sOK !== fOK) flags.push({ tone: "amber", text: "Shape and activity disagree, so a researcher should double-check" });
      if (!hasF) flags.push({ tone: "grey", text: "No MEA numbers, so this result is less certain" });

      return {
        name: d.name || "Unnamed drug", dose: d.dose || "", S, F, overall, response, tone, flags, safety, changes,
        defectBefore: baseline.summary.defectPct, defectAfter: d.summary.defectPct, damageRise,
      };
    });
    rows.sort((a, b) => b.overall - a.overall);
    rows.forEach((r, i) => (r.rank = i + 1));
    return { rows, summary: writeSummary(rows) };
  }

  function writeSummary(rows) {
    if (!rows.length) return "";
    const r = (v) => Math.round(v);
    const T = CONFIG.RECOVERY_THRESHOLD;
    const best = rows[0];
    const parts = [];
    if (best.overall < T) {
      parts.push(`None of the ${rows.length} drugs helped enough (a drug needs ${T} points). The best try was ${best.name} with ${r(best.overall)}.`);
    } else {
      parts.push(`<b>${best.name}</b> works best with <b>${r(best.overall)} points</b>. ` +
        `Shape score ${r(best.S)}${best.F !== null ? `, activity score ${r(best.F)}` : ""}. ` +
        `Damaged neurons went down from ${best.defectBefore.toFixed(0)}% to ${best.defectAfter.toFixed(0)}%.`);
      if (rows[1]) parts.push(`Second place: ${rows[1].name} (${r(rows[1].overall)} points).`);
    }
    const mixed = rows.filter((x) => x.flags.some((f) => f.tone === "amber"));
    if (mixed.length) parts.push(`${mixed.map((x) => x.name).join(" and ")} fixed only the shape OR only the activity, not both.`);
    const bad = rows.filter((x) => x.safety.tone === "red");
    if (bad.length) parts.push(`⚠ ${bad.map((x) => x.name).join(", ")} made the organoid worse: possible brain-cell toxicity.`);
    return parts.join(" ");
  }

  function toCSV(result) {
    const head = ["rank", "drug", "dose", "shape_score", "activity_score", "overall", "result", "safety", "damaged_before_%", "damaged_after_%",
      ...MEA_KEYS.map((m) => m.key + "_change_%")];
    const rows = [head];
    for (const x of result.rows) rows.push([x.rank, `"${x.name}"`, `"${x.dose}"`, x.S.toFixed(1), x.F === null ? "" : x.F.toFixed(1), x.overall.toFixed(1),
      `"${x.response}"`, x.safety.text, x.defectBefore.toFixed(1), x.defectAfter.toFixed(1),
      ...MEA_KEYS.map((m) => (x.changes[m.key] === null ? "" : x.changes[m.key].toFixed(1)))]);
    return rows.map((r) => r.join(",")).join("\n");
  }

  return { compare, toCSV, MEA_KEYS };
})();
