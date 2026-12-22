import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../logic.js";
import { mealIcon } from "../icons.js";
const eq = assert.deepEqual;
const meal = (o) => L.cleanMeal({ name: "X", date: "2026-03-10", kcal: 100, p: 10, c: 10, f: 2, ...o });

test("Zahlen in deutscher Schreibweise", () => {
  for (const [i, o] of [["1.080", 1080], ["12,5", 12.5], ["0.125", 0.125], ["~30 g", 30], ["1.080,5", 1080.5], ["1,080.5", 1080.5], ["", null], ["-5", null], ["abc", null], [NaN, null], [-1, null], [0, 0], ["1e99", 1], [1e9, null]]) eq(L.parseNumber(i), o, String(i));
  eq(L.fmt(1080), "1.080"); eq(L.fmt(12.25), "12,3"); eq(L.fmt(null), "–");
});
test("Datum über Monats-, Jahres- und Zeitumstellungsgrenzen", () => {
  eq(L.addDays("2026-12-31", 1), "2027-01-01"); eq(L.addDays("2028-02-28", 1), "2028-02-29");
  eq(L.addDays("2026-03-28", 1), "2026-03-29"); eq(L.addDays("2026-03-29", 1), "2026-03-30");
  eq(L.dateKey(new Date(2026, 0, 5, 0, 1)), "2026-01-05");
  eq(L.isDateKey("2026-02-30"), false);
  eq(L.dayLabel("2026-03-10", "2026-03-10"), "Heute, 10. Mär"); eq(L.dayLabel("2026-03-09", "2026-03-10"), "Gestern, 9. Mär");
  eq(L.dayLabel("2025-12-31", "2026-03-10"), "Mi, 31. Dez 2025");
});
test("Tage sind getrennt, fehlende Werte werden gezählt statt erfunden", () => {
  const s = L.sumDay([meal(), meal({ p: null }), meal({ date: "2026-03-11", kcal: 999 })], "2026-03-10");
  eq([s.count, s.kcal, s.p, s.missing.p], [2, 200, 10, 1]);
  eq(L.sumDay([meal({ p: 0.1 }), meal({ p: 0.2 })], "2026-03-10").p, 0.3);
});
test("kcal-Warnung", () => {
  eq(L.kcalMismatch({ kcal: 800, p: 50, c: 100, f: 50 }), 1050);
  eq(L.kcalMismatch({ kcal: 410, p: 30, c: 40, f: 15 }), null);
  eq(L.kcalMismatch({ kcal: 500, p: null, c: 1, f: 1 }), null);
  eq(L.macroKcal(L.DEFAULT_TARGETS), 2517);
});
test("Wochenschnitt ohne leere Tage", () => {
  const w = L.weekStats([meal(), meal({ date: "2026-03-08", kcal: 300 }), meal({ date: "2026-03-03", kcal: 9000 })], "2026-03-10");
  eq([w.days.length, w.days[0].key, w.filled, w.avg.kcal], [7, "2026-03-04", 2, 200]);
  eq(L.weekStats([], "2026-03-10").avg.kcal, null);
  const g = L.weekStats([meal({ p: 180 }), meal({ date: "2026-03-09", p: null })], "2026-03-10");
  eq([g.avg.p, g.n.p, g.n.kcal, L.known(g.days[5], "p")], [180, 1, 2, null]);
});
test("Mikros nur aus vorhandenen Werten", () => {
  const r = L.sumMicros([meal({ micros: { eisen_mg: 2 } }), meal()], "2026-03-10");
  const e = r.find((x) => x.key === "eisen_mg"), z = r.find((x) => x.key === "zink_mg");
  eq([e.sum, e.from, e.total, z.sum], [2, 1, 2, null]);
});
test("Export und Import", () => {
  const state = { targets: L.DEFAULT_TARGETS, meals: [meal({ id: "a" }), meal({ id: "b", p: null })] };
  const r = L.parseImport(L.exportData(state));
  eq(r.meals, state.meals); eq(r.targets, state.targets); eq(r.skipped, 0);
  eq(L.mergeMeals(state.meals, r.meals).length, 2);
  assert.throws(() => L.parseImport("nix")); assert.throws(() => L.parseImport('{"meals":[]}')); assert.throws(() => L.parseImport("null"));
  const bad = JSON.parse(L.exportData(state)); bad.meals.push({ name: "kaputt" }, null, bad.meals[0]);
  eq(L.parseImport(JSON.stringify(bad)).skipped, 3);
});
test("Mikros je Mahlzeit nach Anteil sortiert, mit Vorlage zum Nachholen", () => {
  const m = meal({ name: "Test", micros: { eisen_mg: 7, zink_mg: 9, omega3_mg: 50, calcium_mg: 0 } });
  eq(L.mealMicros(m).map((x) => [x.key, x.pct]), [["zink_mg", 90], ["eisen_mg", 50], ["omega3_mg", null]]);
  eq([L.hasMicros(m), L.hasMicros(meal())], [true, false]);
  assert.match(L.microTemplate(m), /Test \(100 kcal, 10 g Protein/);
});
test("Bilder passen zum Namen", () => {
  const e = (name, info) => mealIcon({ name, info }).emoji || "svg";
  eq([e("Reis, gekocht"), e("Hähnchenbrust"), e("Eiskaffee"), e("Rührei"), e("Eisen-Tablette"), e("Etwas", "Brot"), e("Reisebrei"), e("Vanilleeis"), e("<b>")], ["🍚", "🍗", "svg", "🥚", "svg", "🍞", "🍽️", "🍨", "🍽️"]);
});
test("kleine Mikro-Mengen werden nicht zu 0", () => {
  eq([0.04, 0.004, 2.14, 1080].map(L.fmtMicro), ["0,04", "<0,01", "2,1", "1.080"]);
});
