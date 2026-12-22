// Reine Rechen- und Auslese-Logik, ohne Browser testbar.

export const DEFAULT_TARGETS = { kcal: 2400, p: 180, c: 240, f: 93 };
export const UNITS = ["g", "ml", "Stück", "Portion"];
export const MACROS = [
  { key: "p", name: "Protein" },
  { key: "c", name: "Kohlenhydrate" },
  { key: "f", name: "Fett" },
];
// ref = EU-Referenzwert für Erwachsene (LMIV, Anhang XIII). null = es gibt keinen.
export const MICROS = [
  { key: "b12_ug", name: "Vitamin B12", unit: "µg", ref: 2.5, info: "Für Blutbildung und Nerven" },
  { key: "biotin_ug", name: "Biotin", unit: "µg", ref: 50, info: "Für Haut, Haare und Stoffwechsel" },
  { key: "calcium_mg", name: "Calcium", unit: "mg", ref: 800, info: "Für Knochen, Zähne und Muskeln" },
  { key: "eisen_mg", name: "Eisen", unit: "mg", ref: 14, info: "Für Blutbildung und Sauerstofftransport" },
  { key: "zink_mg", name: "Zink", unit: "mg", ref: 10, info: "Für Immunsystem und Haut" },
  { key: "magnesium_mg", name: "Magnesium", unit: "mg", ref: 375, info: "Für Muskeln und Nerven" },
  { key: "omega3_mg", name: "Omega-3 (EPA/DHA)", unit: "mg", ref: null, info: "Für die Herzfunktion" },
  { key: "kreatin_g", name: "Kreatin", unit: "g", ref: null, info: "Für Kraft bei kurzer, intensiver Belastung" },
];
const MAX = 99999;

export const GEMINI_TEMPLATE = `Schätze die Nährwerte des Essens auf meinem Foto oder in meinem Video.
Antworte nur mit einem JSON-Codeblock in genau diesem Aufbau, ohne weiteren Text:

{"mahlzeiten":[{"name":"","menge":0,"einheit":"g","kcal":0,"protein":0,"kohlenhydrate":0,"fett":0,"mikros":{${MICROS.map((m) => `"${m.key}":0`).join(",")}}}]}

Regeln:
- Ein Eintrag pro Gericht oder Produkt.
- Werte gelten für die gezeigte Portion, nicht pro 100 g.
- protein, kohlenhydrate und fett in Gramm. einheit ist "g" oder "ml".
- Nur Zahlen mit Punkt als Dezimalzeichen, keine Einheiten in den Werten.
- Was du nicht schätzen kannst, setzt du auf null. Erfinde nichts.`;

// Vorlage, um Mikros für eine schon eingetragene Mahlzeit nachzuholen.
export function microTemplate(m) {
  const facts = [m.info, m.amount ? `${m.amount} ${m.unit}` : "", `${m.kcal} kcal`, ...MACROS.map(({ key, name }) => (m[key] === null ? "" : `${m[key]} g ${name}`))].filter(Boolean).join(", ");
  const shape = { mahlzeiten: [{ name: m.name, kcal: m.kcal, mikros: Object.fromEntries(MICROS.map((x) => [x.key, null])) }] };
  return `Schätze die Mikronährstoffe für diese Mahlzeit: ${m.name} (${facts}).
Antworte nur mit einem JSON-Codeblock in genau diesem Aufbau, ohne weiteren Text:

${JSON.stringify(shape)}

Regeln:
- Ersetze jedes null unter "mikros" durch deine Schätzung für die ganze Portion. Ändere sonst nichts.
- Nur Zahlen mit Punkt als Dezimalzeichen, keine Einheiten in den Werten.
- Was du nicht schätzen kannst, bleibt null. Erfinde nichts.`;
}

/* ---------- Datum ---------- */
const pad = (n) => String(n).padStart(2, "0");
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export function isDateKey(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && dateKey(keyToDate(s)) === s;
}
const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const DAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
export const weekday = (key) => DAYS[keyToDate(key).getDay()];
export function shortDate(key) {
  const d = keyToDate(key);
  return `${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}
export function dayLabel(key, today = dateKey()) {
  const rel = { [today]: "Heute", [addDays(today, -1)]: "Gestern", [addDays(today, 1)]: "Morgen" }[key];
  const year = key.slice(0, 4) !== today.slice(0, 4) ? ` ${key.slice(0, 4)}` : "";
  return `${rel || weekday(key)}, ${shortDate(key)}${year}`;
}

/* ---------- Zahlen ---------- */
// Liest "1.040", "12,5", "~30 g". Liefert null, wenn keine gültige Zahl ab 0 drinsteht.
export function parseNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= MAX ? v : null;
  if (typeof v !== "string") return null;
  const m = v.match(/[-−]?\d[\d.,]*/);
  if (!m || /^[-−]/.test(m[0])) return null;
  let s = m[0].replace(/[.,]+$/, "");
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) && n <= MAX ? n : null;
}
export const round1 = (n) => Math.round((n + Number.EPSILON) * 10) / 10;
export function fmt(n) {
  return n === null || n === undefined ? "–" : round1(n).toLocaleString("de-DE", { maximumFractionDigits: 1, useGrouping: "always" });
}

// Kleine Mikro-Mengen nicht auf 0 runden.
export function fmtMicro(n) {
  if (n > 0 && n < 0.01) return "<0,01";
  return n < 1 ? n.toLocaleString("de-DE", { maximumFractionDigits: 2 }) : fmt(n);
}

/* ---------- Rechnen ---------- */
export function macroKcal(m) {
  if ([m.p, m.c, m.f].some((x) => x === null || x === undefined)) return null;
  return Math.round(m.p * 4 + m.c * 4 + m.f * 9);
}
// Liefert die aus Makros berechneten kcal, wenn sie deutlich abweichen, sonst null.
export function kcalMismatch(m) {
  const calc = macroKcal(m);
  if (calc === null || m.kcal === null || m.kcal === undefined) return null;
  return Math.abs(calc - m.kcal) > Math.max(40, 0.15 * Math.max(calc, m.kcal)) ? calc : null;
}
export function sumDay(meals, key) {
  const list = meals.filter((m) => m.date === key);
  const out = { count: list.length, kcal: 0, p: 0, c: 0, f: 0, missing: { p: 0, c: 0, f: 0 }, list };
  for (const m of list) {
    out.kcal += m.kcal;
    for (const k of ["p", "c", "f"]) m[k] === null ? out.missing[k]++ : (out[k] += m[k]);
  }
  for (const k of ["kcal", "p", "c", "f"]) out[k] = round1(out[k]);
  return out;
}
// Summe eines Tages, oder null, wenn zu diesem Wert gar nichts bekannt ist.
export const known = (d, k) => (d.count && d.missing[k] !== d.count ? d[k] : null);
// Mikros einer Mahlzeit, größter Anteil am Tagesbedarf zuerst. Ohne Referenzwert ist pct null.
export function mealMicros(m) {
  return MICROS.filter((mi) => typeof m.micros?.[mi.key] === "number" && m.micros[mi.key] > 0)
    .map((mi) => ({ ...mi, val: m.micros[mi.key], pct: mi.ref ? Math.round((m.micros[mi.key] / mi.ref) * 100) : null }))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
}
export const hasMicros = (m) => Object.keys(m.micros || {}).length > 0;
export function sumMicros(meals, key) {
  const list = meals.filter((m) => m.date === key);
  return MICROS.map((mi) => {
    const vals = list.map((m) => m.micros?.[mi.key]).filter((v) => typeof v === "number");
    return { ...mi, from: vals.length, total: list.length, sum: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 1000) / 1000 : null };
  });
}
export function weekStats(meals, endKey) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(endKey, i - 6);
    return { key, ...sumDay(meals, key) };
  });
  const filled = days.filter((d) => d.count > 0);
  // Tage mit unbekannten Makros zählen für dieses Makro nicht mit, sonst wäre der Schnitt zu niedrig.
  const avg = {}, n = {};
  for (const k of ["kcal", "p", "c", "f"]) {
    const use = filled.filter((d) => !d.missing[k]);
    n[k] = use.length;
    avg[k] = use.length ? round1(use.reduce((a, d) => a + d[k], 0) / use.length) : null;
  }
  return { days, filled: filled.length, avg, n };
}

/* ---------- Prüfen von Einträgen ---------- */
let counter = 0;
export function newId() {
  return `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
const text = (v, max) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
export function cleanMeal(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name, 120);
  const kcal = parseNumber(raw.kcal);
  if (!name || kcal === null || !isDateKey(raw.date)) return null;
  const micros = {};
  if (raw.micros && typeof raw.micros === "object")
    for (const mi of MICROS) {
      const v = parseNumber(raw.micros[mi.key]);
      if (v !== null) micros[mi.key] = v;
    }
  return {
    id: text(raw.id, 80) || newId(),
    date: raw.date,
    name,
    info: text(raw.info, 120),
    amount: parseNumber(raw.amount),
    unit: UNITS.includes(raw.unit) ? raw.unit : "g",
    kcal,
    p: parseNumber(raw.p),
    c: parseNumber(raw.c),
    f: parseNumber(raw.f),
    micros,
    source: raw.source === "gemini" ? "gemini" : "hand",
  };
}
export function cleanTargets(raw) {
  const out = {};
  for (const k of ["kcal", "p", "c", "f"]) {
    const v = parseNumber(raw?.[k]);
    if (!v) return null;
    out[k] = v;
  }
  return out;
}

/* ---------- Export und Import ---------- */
export function exportData(state) {
  return JSON.stringify({ app: "ernaehrungs-tracker", version: 1, targets: state.targets, meals: state.meals }, null, 2);
}
export function parseImport(str) {
  let raw;
  try { raw = JSON.parse(str); } catch { throw new Error("Die Datei ist kein gültiges Backup."); }
  if (raw?.app !== "ernaehrungs-tracker" || !Array.isArray(raw.meals)) throw new Error("Die Datei stammt nicht aus dieser App.");
  if (raw.version !== 1) throw new Error("Diese Backup-Version kenne ich nicht.");
  const seen = new Set();
  const meals = raw.meals.map(cleanMeal).filter((m) => m && !seen.has(m.id) && seen.add(m.id));
  return { meals, skipped: raw.meals.length - meals.length, targets: cleanTargets(raw.targets) };
}
export function mergeMeals(own, incoming) {
  const ids = new Set(own.map((m) => m.id));
  return [...own, ...incoming.filter((m) => !ids.has(m.id))];
}
