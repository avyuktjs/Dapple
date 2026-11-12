import { LANG_MODEL_HI, LANG_MODEL_EN, LANG_MODEL_HI_TOTAL, LANG_MODEL_EN_TOTAL } from "../../shared/lang-model.ts";

const VOCAB = Math.max(LANG_MODEL_HI_TOTAL, LANG_MODEL_EN_TOTAL);
const hiKeys = new Set(Object.keys(LANG_MODEL_HI));
const enKeys = new Set(Object.keys(LANG_MODEL_EN));
const TRIC = (s) => {
  s = s.toLowerCase().replace(/[^a-z\s]/g, " ").trim();
  const out = [];
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const w = `^${word}$`;
    for (let i = 0; i < w.length - 2; i++) out.push(w.slice(i, i + 3));
  }
  return out;
};

function score(s) {
  let hi = 0;
  let en = 0;
  for (const tri of TRIC(s)) {
    // add-0.25 smoothing against the union vocab
    hi += Math.log(((LANG_MODEL_HI[tri] ?? 0) + 0.25) / (LANG_MODEL_HI_TOTAL + 0.25 * VOCAB));
    en += Math.log(((LANG_MODEL_EN[tri] ?? 0) + 0.25) / (LANG_MODEL_EN_TOTAL + 0.25 * VOCAB));
  }
  return { hi: hi.toFixed(1), en: en.toFixed(1), ratio: (hi / Math.abs(en || 1)).toFixed(2), llr: (hi - en).toFixed(1) };
}

for (const s of [
  "Casa Tupka Anthemo",
  "Chaand Baaliyaan",
  "Mahiye Jimikki Kammal",      // Malayalam
  "Espresso",
  "Blinding Lights",
  "Shape of You",
  "Tere Vaaste",                // Hindi
  "Kesariya",                   // Hindi
  "Someone Like You",           // English
  "Tujhe Kitna Chahne Lage",    // Hindi
  "Señorita",                   // Spanish -> ?
  "Dil Chata hai",              // Hindi
  "Rockstar",                   // English -> ?
  "Photograph",                 // English
]) {
  console.log(JSON.stringify(s), score(s));
}
