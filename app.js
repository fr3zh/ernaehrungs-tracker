import * as L from "./logic.js";
import { parseGemini } from "./gemini.js";
import { MACRO_ICONS, mealIcon } from "./icons.js";

/* ---------- Speicher ---------- */
const KEY = "ernaehrungs-tracker.v1";
const $ = (id) => document.getElementById(id);
let damaged = false;
let state = load();
let today = L.dateKey();
let day = today;
let metric = "kcal";
let toastTimer;
let goalDraft = null; // noch nicht gespeicherte Eingaben unter "Ziele"

function load() {
  let raw = null;
  let str = null;
  try { str = localStorage.getItem(KEY); } catch { /* Speicher gesperrt */ }
  try { raw = JSON.parse(str); } catch {
    // Unlesbaren Stand aufheben, statt ihn beim nächsten Eintrag zu überschreiben.
    damaged = true;
    try { localStorage.setItem(`${KEY}.defekt`, str); } catch { /* voll */ }
  }
  return {
    targets: L.cleanTargets(raw?.targets) || { ...L.DEFAULT_TARGETS },
    meals: Array.isArray(raw?.meals) ? raw.meals.map(L.cleanMeal).filter(Boolean) : [],
    theme: ["hell", "dunkel"].includes(raw?.theme) ? raw.theme : "auto",
  };
}
// Ändert den Zustand nur, wenn das Speichern wirklich geklappt hat.
function save(patch) {
  const next = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); }
  catch { toast("Speichern hat nicht geklappt. Der Speicher ist voll oder gesperrt."); return false; }
  state = next;
  render();
  return true;
}

/* ---------- Helfer ---------- */
// Baut Elemente nur über textContent, damit eingefügter Text nie als HTML läuft.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.startsWith("aria")) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const btn = (cls, label, onclick, more = {}) => h("button", { type: "button", class: cls, onclick, ...more }, label);
const plural = (n) => `${n} ${n === 1 ? "Mahlzeit" : "Mahlzeiten"}`;
const pct = (v, t) => Math.min(100, Math.max(0, (v / t) * 100));
const bar = (cls, v, t) => h("div", { class: `bar ${cls}`, "aria-hidden": "true" }, h("i", { style: { width: `${pct(v, t)}%` } }));

// Nur für die festen Bilder aus icons.js.
function pic(icon) {
  const el = h("span", { class: "pic", "aria-hidden": "true" }, icon.emoji);
  if (icon.svg) el.innerHTML = icon.svg;
  return el;
}
const NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
// Verlauf über die Mahlzeiten des Tages, so breit wie der gefüllte Balken darüber.
function spark(values, key, width) {
  let sum = 0;
  const sums = [0, ...values.map((v) => (sum += v || 0))];
  const top = Math.max(sum, 1), step = 100 / (sums.length - 1);
  const pts = sums.map((v, i) => [i * step, 28 - (v / top) * 25]);
  let line = `M${pts[0].join(" ")}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x, y] = pts[i], mid = (x0 + x) / 2;
    line += `C${mid} ${y0} ${mid} ${y} ${x} ${y}`;
  }
  const el = svgEl("svg", { class: "spark", viewBox: "0 0 100 30", preserveAspectRatio: "none", "aria-hidden": "true" },
    svgEl("path", { d: `${line}V29H0Z`, fill: `var(--${key}t)` }),
    svgEl("path", { d: line, fill: "none", stroke: `var(--${key})`, "stroke-width": "2", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }));
  el.style.width = `${Math.max(width, 6)}%`;
  return el;
}

function toast(msg, action) {
  const t = $("toast");
  clearTimeout(toastTimer);
  t.replaceChildren(h("span", {}, msg), action ? btn("", action.label, () => { t.classList.remove("on"); action.run(); }) : "");
  // In einem offenen Dialog muss der Hinweis mit nach oben, sonst liegt er dahinter.
  ($("sheet").open ? $("sheet") : document.body).append(t);
  t.classList.add("on");
  toastTimer = setTimeout(() => t.classList.remove("on"), action ? 7000 : 3000);
}
function openSheet(title, ...kids) {
  const d = $("sheet");
  if (d.contains($("toast"))) document.body.append($("toast"));
  d.replaceChildren(h("div", {}, h("div", { class: "row head" }, h("h2", { id: "sheetTitle" }, title), btn("x", "✕", closeSheet, { "aria-label": "Schließen" })), kids));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
function closeSheet() { $("sheet").close(); }
$("sheet").addEventListener("close", () => { document.body.append($("toast")); $("sheet").replaceChildren(); });

/* ---------- Ansicht: Tag ---------- */
const missingNote = (n) => n ? h("p", { class: "sub note" }, `${n} ${n === 1 ? "Eintrag" : "Einträge"} ohne Wert`) : null;

const share = (v, t) => Math.round((v / t) * 100);
function viewDay() {
  const s = L.sumDay(state.meals, day), t = state.targets;
  const over = L.round1(s.kcal - t.kcal);
  return [
    h("section", { class: "card kcal" },
      h("div", { class: "big" }, L.fmt(s.kcal), " ", h("small", {}, "kcal")),
      bar("", s.kcal, t.kcal),
      h("div", { class: "row" }, h("p", {}, h("b", {}, `${L.fmt(s.kcal)} kcal`), " verbraucht / ", h("b", {}, `${L.fmt(t.kcal)} kcal`), " Ziel"), h("b", {}, `${share(s.kcal, t.kcal)}%`)),
      over > 0 ? h("p", { class: "over" }, `${L.fmt(over)} kcal über dem Ziel`) : null),
    L.MACROS.map(({ key }) => macroCard(key, s, t[key])),
    h("section", { class: "card" },
      h("div", { class: "row head" }, h("h2", {}, "Mahlzeiten"), btn("link", "+ Von Hand", () => editMeal(null))),
      s.count ? s.list.map(mealRow) : h("p", { class: "sub" }, "Noch nichts eingetragen.")),
  ];
}
function macroCard(key, s, goal) {
  const v = s.count ? L.known(s, key) : 0, p = v === null ? null : share(v, goal), width = pct(v || 0, goal);
  return h("section", { class: `card macro m${key}` }, pic({ svg: MACRO_ICONS[key] }), h("div", {},
    h("div", { class: "row" },
      h("span", {}, h("b", {}, `${{ p: "Protein", c: "Carbs", f: "Fett" }[key]}:`), " ", h("span", { class: "nb" }, `${v === null ? "unbekannt" : `${L.fmt(v)}g verbraucht`} / ${L.fmt(goal)}g Ziel`)),
      h("span", {}, p === null ? "–" : `${p}%`)),
    h("div", { class: "mbar", "aria-hidden": "true" }, width > 0 ? h("i", { style: { width: `${width}%` } }, width >= 20 ? `${p}%` : "") : null),
    v ? spark(s.list.map((m) => m[key]), key, width) : null,
    missingNote(s.missing[key])));
}
const macroText = (m) => `${L.fmt(m.p)} g P · ${L.fmt(m.c)} g C · ${L.fmt(m.f)} g F`;
const microAmount = (x) => `ca. ${L.fmtMicro(x.val)} ${x.unit}`.replace("ca. <", "<");
function mealRow(m) {
  const micros = L.mealMicros(m), shown = micros.slice(0, 3);
  return h("button", { type: "button", class: "meal", onclick: () => showMeal(m.id) },
    pic(mealIcon(m)),
    h("span", { class: "txt" }, h("b", {}, m.name), m.info ? h("span", {}, m.info) : null, h("span", {}, macroText(m)),
      h("span", { class: "chips" }, shown.length
        ? [shown.map((x) => h("span", {}, `${x.name.replace(/ \(.*/, "").replace("Vitamin ", "")} ${microAmount(x).replace("ca. ", "~")}`)), micros.length > 3 ? h("span", {}, `+${micros.length - 3} Mikros`) : null]
        : h("span", {}, L.hasMicros(m) ? "Kaum Mikros" : "Mikros fehlen"))),
    h("span", { class: "k" }, h("b", {}, `${L.fmt(m.kcal)} kcal`), m.amount ? h("span", {}, `${L.fmt(m.amount)} ${m.unit}`) : null),
    h("span", { class: "go", "aria-hidden": "true" }, "›"));
}

/* ---------- Eine Mahlzeit im Detail ---------- */
function showMeal(id) {
  const m = state.meals.find((x) => x.id === id);
  if (!m) return;
  const micros = L.mealMicros(m);
  const fact = (v, label) => h("div", {}, h("b", {}, v), h("span", { class: "sub" }, label));
  openSheet("Mahlzeit",
    h("section", { class: "card stack" },
      h("div", { class: "dtop" }, pic(mealIcon(m)), h("div", {}, h("h2", {}, m.name), h("p", { class: "sub" }, [m.info, m.amount ? `${L.fmt(m.amount)} ${m.unit}` : ""].filter(Boolean).join(" · ")))),
      h("div", { class: "facts" }, fact(L.fmt(m.kcal), "kcal"), ...L.MACROS.map(({ key }, i) => fact(m[key] === null ? "–" : `${L.fmt(m[key])} g`, ["Protein", "Carbs", "Fett"][i])))),
    h("section", { class: "card" }, h("h2", {}, "Mikronährstoffe"),
      micros.length
        ? [h("p", { class: "sub", style: { marginBottom: "10px" } }, "Grobe Schätzung von Gemini. Prozent vom EU-Tagesbedarf für Erwachsene."), micros.map((x) => h("div", { class: "mi" },
          h("div", { class: "row" }, h("b", {}, x.name), h("span", {}, `${microAmount(x)}${x.pct === null ? "" : ` · ${x.pct}%`}`)),
          x.pct === null ? null : bar("", x.val, x.ref),
          h("p", { class: "sub" }, x.info)))]
        : h("p", { class: "sub" }, L.hasMicros(m) ? "Gemini schätzt hier keine nennenswerten Mengen." : "Für diese Mahlzeit gibt es noch keine Schätzung."),
      L.hasMicros(m) ? null : h("div", { style: { marginTop: "12px" } }, btn("primary", "Mikros mit Gemini schätzen", () => askMicros(m)))),
    btn("second", "Bearbeiten", () => editMeal(m)),
    btn("danger", "Mahlzeit löschen", () => deleteMeal(m)));
}
function deleteMeal(m) {
  const at = state.meals.findIndex((x) => x.id === m.id);
  if (!save({ meals: state.meals.filter((x) => x.id !== m.id) })) return;
  closeSheet();
  toast("Mahlzeit gelöscht", { label: "Rückgängig", run: () => { if (!state.meals.some((x) => x.id === m.id)) { const a = [...state.meals]; a.splice(at, 0, m); save({ meals: a }); } } });
}

/* ---------- Ansicht: Woche ---------- */
function viewWeek() {
  const w = L.weekStats(state.meals, day);
  const metrics = [{ key: "kcal", name: "kcal", unit: "kcal" }, { key: "p", name: "Protein", unit: "g" }, { key: "c", name: "Carbs", unit: "g" }, { key: "f", name: "Fett", unit: "g" }];
  const cur = metrics.find((m) => m.key === metric);
  const goal = state.targets[metric];
  const max = Math.max(goal, ...w.days.map((d) => d[metric])) * 1.08;
  const seg = h("div", { class: "seg", role: "group", "aria-label": "Wert wählen" }, metrics.map((m) =>
    btn("", m.name, () => { metric = m.key; render(); $("main").querySelector(".seg [aria-pressed=true]").focus(); }, { "aria-pressed": String(m.key === metric) })));
  if (!w.filled) return [h("section", { class: "card stack" }, h("h2", {}, "Noch keine Einträge in diesen 7 Tagen"), h("p", { class: "sub" }, "Sobald du Mahlzeiten einträgst, siehst du hier deinen Schnitt."))];
  const avg = w.avg[metric], diff = avg === null ? null : L.round1(avg - goal), n = w.n[metric];
  const partial = (d, k) => k !== "kcal" && d.missing[k] > 0;
  const vs = diff === null ? "Zu diesem Wert fehlen Angaben." : diff === 0 ? "genau im Ziel" : `${L.fmt(Math.abs(diff))} ${cur.unit} ${diff > 0 ? "über" : "unter"} dem Ziel`;
  const show = (d) => { const v = d.count ? (metric === "kcal" ? d.kcal : L.known(d, metric)) : null; return v === null ? (d.count ? "ohne Angabe" : "kein Eintrag") : `${L.fmt(v)} ${cur.unit}${partial(d, metric) ? ", unvollständig" : ""}`; };
  const chart = h("div", { class: "chart" },
    w.days.map((d) => btn(`col${d.key === day ? " sel" : ""}`, [
      h("span", { class: "plot" }, h("i", { style: { height: `${(d[metric] / max) * 100}%`, background: metric === "kcal" ? "var(--green)" : `var(--${metric})`, opacity: partial(d, metric) ? ".4" : "1" } })),
      h("span", { class: "day" }, L.weekday(d.key), h("br"), String(Number(d.key.slice(8)))),
    ], () => openDay(d.key), {
      "aria-label": `${L.weekday(d.key)}, ${L.shortDate(d.key)}: ${show(d)}. Tag öffnen`,
      title: show(d),
    })),
    h("div", { class: "goal", style: { bottom: `${40 + (goal / max) * 170}px` } }));
  const cells = (o) => ["kcal", "p", "c", "f"].map((k) => {
    const v = !o ? null : o.missing && k !== "kcal" ? L.known(o, k) : o[k];
    return h("td", {}, v === null ? "–" : L.fmt(Math.round(v)) + (o.missing && partial(o, k) ? "*" : ""));
  });
  const anyPartial = w.days.some((d) => ["p", "c", "f"].some((k) => partial(d, k)));
  return [
    seg,
    h("section", { class: "card" },
      h("p", { class: "sub" }, `Schnitt aus ${n} ${n === 1 ? "Tag" : "Tagen"} mit ${metric === "kcal" ? "Einträgen" : "vollständigen Angaben"}`),
      h("div", { class: "big" }, avg === null ? "–" : L.fmt(Math.round(avg)), " ", h("small", {}, cur.unit)),
      h("p", {}, vs), h("p", { class: "sub key" }, `Ziel ${L.fmt(goal)} ${cur.unit}`), chart),
    h("section", { class: "card" }, h("table", {},
      h("thead", {}, h("tr", {}, ["Tag", "kcal", "Protein", "Carbs", "Fett"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, w.days.map((d) => h("tr", {}, h("th", { scope: "row" }, `${L.weekday(d.key)} ${L.shortDate(d.key)}`), cells(d.count ? d : null)))),
      h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Schnitt"), cells(w.avg)), h("tr", {}, h("th", { scope: "row" }, "Ziel"), cells(state.targets)))),
      anyPartial ? h("p", { class: "sub", style: { marginTop: "10px" } }, "* Bei mindestens einer Mahlzeit fehlt der Wert. Der Tag zählt dafür nicht im Schnitt.") : null),
  ];
}
function openDay(key) { day = key; location.hash = "tag"; render(); }

/* ---------- Ansicht: Mikros ---------- */
function viewMicros() {
  const list = L.sumMicros(state.meals, day);
  const have = list.filter((m) => m.sum !== null);
  if (!have.length) return [h("section", { class: "card stack" }, h("h2", {}, "Keine Mikro-Schätzung für diesen Tag"), h("p", { class: "sub" }, "Mikros kommen nur aus Gemini-Antworten. Von Hand eingetragene Mahlzeiten haben keine."))];
  return [
    h("p", { class: "warn" }, "Grobe Schätzung von Gemini. Auf Fotos sind Mikros noch unsicherer als Kalorien. Nicht für medizinische Entscheidungen."),
    h("section", { class: "card" }, list.map((m, i) => [
      h("div", { class: "row" }, h("b", {}, m.name), h("span", {}, m.sum === null ? "keine Angabe" : `ca. ${L.fmtMicro(m.sum)}${m.ref ? ` / ${L.fmt(m.ref)}` : ""} ${m.unit}`)),
      m.sum !== null && m.ref ? bar("", m.sum, m.ref) : null,
      h("p", { class: "sub", style: { marginBottom: i < list.length - 1 ? "16px" : "0" } }, m.sum === null ? "" : `aus ${m.from} von ${m.total} ${m.total === 1 ? "Mahlzeit" : "Mahlzeiten"}`),
    ])),
    h("p", { class: "sub" }, "Vergleichswerte: EU-Referenzmengen für Erwachsene. Für Omega-3 und Kreatin gibt es keine."),
  ];
}

/* ---------- Ansicht: Ziele ---------- */
function viewGoals() {
  const fields = {};
  const info = h("p", { class: "sub" });
  const err = h("p", { class: "err", role: "alert" });
  const read = () => L.cleanTargets(Object.fromEntries(Object.entries(fields).map(([k, i]) => [k, i.value])));
  const update = () => {
    const t = read();
    info.textContent = t ? `Deine Makros ergeben zusammen ${L.fmt(L.macroKcal(t))} kcal.` : "";
  };
  const field = (k, label) => h("label", { class: "fld" }, label, (fields[k] = h("input", { inputMode: "decimal", value: goalDraft?.[k] ?? inputNum(state.targets[k]), oninput: () => { goalDraft = Object.fromEntries(Object.entries(fields).map(([x, i]) => [x, i.value])); update(); } })));
  const card = h("section", { class: "card stack" }, h("h2", {}, "Tagesziele"),
    h("div", { class: "g2" }, field("kcal", "Kalorien (kcal)"), field("p", "Protein (g)"), field("c", "Kohlenhydrate (g)"), field("f", "Fett (g)")),
    info, err,
    btn("primary", "Ziele speichern", () => {
      const t = read();
      err.textContent = t ? "" : "Bitte überall eine Zahl über 0 eintragen.";
      if (!t) return;
      const old = goalDraft;
      goalDraft = null;
      if (save({ targets: t })) toast("Ziele gespeichert"); else goalDraft = old;
    }));
  update();
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: importFile });
  return [
    card,
    h("section", { class: "card stack" }, h("h2", {}, "Darstellung"), h("div", { class: "seg", role: "group", "aria-label": "Darstellung" },
      [["auto", "Automatisch"], ["hell", "Hell"], ["dunkel", "Dunkel"]].map(([k, n]) => btn("", n, () => save({ theme: k }), { "aria-pressed": String(state.theme === k) })))),
    h("section", { class: "card stack" }, h("h2", {}, "Daten"),
      h("p", { class: "sub" }, `${plural(state.meals.length)}, nur auf diesem Gerät gespeichert. Sichere sie ab und zu als Datei.`),
      btn("second", "Backup exportieren", exportFile),
      btn("second", "Backup importieren", () => file.click()), file,
      btn("danger", "Alle Daten löschen", askWipe)),
  ];
}
function exportFile() {
  const url = URL.createObjectURL(new Blob([L.exportData(state)], { type: "application/json" }));
  const a = h("a", { href: url, download: `ernaehrung-${L.dateKey()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast("Backup erstellt. Du findest es bei den Downloads.");
}
async function importFile(e) {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let r;
  try { r = L.parseImport(await f.text()); } catch (x) { toast(x.message); return; }
  const merged = L.mergeMeals(state.meals, r.meals);
  const added = merged.length - state.meals.length;
  const done = (patch, msg) => { if (save(patch)) { closeSheet(); toast(msg); } };
  openSheet("Backup importieren",
    h("p", {}, `Die Datei enthält ${plural(r.meals.length)}, davon ${added} neue.`),
    r.skipped ? h("p", { class: "warn" }, `${r.skipped} Einträge sind beschädigt oder doppelt und werden übersprungen.`) : null,
    added > 0 && btn("primary", "Neue Mahlzeiten hinzufügen", () => done({ meals: merged }, `${plural(added)} hinzugefügt`)),
    r.meals.length > 0 && h("p", { class: "sub" }, `Ersetzen löscht alles, was jetzt eingetragen ist (${plural(state.meals.length)})${r.targets ? " und übernimmt die Ziele aus der Datei" : ""}.`),
    r.meals.length > 0 && btn("danger", "Alles durch Backup ersetzen", () => { goalDraft = null; done({ meals: r.meals, targets: r.targets || state.targets }, "Backup geladen"); }));
}
function askWipe() {
  openSheet("Alle Daten löschen?",
    h("p", {}, `Das löscht ${plural(state.meals.length)} und setzt deine Ziele zurück. Das lässt sich nicht rückgängig machen.`),
    btn("second", "Vorher Backup exportieren", exportFile),
    btn("danger", "Endgültig löschen", () => { goalDraft = null; if (save({ meals: [], targets: { ...L.DEFAULT_TARGETS } })) { closeSheet(); toast("Alle Daten gelöscht"); } }),
    btn("primary", "Abbrechen", closeSheet));
}

/* ---------- Formular für eine Mahlzeit ---------- */
const inputNum = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
function mealForm(m) {
  const f = {};
  const num = (k, label, v) => h("label", { class: "fld" }, label, (f[k] = h("input", { inputMode: "decimal", autocomplete: "off", value: inputNum(v) })));
  const warn = h("p", { class: "warn", role: "status", hidden: true });
  const err = h("p", { class: "err", role: "alert" });
  const micro = {};
  const isGemini = m.source === "gemini", withMicros = isGemini || L.hasMicros(m);
  const el = h("div", { class: "stack", oninput: check },
    h("label", { class: "fld" }, "Name", (f.name = h("input", { value: m.name || "", maxLength: 120, autocomplete: "off" }))),
    h("div", { class: "g2" },
      num("kcal", "Kalorien (kcal)", m.kcal), num("p", "Protein (g)", m.p),
      num("c", "Kohlenhydrate (g)", m.c), num("f", "Fett (g)", m.f),
      num("amount", "Menge", m.amount),
      h("label", { class: "fld" }, "Einheit", (f.unit = h("select", {}, L.UNITS.map((u) => h("option", { value: u, selected: u === m.unit }, u)))))),
    h("label", { class: "fld" }, "Marke oder Info (optional)", (f.info = h("input", { value: m.info || "", maxLength: 120, autocomplete: "off" }))),
    withMicros ? h("details", { open: !!m.checkMicros }, h("summary", {}, "Mikros (Schätzung) prüfen"), h("div", { class: "g2" }, L.MICROS.map((mi) =>
      h("label", { class: "fld" }, `${mi.name} (${mi.unit})`, (micro[mi.key] = h("input", { inputMode: "decimal", autocomplete: "off", value: inputNum(m.micros?.[mi.key]) })))))) : null,
    warn, err);
  function check(e) {
    if (e?.target.parentElement.classList.contains("bad")) { e.target.parentElement.classList.remove("bad"); e.target.removeAttribute("aria-invalid"); err.textContent = ""; }
    const v = Object.fromEntries(["kcal", "p", "c", "f"].map((k) => [k, L.parseNumber(f[k].value)]));
    const calc = L.kcalMismatch(v);
    const empty = ["p", "c", "f"].filter((k) => !f[k].value.trim()).length;
    warn.hidden = calc === null && !(isGemini && empty);
    warn.textContent = calc !== null
      ? `Passt nicht zusammen: Die Makros ergeben ${L.fmt(calc)} kcal, eingetragen sind ${L.fmt(v.kcal)}. Bei Alkohol, Ballaststoffen oder Süßungsmitteln kann das stimmen.`
      : "Gemini hat nicht alle Makros geliefert. Leere Felder zählen als unbekannt.";
  }
  check();
  // Liefert eine geprüfte Mahlzeit oder null und zeigt dann den Fehler an.
  function read(date) {
    const nums = { ...Object.fromEntries(["kcal", "p", "c", "f", "amount"].map((k) => [k, f[k]])), ...micro };
    let first = null;
    const mark = (input, bad) => { input.parentElement.classList.toggle("bad", bad); input.setAttribute("aria-invalid", String(bad)); if (bad) first ||= input; };
    mark(f.name, !f.name.value.trim());
    for (const [k, i] of Object.entries(nums)) {
      const s = i.value.trim();
      mark(i, s ? L.parseNumber(s) === null || /[^\d.,]/.test(s) : k === "kcal");
    }
    if (first) { err.textContent = "Bitte die markierten Felder prüfen. Name und Kalorien müssen ausgefüllt sein, Zahlen ab 0."; first.closest("details")?.setAttribute("open", ""); first.focus(); return null; }
    err.textContent = "";
    return L.cleanMeal({
      id: m.id, date, name: f.name.value, info: f.info.value, amount: f.amount.value, unit: f.unit.value,
      kcal: f.kcal.value, p: f.p.value, c: f.c.value, f: f.f.value, source: m.source,
      micros: Object.fromEntries(Object.entries(micro).map(([k, i]) => [k, i.value])),
    });
  }
  return { el, read };
}
function editMeal(m) {
  const form = mealForm(m || { unit: "g", source: "hand" });
  const date = h("input", { type: "date", value: m?.date || day, required: true });
  openSheet(m ? "Mahlzeit bearbeiten" : "Mahlzeit eintragen",
    h("div", { class: "card" }, form.el),
    h("label", { class: "fld" }, "Tag", date),
    btn("primary", "Speichern", () => {
      if (!L.isDateKey(date.value)) { date.focus(); toast("Bitte einen Tag wählen."); return; }
      const next = form.read(date.value);
      if (!next) return;
      if (save({ meals: m ? state.meals.map((x) => (x.id === m.id ? next : x)) : [...state.meals, next] })) { closeSheet(); toast("Gespeichert"); }
    }));
}

/* ---------- Gemini ---------- */
function geminiSheet(title, template, hint, onResult) {
  const box = h("textarea", { id: "gBox", spellcheck: false, placeholder: "Antwort von Gemini hier einfügen" });
  const err = h("p", { class: "err", role: "alert" });
  const readBox = () => {
    if (!box.value.trim()) { err.textContent = "Das Feld ist noch leer."; return; }
    const r = parseGemini(box.value);
    if (!r.meals.length) { err.textContent = r.notes[0] || "Darin habe ich keine Nährwerte gefunden. Kopiere die ganze Antwort oder schick Gemini zuerst die Vorlage."; return; }
    onResult(r, (msg) => { err.textContent = msg; });
  };
  const tpl = h("textarea", { readOnly: true, value: template, "aria-label": "Vorlage für Gemini" });
  openSheet(title,
    h("section", { class: "card stack" }, h("b", {}, "1. Vorlage an Gemini schicken"),
      h("p", { class: "sub" }, hint),
      btn("second", "Vorlage kopieren", async () => {
        try { await navigator.clipboard.writeText(template); toast("Vorlage kopiert"); }
        catch { tpl.closest("details").open = true; tpl.focus(); tpl.select(); toast("Bitte den markierten Text von Hand kopieren."); }
      }),
      h("details", {}, h("summary", {}, "Vorlage ansehen"), tpl)),
    h("section", { class: "card stack" }, h("b", {}, "2. Antwort einfügen"),
      btn("primary", "Antwort einfügen", async () => {
        try { box.value = await navigator.clipboard.readText(); }
        catch { box.focus(); err.textContent = "Kein Zugriff auf die Zwischenablage. Halte das Feld gedrückt und tippe auf Einfügen."; return; }
        readBox();
      }),
      box, err, btn("second", "Text auslesen", readBox)));
}
const openGemini = () => geminiSheet("Aus Gemini einfügen", L.GEMINI_TEMPLATE, "Kopieren, in Gemini einfügen und dein Foto oder Video anhängen.", review);
// Holt nur die Mikros nach. kcal und Makros der Mahlzeit bleiben unverändert.
function askMicros(m) {
  geminiSheet("Mikros schätzen", L.microTemplate(m), `Kopieren und in Gemini einfügen. Ein Foto von „${m.name}“ hilft, ist aber nicht nötig.`, (r, fail) => {
    const norm = (x) => x.toLowerCase().trim();
    const hit = r.meals.find((x) => norm(x.name) === norm(m.name)) || (r.meals.length === 1 ? r.meals[0] : null);
    if (!hit || !L.hasMicros(hit)) {
      fail(!hit && r.meals.length ? `Die Antwort enthält mehrere Gerichte, aber keins heißt „${m.name}“.`
        : "In dem Text stehen keine Mikro-Werte. Entweder ist das noch die Vorlage selbst oder Gemini konnte nichts schätzen.");
      return;
    }
    editMeal({ ...m, micros: hit.micros, checkMicros: true });
  });
}
function review(r) {
  const target = day;
  let forms = r.meals.map((m) => ({ ...mealForm(m) }));
  const submit = btn("primary", "", () => {
    const list = [];
    for (const f of forms) { const m = f.read(target); if (!m) return; list.push(m); }
    if (save({ meals: [...state.meals, ...list] })) { closeSheet(); location.hash = "tag"; toast(list.length === 1 ? "Mahlzeit gespeichert" : `${list.length} Mahlzeiten gespeichert`); }
  });
  const label = () => { submit.textContent = forms.length === 1 ? "Mahlzeit speichern" : `${forms.length} Mahlzeiten speichern`; };
  label();
  openSheet("Werte prüfen",
    h("p", { class: "sub" }, `Für ${L.dayLabel(target, today)}. Gemini schätzt nur. Öl, Soßen und Mengen sind auf Bildern schwer zu erkennen.`),
    r.notes.map((n) => h("p", { class: "warn" }, n)),
    forms.map((f, i) => {
      const card = h("section", { class: "card stack" }, f.el, forms.length > 1 ? btn("link", "Nicht übernehmen", () => {
        if (forms.length === 1) { closeSheet(); return; }
        forms = forms.filter((x) => x !== f); card.remove(); label();
      }) : null);
      return card;
    }),
    submit);
}

/* ---------- Rahmen ---------- */
const VIEWS = { tag: viewDay, woche: viewWeek, mikros: viewMicros, ziele: viewGoals };
const view = () => (location.hash.slice(1) in VIEWS ? location.hash.slice(1) : "tag");
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
function render() {
  const v = view(), dark = state.theme === "dunkel" || (state.theme === "auto" && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0e1012" : "#eff0f2";
  $("top").hidden = v === "ziele";
  document.body.classList.toggle("notop", v === "ziele");
  $("cta").hidden = v !== "tag";
  $("dateLabel").textContent = v === "woche" ? `${L.shortDate(L.addDays(day, -6))} – ${L.shortDate(day)}` : L.dayLabel(day, today);
  $("datePick").value = day;
  $("prev").setAttribute("aria-label", v === "woche" ? "7 Tage zurück" : "Vorheriger Tag");
  $("next").setAttribute("aria-label", v === "woche" ? "7 Tage vor" : "Nächster Tag");
  for (const a of document.querySelectorAll("nav a")) a.hash === `#${v}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  $("main").replaceChildren(...VIEWS[v]().flat(Infinity).filter(Boolean));
}
const step = (dir) => { day = L.addDays(day, dir * (view() === "woche" ? 7 : 1)); render(); };
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("datePick").addEventListener("change", (e) => { day = L.isDateKey(e.target.value) ? e.target.value : today; e.target.blur(); render(); });
$("openGemini").addEventListener("click", openGemini);
addEventListener("hashchange", () => { if ($("sheet").open) closeSheet(); goalDraft = null; render(); scrollTo(0, 0); });
addEventListener("storage", (e) => { if (e.key === KEY || e.key === null) { state = load(); render(); } });
darkQuery.addEventListener("change", render);
// Nach Mitternacht auf den neuen Tag springen, wenn "Heute" offen war.
function checkDate() {
  const now = L.dateKey();
  if (now === today) return;
  if (day === today) day = now;
  today = now;
  render();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDate(); });
setInterval(checkDate, 30000);

render();
if (damaged) toast("Deine gespeicherten Daten sind beschädigt. Lade unter Ziele dein letztes Backup.");
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadWorker) toast("Neue Version ist da.", { label: "Neu laden", run: () => location.reload() });
  });
}
