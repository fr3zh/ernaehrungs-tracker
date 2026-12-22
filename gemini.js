// Liest Antworten aus der Gemini-App. Reihenfolge: JSON, Tabelle, Fließtext.
// Ergebnis: { meals, clean, notes }. notes sind Warnungen für die Prüfansicht.
import { MICROS, parseNumber, round1 } from "./logic.js";

const LABEL = { kcal: "kilokalorien|kalorien|energie|brennwert|kcal", p: "proteine?|eiwei(?:ß|ss)", c: "kohlenhydrate|kohlenhydraten|carbs|kh", f: "fette?" };
const KEYS = ["kcal", "p", "c", "f"];
const TOTAL = /gesamt|summe|zusammen|total/i;
// Nur echte Summenzeilen, nicht "Gesamtes Menü mit Huhn".
const TOTAL_NAME = /^(?:(?:ins)?gesamt(?:summe|werte?|menge)?|gesamte mahlzeit|summe|total|(?:alles )?zusammen)(?:\s+(?:aller gerichte|alle gerichte|pro portion|kcal))?\s*(?:\([^)]*\))?\s*:?$/iu;
const MAX_LEN = 50000;
const PER100 = /(?:pro|je|auf|\/)\s*100\s*(?:g|ml|gramm)?(?![\d\p{L}])/iu;
const NOT_EATEN = /übrig|verbleib|\bbleib(?:en|t)\b|tagesziel|tagesbedarf|kalorienziel|\bziel\b|\bnoch\b.*\b(?:offen|frei|essen)\b/i;
const NOTE = {
  cut: "Die Antwort bricht mittendrin ab. Wahrscheinlich fehlen Gerichte oder Werte.",
  per100: "Die Werte gelten offenbar pro 100 g und nicht für deine Portion.",
  extra: "Neben den Daten steht noch Text mit kcal-Angaben. Prüfe, ob ein Gericht fehlt.",
  long: "Der Text ist zu lang. Kopiere nur die letzte Antwort von Gemini.",
  loose: "Gemini hat sich nicht an die Vorlage gehalten. Bitte Werte und Anzahl der Gerichte besonders genau prüfen.",
};

/* ---------- Werte ---------- */
const N = "\\d{1,3}(?: \\d{3}){1,2}(?:,\\d{1,3})?(?!\\d)|\\d[\\d.,]{0,11}";
const FILL = "(?:ca\\.?|circa|etwa|rund|ungefähr|jeweils|beträgt|bei|von|~|≈)";
const VAL = `(${N})(?:\\s*(?:-|–|—|bis)\\s*(${N}))?`;
function number(s, key) {
  let t = s.replace(/ /g, "").replace(/[.,]+$/, "");
  if (key === "kcal" && /^[1-9]\d{0,2}[.,]\d{3}$/.test(t)) t = t.replace(/[.,]/, "");
  return parseNumber(t);
}
function mean(a, b, key) {
  const lo = number(a, key), hi = b ? number(b, key) : null;
  return lo === null ? null : round1(hi === null ? lo : (lo + hi) / 2);
}
function value(v, key, unitHint = "") {
  if (typeof v === "number") return parseNumber(v) === null ? null : key === "micro" ? Math.round(v * 100) / 100 : round1(v);
  if (typeof v !== "string" || /^\s*[-−]/.test(v)) return null;
  const m = v.match(new RegExp(VAL));
  if (!m) return null;
  const n = mean(m[1], m[2], key);
  const kj = key === "kcal" && /kj/i.test(v + unitHint) && !/kcal/i.test(v);
  return n !== null && kj ? Math.round(n / 4.184) : n;
}
const unitOf = (s) => (/\bml\b|milliliter/i.test(s) ? "ml" : /stück|stk/i.test(s) ? "Stück" : /portion/i.test(s) ? "Portion" : "g");
const draft = (o) => ({ name: "", info: "", amount: null, unit: "g", kcal: null, p: null, c: null, f: null, micros: {}, source: "gemini", ...o });

// Zerlegt Endloszeilen, damit die Suche auch bei großen Texten schnell bleibt.
const shortLines = (s) => s.split("\n").flatMap((l) => (l.length > 500 ? l.match(/.{1,400}(?:\s|$)|.{400}/g) || [] : [l]));

/* ---------- JSON ---------- */
function jsonBlocks(s) {
  const blocks = [];
  let cut = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "{" && s[i] !== "[") continue;
    let depth = 0, str = false, j = i;
    for (; j < s.length; j++) {
      const ch = s[j];
      if (str) { if (ch === "\\") j++; else if (ch === '"') str = false; continue; }
      if (ch === '"') str = true;
      else if (ch === "{" || ch === "[") depth++;
      else if ((ch === "}" || ch === "]") && --depth === 0) break;
    }
    if (depth === 0 && j < s.length) { blocks.push(s.slice(i, j + 1)); i = j; }
    else if (/["'„“]\s*:/.test(s.slice(i))) cut = true;
  }
  return { blocks, cut };
}
function looseJSON(block) {
  // "kcal": 1.040 ist gültiges JSON, gemeint sind aber 1040.
  const s = block.replace(/("(?:kcal|kalorien|menge)"\s*:\s*)([1-9]\d{0,2})[., ](\d{3})(?=\s*[,}\]\n])/gi, "$1$2$3");
  try { return { data: JSON.parse(s), ok: true }; } catch { /* reparieren */ }
  let t = /"/.test(s) ? s : s.replace(/'/g, '"');
  t = t
    .replace(/(^|[\s,])\/\/[^\n]*/g, "$1")
    .replace(/(:\s*)[~≈]\s*(?=\d)/g, "$1")
    .replace(/(:\s*)(\d[\d.,]*\s*(?:-|–|bis)\s*\d[\d.,]*?)(?=\s*(?:,\s*["}\]\n]|[}\]\n]))/g, '$1"$2"')
    .replace(/(:\s*\d+),(\d+)/g, "$1.$2")
    .replace(/(:\s*)(\d+(?:\.\d+)?\s*(?:kcal|kj|mg|µg|μg|ug|ml|g))\b/gi, '$1"$2"')
    .replace(/(["\d}\]]|null)(\s*\n\s*)(?=["{])/g, "$1,$2")
    .replace(/(["\d}\]]|null)[ \t]+(?="[^"\n]*"\s*:)/g, "$1, ")
    .replace(/}\s*{/g, "},{")
    .replace(/,\s*([}\]])/g, "$1");
  try { return { data: JSON.parse(t), ok: false }; } catch { return null; }
}
const JSON_KEY = {
  name: /^(name|gericht|produkt|titel|mahlzeit|lebensmittel|bezeichnung)$/,
  amount: /^(menge|portion|gramm|gewicht)/,
  unit: /^einheit/,
  kcal: /^(kcal|kilokalorien|kalorien|calories|energie|brennwert)/,
  p: /^(protein|eiwei)/, c: /^(kohlenhydrat|carb|kh$|kh_)/, f: /^(fett|fat)(?!s)/,
  micros: /^mikro/,
};
// Diese Schlüssel meinen nicht den Wert der Portion.
const OTHER_KEY = /100|prozent|percent|%|ges[aä]e?ttigt|saturated|ziel|anteil|davon|trans/;
const LIST_KEY = /^(mahlzeiten|gerichte|meals|produkte|lebensmittel|items)$/;
const amountOf = (v) => (typeof v === "number" || /^\D*\d[\d.,\s]*(?:g|gramm|ml|milliliter|stück|stk\.?|portion(?:en)?)?\s*$/i.test(v ?? "") ? value(v, "amount") || null : null);
const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
function fromObject(o) {
  const flat = [];
  for (const [k, v] of Object.entries(o)) {
    const key = k.toLowerCase().trim();
    if (isObj(v) && OTHER_KEY.test(key)) continue;
    if (isObj(v) && !JSON_KEY.micros.test(key)) flat.push(...Object.entries(v).map(([a, b]) => [a.toLowerCase().trim(), b]));
    else flat.push([key, v]);
  }
  // Der kürzeste passende Schlüssel ist der eigentliche: "protein" vor "protein_pulver".
  const all = (k) => flat.filter(([key, v]) => JSON_KEY[k].test(key) && !OTHER_KEY.test(key) && v !== null && v !== "").sort((x, y) => x[0].length - y[0].length);
  const get = (k) => all(k)[0] || ["", null];
  // Gibt es kJ und kcal nebeneinander, gewinnt kcal.
  const energy = all("kcal").find(([k, v]) => !/kj/i.test(k + v)) || get("kcal");
  const micros = {};
  const raw = get("micros")[1];
  if (isObj(raw)) for (const mi of MICROS) { const v = value(raw[mi.key], "micro"); if (v !== null) micros[mi.key] = v; }
  const amount = get("amount")[1];
  const name = get("name")[1];
  return draft({
    name: typeof name === "string" ? name.trim().slice(0, 120) : "",
    amount: amountOf(amount), unit: unitOf(`${get("unit")[1] ?? ""} ${amount ?? ""}`),
    kcal: value(energy[1], "kcal", energy[0]), p: value(get("p")[1], "p"), c: value(get("c")[1], "c"), f: value(get("f")[1], "f"), micros,
  });
}
function collect(data, out = []) {
  if (Array.isArray(data)) { for (const x of data) collect(x, out); return out; }
  if (!isObj(data)) return out;
  const lists = Object.entries(data).filter(([, v]) => Array.isArray(v) && v.some(isObj));
  const main = lists.filter(([k]) => LIST_KEY.test(k.toLowerCase().trim()));
  const keys = Object.keys(data).map((k) => k.toLowerCase().trim());
  const has = (k) => keys.some((x) => JSON_KEY[k].test(x));
  if (main.length) for (const [, l] of main) collect(l, out);
  else if (has("kcal") || has("p")) out.push(fromObject(data)); // Zutaten oder Annahmen darin sind keine eigenen Gerichte
  else if (lists.length) for (const [, l] of lists) collect(l, out);
  else if (has("name") || has("micros")) out.push(fromObject(data));
  else for (const v of Object.values(data)) collect(v, out);
  return out;
}
function readJSON(s) {
  const { blocks, cut } = jsonBlocks(s);
  const parsed = blocks.map(looseJSON);
  const found = parsed.filter(Boolean).flatMap((p) => collect(p.data));
  const broken = parsed.some((p, i) => !p && /["']\s*:/.test(blocks[i]));
  const dishes = found.filter((m) => !TOTAL_NAME.test(m.name.trim()));
  const rest = blocks.reduce((t, b) => t.replace(b, " "), s);
  const extra = shortLines(rest).flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u)).some((l) => !TOTAL.test(l) && !NOT_EATEN.test(l) && !PER100.test(l) && mentions(l).some((m) => m.key === "kcal"));
  return { found: dishes.length ? dishes : found, extra, cut: cut || broken, ok: parsed.every((p, i) => p?.ok || !/["']\s*:/.test(blocks[i])) };
}

/* ---------- Tabellen ---------- */
const cellKey = (c) => KEYS.find((k) => new RegExp(`(?:^|[^\\p{L}])(?:${LABEL[k]})(?!\\p{L})`, "iu").test(c)) || null;
// "Kalorien: 520 kcal | Protein: 38 g" ist eine Textzeile und keine Tabelle.
const inlineValues = (cells) => cells.filter((c) => /\d/.test(c) && cellKey(c)).length >= 2;
function readTables(lines) {
  const rows = lines.map((l) => {
    const sep = l.includes("|") ? "|" : l.includes("\t") ? "\t" : null;
    if (!sep) return null;
    const t = sep === "|" ? l.trim().replace(/^\|/, "").replace(/\|$/, "") : l;
    const cells = t.split(sep).map((c) => c.trim());
    return cells.length > 1 && !inlineValues(cells) ? cells : null;
  });
  const meals = [];
  let used = false;
  for (let i = 0; i < rows.length; i++) {
    const head = rows[i];
    if (!head || head.every((c) => /^[-:\s]*$/.test(c))) continue;
    let end = i + 1;
    while (end < rows.length && rows[end]) end++;
    const body = rows.slice(i + 1, end).filter((r) => !r.every((c) => /^[-:\s]*$/.test(c)));
    const cols = head.map(cellKey);
    let out = [];
    if (cols.includes("kcal") && (!cols[0] || cols.some((k) => k && k !== "kcal")) && !head.some((c, j) => cols[j] && /\d/.test(c) && !PER100.test(c))) {
      // Eine Zeile je Gericht
      const nameAt = head.findIndex((c, j) => !cols[j] && !/menge|portion|gewicht/i.test(c));
      const amountAt = head.findIndex((c, j) => !cols[j] && /menge|portion|gewicht/i.test(c));
      out = body.map((r) => {
        const m = draft({ name: (r[nameAt] || "").slice(0, 120) });
        cols.forEach((k, j) => { if (k && !OTHER_KEY.test(head[j].toLowerCase()) && m[k] === null) m[k] = value(r[j] || "", k, head[j]); });
        if (amountAt >= 0) { m.amount = amountOf(r[amountAt] || ""); m.unit = unitOf(`${r[amountAt] || ""} ${head[amountAt]}`); }
        return m;
      });
    } else {
      // Eine Zeile je Nährwert, eine Spalte je Gericht
      const all = cellKey(head[0]) && /\d/.test(head.slice(1).join("")) ? [head, ...body] : body;
      const data = all.filter((r) => cellKey(r[0]));
      if (!data.length) { i = end - 1; continue; }
      for (let j = 1; j < head.length; j++) {
        const title = all[0] === head ? "" : head[j];
        const generic = !title || /wert|menge|portion|schätzung|angabe|gehalt/i.test(title);
        const m = draft({ name: generic || TOTAL_NAME.test(title) ? "" : title.slice(0, 120) });
        m.title = title;
        for (const r of data) { const k = cellKey(r[0]); if (m[k] === null && !/%/.test(r[j] || "")) m[k] = value(r[j] || "", k, r[0]); }
        if (!/%|anteil/i.test(title)) out.push(m);
      }
      if (out.some((m) => !PER100.test(m.title))) out = out.filter((m) => !PER100.test(m.title));
    }
    out = out.filter((m) => m.kcal !== null || m.p !== null);
    const isTotal = (m) => TOTAL_NAME.test(m.title || m.name);
    if (out.some((m) => !isTotal(m))) out = out.filter((m) => !isTotal(m));
    if (out.length) used = true;
    meals.push(...out);
    i = end - 1;
  }
  const per100 = meals.some((m) => PER100.test(m.title || ""));
  meals.forEach((m) => delete m.title);
  return used ? { meals, per100 } : null;
}

/* ---------- Fließtext und Listen ---------- */
const PAREN = "(?:\\s*\\([^)\\d]*\\))?";
const RX = Object.fromEntries(KEYS.map((k) => [k, {
  labelFirst: new RegExp(`(?<!\\p{L})(?:${LABEL[k]})(?!\\p{L})${PAREN}[\\s:=]*(?:${FILL}\\s*)*${VAL}\\s*(kcal|kj|mg|µg|gramm|g|%)?(?!\\p{L})`, "giu"),
  valueFirst: k === "kcal"
    ? new RegExp(`${VAL}\\s*(?:kcal|kilokalorien|kalorien)(?!\\p{L})`, "giu")
    : new RegExp(`${VAL}\\s*(?:g|gramm)\\s*(?:an\\s+)?(?:${LABEL[k]})(?!\\p{L})`, "giu"),
}]));
function mentions(seg) {
  // "Protein: 30 g (120 kcal)": die Klammer gehört zum Protein, nicht zum Gericht.
  let s = seg.replace(new RegExp(`((?:${LABEL.p}|${LABEL.c}|${LABEL.f})(?!\\p{L})[^()]*?)\\([^()]*kcal[^()]*\\)`, "giu"), (all, a) => a + " ".repeat(all.length - a.length));
  const scan = (kind) => KEYS.flatMap((k) => [...s.matchAll(RX[k][kind])]
    .filter((m) => kind === "valueFirst" || !m[3] || (k === "kcal" ? /^kcal$/i : /^(g|gramm)$/i).test(m[3]))
    .map((m) => ({ key: k, at: m.index, len: m[0].length, val: mean(m[1], m[2], k) })));
  const first = (l) => Math.min(Infinity, ...l.map((m) => m.at));
  const order = first(scan("labelFirst")) < first(scan("valueFirst")) ? ["labelFirst", "valueFirst"] : ["valueFirst", "labelFirst"];
  const hits = [];
  for (const kind of order) for (const m of scan(kind)) {
    if (hits.some((h) => m.at < h.at + h.len && h.at < m.at + m.len)) continue;
    hits.push(m);
  }
  return hits.filter((m) => m.val !== null).sort((a, b) => a.at - b.at);
}
const NO_NAME = /portion|gesamt|summe|zusammen|nährwert|makro|schätzung|das sind|enthält|kalorien|hier|werte|davon|pro 100|energie|total/i;
function title(raw) {
  const t = raw.replace(/^\s*(?:[-•–*+]|\d+[.)])\s+/, "").replace(/^(?:name|gericht|mahlzeit|produkt)\s*:\s*/i, "");
  const am = t.match(new RegExp(`(${N})\\s*(g|ml|gramm)(?!\\p{L})`, "iu"));
  const name = t.replace(/\([^)]*\)?/g, " ").replace(/(?:[\s:–\-(,=~]|(?<!\p{L})(?:ca\.?|circa|etwa|rund))+$/giu, "").replace(/\s+/g, " ").trim();
  return { name: name.length <= 70 && /\p{L}{2}/u.test(name) && !NO_NAME.test(name) ? name : "", amount: am ? number(am[1], "amount") : null, unit: am ? unitOf(am[2]) : "g" };
}
const SHORT = { P: "Protein", K: "Kohlenhydrate", C: "Kohlenhydrate", F: "Fett" };
function plain(l) {
  const cells = l.trim().replace(/^\||\|$/g, "").split("|");
  return (inlineValues(cells) ? cells.join(" – ") : l.replace(/\|/g, " "))
    .replace(/\([^()]*%[^()]*\)/g, " ").replace(/\d[\d.,]*\s*%\s*(?:de[srm]|vom|deines)[^,;.]*/gi, " ")
    .replace(new RegExp(`zwischen\\s+(${N})\\s*(?:kcal|g)?\\s+und\\s+(${N})`, "gi"), "$1-$2")
    .replace(/(?<!\p{L})([PKCF])\s*:?\s*(?=\d[\d.,]*\s*g(?!\p{L}))/gu, (x, k) => `${SHORT[k]}: `)
    .replace(/(\d\s*g)\s+([PKCF])(?!\p{L})/gu, (x, g, k) => `${g} ${SHORT[k]}`);
}
function readText(lines) {
  const segs = lines.map(plain).flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u)).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const run = (skip100) => {
    const groups = [];
    let cur = null, pending = null, totalNext = false, skipping = false;
    for (const seg of segs) {
      const hits = mentions(seg);
      if (!hits.length) {
        skipping = PER100.test(seg) && skip100;
        totalNext = TOTAL.test(seg);
        if (!/[.!?]$/.test(seg) && !/\d\s*(?:mg|µg|kj|%)/i.test(seg)) { const t = title(seg); if (t.name) pending = t; }
        continue;
      }
      if (NOT_EATEN.test(seg) || (skip100 && (skipping || PER100.test(seg)))) continue;
      const total = totalNext || TOTAL.test(seg.slice(0, hits[0].at + hits[0].len + 15));
      let from = 0;
      for (const h of hits) {
        const dup = cur && cur[h.key] !== null;
        if (dup && h.key !== "kcal" && h.key !== "p") continue;
        if (!cur || dup || (total && !cur.total && h.key === "kcal")) {
          const before = seg.slice(from, h.at).replace(/^[\s,;.]+/, "").replace(/(?:(?<!\p{L})(?:ca\.?|circa|etwa|rund|ungefähr)\s*)+$/iu, "");
          const own = title(before);
          const labelled = /[:(–-]\s*$/.test(before) || /^\s*(?:[-•*+]|\d+[.)])\s/.test(before) || hits.filter((x) => x.key === "kcal").length > 1;
          const t = labelled && own.name && !/^(?:und|sowie|mit)$/i.test(own.name) ? own : pending;
          cur = draft({ name: t?.name.replace(/^(?:und|sowie)\s+/i, "") || "", amount: t?.amount ?? null, unit: t?.unit || "g" });
          cur.total = total;
          pending = null;
          groups.push(cur);
        }
        cur[h.key] = h.val;
        from = h.at + h.len;
      }
      totalNext = false;
    }
    return groups;
  };
  let groups = run(true), per100 = false;
  if (!groups.length) { groups = run(false); per100 = groups.length > 0; }
  const single = groups.filter((g) => !g.total && g.kcal !== null);
  const total = groups.find((g) => g.total);
  // Nennt nur die Summe Makros, ist sie brauchbarer als eine Zutatenliste ohne Makros.
  const bare = total && total.p !== null && single.every((g) => g.p === null);
  if (total) groups = single.length >= 2 && !bare ? groups.filter((g) => !g.total) : [total];
  groups.forEach((g) => delete g.total);
  return { meals: groups.filter((g) => g.kcal !== null || g.p !== null), per100 };
}

/* ---------- Einstieg ---------- */
const useful = (m) => Object.values(m.micros).some((v) => v > 0) || m.name || m.kcal || m.p || m.c || m.f;
export function parseGemini(input) {
  if (String(input ?? "").length > MAX_LEN) return { meals: [], clean: false, notes: [NOTE.long] };
  // Lange Ziffern- und Klammerfolgen sind nie Nährwerte, würden aber die Suche ausbremsen.
  const s = String(input ?? "").replace(/[\d.,]{16,}|[{[]{12,}/g, " ").replace(/[ \t]{20,}/g, " ").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\r\n?/g, "\n");
  let j = readJSON(s);
  if (!j.found.length) j = readJSON(s.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'"));
  const meals = j.found.filter(useful);
  if (meals.length) {
    const notes = [j.cut && NOTE.cut, j.extra && NOTE.extra].filter(Boolean);
    return { meals, clean: j.ok && !notes.length, notes };
  }
  if (j.found.length) return { meals: [], clean: false, notes: [] }; // nur die leere Vorlage
  const lines = shortLines(s.replace(/[*_`#]/g, ""));
  const r = readTables(lines) || readText(lines);
  const notes = [NOTE.loose];
  if (r.per100) notes.push(NOTE.per100);
  if (j.cut) notes.push(NOTE.cut);
  return { meals: r.meals, clean: false, notes: r.meals.length ? notes : [] };
}
