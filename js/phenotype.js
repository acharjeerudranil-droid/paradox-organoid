/* =========================================================
   phenotype.js — disease phenotype screen
   DEMO RULES: hand-written scoring from the image measurements.
   They work on the sample images and show how the result is
   presented, but they are NOT a trained or validated model.
   Next step for the project: train a real model on labelled images.
   ========================================================= */
const Phenotype = (() => {
  const CLASSES = {
    healthy:      { name: "No disease signs",              short: "Healthy",
                    about: "Neurons look normal in size, shape and number." },
    microcephaly: { name: "Microcephaly-type (small brain)", short: "Microcephaly-type",
                    about: "The organoid is small and many young cells are dying." },
    alzheimers:   { name: "Alzheimer's-type damage",        short: "Alzheimer's-type",
                    about: "Tiny protein-like clumps and many shrinking, dying neurons." },
    parkinsons:   { name: "Parkinson's-type neuron loss",   short: "Parkinson's-type",
                    about: "Fewer neurons than normal, but the ones left look okay." },
    neurotoxic:   { name: "Toxic damage",                   short: "Toxic damage",
                    about: "Many neurons are swollen or broken, like after a harmful chemical." },
  };

  const pos = (v) => Math.max(0, v);

  /* raw scores (higher = more likely) + the reasons behind them */
  function scoreFeatures(s) {
    const per100 = s.punctaPer100;
    const defX = pos(s.defectPct - 10);           // ~10 % "defects" are normal noise
    const orgSmall = s.fillsFrame ? 0 : pos(0.32 - s.organoidFraction);
    const sparse = pos(0.2 - s.coverage);

    const scores = {
      healthy: 2.5 - 0.12 * defX - 25 * sparse - 6 * orgSmall - 0.3 * per100,
      microcephaly: -1 + 14 * orgSmall + 0.04 * s.pyknPct,
      alzheimers: -1.5 + 0.45 * per100 + 0.08 * s.pyknPct + 0.03 * defX,
      parkinsons: -1.5 + 35 * sparse - 0.03 * defX,
      neurotoxic: -1.8 + 0.3 * s.swolPct + 0.05 * s.fragPct + 0.03 * defX,
    };

    const evidence = [];
    const f1 = (v) => v.toFixed(1);
    if (s.defectPct > 15) evidence.push(`${f1(s.defectPct)}% of neurons look damaged (healthy is under 12%).`);
    else evidence.push(`Only ${f1(s.defectPct)}% of neurons look damaged.`);
    if (per100 > 2) evidence.push(`${s.puncta} tiny protein-like clumps found between cells.`);
    if (s.pyknPct > 5) evidence.push(`${f1(s.pyknPct)}% of neurons are shrinking and dying.`);
    if (s.swolPct > 4) evidence.push(`${f1(s.swolPct)}% of neurons are swollen.`);
    if (s.fragPct > 15) evidence.push(`${f1(s.fragPct)}% of neurons are broken into pieces.`);
    if (sparse > 0.03) evidence.push(`Neurons are spread thin (they fill only ${f1(s.coverage * 100)}% of the organoid).`);
    if (orgSmall > 0.05) evidence.push(`The organoid looks small (${f1(s.organoidFraction * 100)}% of the picture).`);
    if (s.fillsFrame) evidence.push("The organoid fills the whole picture, so we could not judge its size.");
    return { scores, evidence };
  }

  function softmax(obj) {
    const keys = Object.keys(obj);
    const m = Math.max(...keys.map((k) => obj[k]));
    const ex = keys.map((k) => Math.exp(obj[k] - m));
    const sum = ex.reduce((a, b) => a + b, 0);
    return Object.fromEntries(keys.map((k, i) => [k, ex[i] / sum]));
  }

  function fromProbs(probs, evidence, source) {
    const ranked = Object.entries(probs).sort((a, b) => b[1] - a[1]);
    const [top, p1] = ranked[0];
    const p2 = ranked[1] ? ranked[1][1] : 0;
    return {
      top, name: CLASSES[top]?.name || top, about: CLASSES[top]?.about || "",
      confidence: p1, margin: p1 - p2,
      lowConfidence: p1 < CONFIG.LOW_CONFIDENCE || p1 - p2 < 0.2,
      ranked: ranked.map(([k, p]) => ({ key: k, name: CLASSES[k]?.short || k, p })),
      evidence, source,
    };
  }

  /* demo rules */
  function predictLocal(summary) {
    const { scores, evidence } = scoreFeatures(summary);
    return fromProbs(softmax(scores), evidence, "demo-rules");
  }

  /* kept "async" so a trained model could be added later without changing other files */
  async function predict(summary) {
    return predictLocal(summary);
  }

  return { predict, predictLocal, CLASSES };
})();
