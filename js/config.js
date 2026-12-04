/* =========================================================
   config.js — one place for settings you may want to change
   ========================================================= */
const CONFIG = {
  /* Longest image side used for analysis (bigger = slower, more detail) */
  MAX_ANALYSIS_SIDE: 900,

  /* A drug counts as giving "recovery" when its score reaches this value (0–100) */
  RECOVERY_THRESHOLD: 20,

  /* Weighting when both imaging and MEA data exist */
  STRUCTURE_WEIGHT: 0.5,
  FUNCTION_WEIGHT: 0.5,

  /* Phenotype calls below this confidence are flagged for researcher review */
  LOW_CONFIDENCE: 0.55,

  /* Saved analyses kept per user in History */
  HISTORY_LIMIT: 25,
};
