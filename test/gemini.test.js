import test from "node:test";
import assert from "node:assert/strict";
import { GEMINI_TEMPLATE, microTemplate } from "../logic.js";
import { parseGemini } from "../gemini.js";
const v = (s) => parseGemini(s).meals.map((m) => [m.name, m.kcal, m.p, m.c, m.f]);
const is = (s, want) => assert.deepEqual(v(s), want, s);
const A = '{"name":"Huhn","menge":200,"einheit":"g","kcal":250,"protein":45,"kohlenhydrate":0,"fett":6,"mikros":{"eisen_mg":1.25,"zink_mg":null}}';
const H = ["Huhn", 250, 45, 0, 6], R = ["Reis", 260, 5, 56, 1];

test("sauberes JSON", () => {
  for (const s of [`{"mahlzeiten":[${A}]}`, `Klar!\n\`\`\`json\n{"mahlzeiten":[${A}]}\n\`\`\`\nGuten Appetit {lecker}`]) {
    const r = parseGemini(s);
    assert.equal(r.clean, true); assert.deepEqual(r.notes, []); is(s, [H]);
    assert.deepEqual([r.meals[0].amount, r.meals[0].unit, r.meals[0].micros], [200, "g", { eisen_mg: 1.25 }]);
  }
  is('{"mahlzeiten":[{"name":"Brot „Eiweiß“ hell","kcal":200,"protein":null,"kohlenhydrate":0,"fett":2}]}', [["Brot „Eiweiß“ hell", 200, null, 0, 2]]);
});
test("abgeschnittenes JSON warnt", () => {
  const r = parseGemini(`{"mahlzeiten":[${A},{"name":"Reis","kcal":260,"prot`);
  assert.equal(r.clean, false); assert.match(r.notes.join(), /bricht mittendrin ab/); assert.equal(r.meals.length, 1);
});
test("abweichende Schlüssel und Hüllen", () => {
  is(`{"mahlzeiten":[${A},{"name":"Reis","kalorien_kcal":260,"eiweiss_g":5,"kohlenhydrate_g":56,"fett_g":1}]}`, [H, R]);
  is(`{"antwort":{"mahlzeiten":[${A}]}}`, [H]);
  is('{"mahlzeiten":[{"name":"X","naehrwerte":{"kcal":100,"protein":1}},{"name":"Unklar"}]}', [["X", 100, 1, null, null], ["Unklar", null, null, null, null]]);
  is('{"name":"X","energie":"1500 kJ","protein":1}', [["X", 359, 1, null, null]]);
});
test("kaputtes JSON wird repariert", () => {
  const X = [["X", 200, 7.5, 38, 2]];
  is('{„name“:"X","kcal":~200 kcal,"protein":7,5,"kohlenhydrate":"38 g","fett":2 g,}', X);
  is('{\n"name":"X"\n"kcal":200,\n"protein":7.5\n"kohlenhydrate":38,\n"fett":2\n}', X);
  is('{"name":"X", // geschätzt\n"kcal":200,"protein":7.5,"kohlenhydrate":38,"fett":2}', X);
  is("{'name':'X','kcal':200,'protein':7.5,'kohlenhydrate':38,'fett':2}", X);
  is('{"name":"X","kcal":150-250,"protein":"7-8","kohlenhydrate":38,"fett":2}', X);
  is('{"name":"X","kcal":1.080}', [["X", 1080, null, null, null]]);
  is('{"name":"X","kcal":"1,080"}', [["X", 1080, null, null, null]]);
});
test("Listen mit mehreren Gerichten", () => {
  is("**Huhn (200 g):** 250 kcal, 45 g Protein, 0 g Kohlenhydrate, 6 g Fett\n**Reis:** 260 kcal, 5 g Protein, 56 g Kohlenhydrate, 1 g Fett", [H, R]);
  is("1. Huhn\n- Kalorien: 250 kcal\n- Protein: 45 g\n- Kohlenhydrate: 0 g\n- Fett: 6 g\n\n2. Reis\n- Kalorien: 260 kcal\n- Protein: 5 g\n- Kohlenhydrate: 56 g\n- Fett: 1 g\n\nGesamt: 510 kcal, 50 g Protein", [H, R]);
  is("Huhn: 250 kcal, Reis: 260 kcal", [["Huhn", 250, null, null, null], ["Reis", 260, null, null, null]]);
});
test("Tabellen", () => {
  const rows = "\n|---|---|---|---|---|---|\n| Huhn | 200 g | 250 kcal | 45 g | 0 g | 6 g |\n| Reis | 200 g | 260 | 5 | 56 | 1 |\n| **Gesamt** | | 510 kcal | 50 g | 56 g | 7 g |";
  const t = "| Gericht | Menge | Kalorien | Protein | Kohlenhydrate | Fett |" + rows;
  is(t, [H, R]);
  is(t.replace(/\n\|---.*/, "").replace(/^\| | \|$/gm, "").replace(/ \| /g, "\t").replace("**Gesamt**\t|", "Gesamt\t"), [H, R]);
  is("| Nährwert | Menge |\n|---|---|\n| Kalorien | 1.080 kcal |\n| Eiweiß | 51 g |\n| Fett | 62 g |", [["", 1080, 51, null, 62]]);
  is("| Nährwert | pro 100 g | pro Portion |\n|---|---|---|\n| Kalorien | 150 | 525 |\n| Protein | 10 | 35 |", [["", 525, 35, null, null]]);
  is("| | Huhn | Reis | Gesamt |\n|---|---|---|---|\n| Kalorien | 250 | 260 | 510 |\n| Protein | 45 | 5 | 50 |\n| Kohlenhydrate | 0 | 56 | 56 |\n| Fett | 6 | 1 | 7 |", [H, R]);
});
test("Fließtext", () => {
  const one = (s, w) => assert.deepEqual(v(s).map((x) => x.slice(1)), [w], s);
  one("**Kalorien:** ca. 450 kcal\n* **Protein:** 30 g\n* **Kohlenhydrate:** 40–50 g\n* **Fett:** 12,5 g", [450, 30, 45, 12.5]);
  one("Das sind etwa 600 kcal mit 40 g Protein, 55 g Kohlenhydrate und 20 g Fett.", [600, 40, 55, 20]);
  one("Protein: 30 g (120 kcal)\nFett: 10 g (90 kcal)\nKalorien: ca. 460 kcal", [460, 30, null, 10]);
  one("Pro 100 g: 150 kcal, 10 g Protein\nFür deine Portion (350 g): 525 kcal, 35 g Protein", [525, 35, null, null]);
  one("Du hast heute noch 500 kcal übrig. Das Gericht hat 310 kcal und 24 g Protein.", [310, 24, null, null]);
  one("Kalorien: 1 080 kcal\nProtein: 51 g", [1080, 51, null, null]);
  one("Das sind 1,080 kcal.", [1080, null, null, null]);
  one("Etwa 650 Kalorien, davon 40 Gramm Protein. KH: circa 60 g, Fett ungefähr 38 g", [650, 40, 60, 38]);
  one("Brennwert: 1500 kJ\nKalorien: 358 kcal\nProtein: 10 g", [358, 10, null, null]);
  one("Protein 30 g Fett 12 g Kalorien 300", [300, 30, null, 12]);
  one("Kalorien: 450 kcal\nMakronährstoffe:\nProtein: 30 g\nFett: 12 g\n- davon gesättigtes Fett: 3 g", [450, 30, null, 12]);
  assert.match(parseGemini("Pro 100 g: 150 kcal, 10 g Protein").notes.join(), /pro 100 g/);
});
test("Unbrauchbares und leere Vorlage", () => {
  for (const s of ["", null, "Hallo", "{", "[1,2]", "{}", "Huhn ist lecker.", GEMINI_TEMPLATE]) is(s, []);
});
test("verschachtelte Listen verdrängen das Gericht nicht", () => {
  const B = [["Bowl", 600, 40, 60, 20]], o = '"name":"Bowl","kcal":600,"protein":40,"kohlenhydrate":60,"fett":20';
  is(`{"mahlzeiten":[{${o},"zutaten":[{"name":"Reis","kcal":260},{"name":"Huhn","kcal":250}]}]}`, B);
  is(`{"mahlzeiten":[{${o},"annahmen":[{"annahme":"1 EL Öl"}]}]}`, B);
  is(`{"kcal_gesamt":600,"mahlzeiten":[{${o}}]}`, B);
  is(`{"mahlzeiten":[{${o}},{"name":"Gesamt","kcal":600}]}`, B);
});
test("ähnliche Schlüssel werden nicht verwechselt", () => {
  is('{"name":"A","kcal_pro_100g":150,"kcal":525,"protein_pro_100g":10,"protein":35,"fett_gesaettigt":5,"fett":20}', [["A", 525, 35, null, 20]]);
  is('{"name":"A","pro_100g":{"kcal":150},"portion":{"kcal":525,"protein":35}}', [["A", 525, 35, null, null]]);
  is('{"name":"A","protein_prozent":40,"kcal":200 "protein":20}', [["A", 200, 20, null, null]]);
  assert.deepEqual(parseGemini('{"name":"A","kcal":1,"portion":"1 Teller","menge":350}').meals[0].amount, 350);
});
test("Textzeilen mit Strichen, Abkürzungen, Prozent, Reste", () => {
  is("Kalorien: 520 kcal | Protein: 38 g | Kohlenhydrate: 45 g | Fett: 20 g", [["", 520, 38, 45, 20]]);
  is("Huhn | 250 kcal | 45 g Protein | 0 g Kohlenhydrate | 6 g Fett\nReis | 260 kcal | 5 g Protein | 56 g Kohlenhydrate | 1 g Fett", [H, R]);
  is("520 kcal, P 38 g, K 45 g, F 20 g", [["", 520, 38, 45, 20]]);
  is("Kalorien: 520 kcal (22 % des Tagesziels)\nProtein: 38 g (21 % des Tagesziels)", [["", 520, 38, null, null]]);
  is("Das sind zwischen 500 und 600 kcal. Dir bleiben dann noch 1.200 kcal.", [["", 550, null, null, null]]);
  is("- Huhn: 250 kcal\n- Reis: 260 kcal\nGesamt: 510 kcal, 50 g Protein, 56 g Kohlenhydrate, 7 g Fett", [["", 510, 50, 56, 7]]);
  is("| Gericht | Kalorien |\n|---|---|\n| Gesamtes Menü | 700 |\n| Saft | 90 |\n| Gesamt | 790 |", [["Gesamtes Menü", 700, null, null, null], ["Saft", 90, null, null, null]]);
});
test("Hinweise und Laufzeit", () => {
  assert.match(parseGemini(`{"mahlzeiten":[${A}]}\nDazu noch ein Saft, ca. 90 kcal.`).notes.join(), /Neben den Daten/);
  assert.deepEqual(parseGemini(`{"mahlzeiten":[${A}]}\nInsgesamt ca. 250 kcal.`).notes, []);
  assert.match(parseGemini("a".repeat(60000)).notes.join(), /zu lang/);
  const t = Date.now();
  for (const x of ["1", "{", "{[", "1 ", "1.", "Huhn 250 kcal, ", "| a ", '{"a":']) parseGemini(x.repeat(Math.floor(49000 / x.length)));
  assert.ok(Date.now() - t < 8000, `${Date.now() - t} ms`);
});
test("Produktnamen mit Total oder Gesamt sind keine Summe", () => {
  is(`{"mahlzeiten":[{"name":"Total 0% Joghurt","kcal":90,"protein":16},{"name":"Total Fitness Müsli","kcal":60,"protein":1},{"name":"Gesamt (alle Gerichte)","kcal":150}]}`, [["Total 0% Joghurt", 90, 16, null, null], ["Total Fitness Müsli", 60, 1, null, null]]);
  is("| Gericht | Kalorien | Protein |\n|---|---|---|\n| Total 0% Joghurt | 90 | 16 |\n| Beeren | 60 | 1 |\n| Gesamt: | 150 | 17 |", [["Total 0% Joghurt", 90, 16, null, null], ["Beeren", 60, 1, null, null]]);
  is("Wrap (1 Portion, ca. 400 g): ca. 750 kcal", [["Wrap", 750, null, null, null]]);
});
test("nur Mikros, und die Mikro-Vorlage selbst ist keine Schätzung", () => {
  assert.deepEqual(parseGemini('{"mikros":{"eisen_mg":2}}').meals[0].micros, { eisen_mg: 2 });
  const m = { name: 'Brot "hell" <b>', info: "", amount: 80, unit: "g", kcal: 200, p: 7, c: null, f: 2 };
  assert.deepEqual(parseGemini(microTemplate(m)).meals.map((x) => x.micros), [{}]);
});
