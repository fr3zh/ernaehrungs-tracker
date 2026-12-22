// Oberflächentest auf Handygröße, unter einem Unterordner wie bei GitHub Pages.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert/strict");
const ROOT = path.join(__dirname, ".."), SHOTS = process.env.SHOTS;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (!p.startsWith("/tracker/")) return r.writeHead(404).end();
  p = path.join(ROOT, p.slice(9) || "index.html");
  fs.readFile(p, (e, d) => (e ? r.writeHead(404).end() : r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "text/plain" }).end(d)));
});
const steps = [];
const step = (n, f) => steps.push([n, f]);
(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/tracker/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, locale: "de-DE", permissions: ["clipboard-read", "clipboard-write"], acceptDownloads: true });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(2026, 2, 10, 12) });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const main = page.locator("#main"), sheet = page.locator("#sheet");
  const shot = async (n) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n}: seitliches Scrollen`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  };
  const add = async (name, v) => {
    await page.getByRole("button", { name: "+ Von Hand" }).click();
    await sheet.getByLabel("Name").fill(name);
    for (const [l, x] of Object.entries(v)) await sheet.getByLabel(l).fill(x);
    await sheet.getByRole("button", { name: "Speichern", exact: true }).click();
  };
  const has = async (loc, t) => { await loc.getByText(t).first().waitFor({ timeout: 3000 }); };

  step("startet leer mit heutigem Datum", async () => { await page.goto(url); await has(page.locator("#dateLabel"), "Heute, 10. Mär"); await has(main, "Noch nichts eingetragen."); await shot("1-leer"); });
  step("Eintrag von Hand, mit Prüfung", async () => {
    await page.getByRole("button", { name: "+ Von Hand" }).click();
    await sheet.getByRole("button", { name: "Speichern", exact: true }).click();
    await has(sheet, "Bitte die markierten Felder prüfen.");
    await sheet.getByLabel("Name").fill("Testbrot <img src=x onerror=alert(1)>");
    await sheet.getByLabel("Kalorien").fill("800"); await sheet.getByLabel("Protein").fill("50");
    await sheet.getByLabel("Kohlenhydrate").fill("100"); await sheet.getByLabel("Fett").fill("50");
    await has(sheet, "Die Makros ergeben 1.050 kcal"); await shot("2-warnung");
    await sheet.getByRole("button", { name: "Speichern", exact: true }).click();
    await has(main, "Testbrot <img"); assert.equal(await main.locator("img").count(), 0);
  });
  step("Bearbeiten", async () => { await main.getByRole("button", { name: /Testbrot/ }).click(); await has(sheet, "noch keine Schätzung"); await sheet.getByRole("button", { name: "Bearbeiten" }).click(); await sheet.getByLabel("Name").fill("Testbrot"); await sheet.getByLabel("Kalorien").fill("500"); await sheet.getByRole("button", { name: "Speichern", exact: true }).click(); await has(main, "500 kcal"); await has(main, "500 kcal verbraucht / 2.400 kcal Ziel"); await has(main, "Mikros fehlen"); });
  step("Löschen und Rückgängig", async () => {
    await main.getByRole("button", { name: /Testbrot/ }).click(); await sheet.getByRole("button", { name: "Mahlzeit löschen" }).click(); await has(main, "Noch nichts eingetragen.");
    await page.getByRole("button", { name: "Rückgängig" }).click(); await has(main, "Testbrot");
  });
  step("Vorlage kopieren und Gemini-Antwort einfügen", async () => {
    await page.getByRole("button", { name: "Aus Gemini einfügen" }).click();
    await sheet.getByRole("button", { name: "Vorlage kopieren" }).click(); await has(sheet, "Vorlage kopiert"); await shot("3-gemini");
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /mahlzeiten/);
    await sheet.getByRole("button", { name: "Antwort einfügen" }).click(); await has(sheet, "keine Nährwerte gefunden");
    await page.evaluate(() => navigator.clipboard.writeText('```json\n{"mahlzeiten":[{"name":"Testpfanne","menge":350,"einheit":"g","kcal":520,"protein":38,"kohlenhydrate":45,"fett":20.5,"mikros":{"eisen_mg":3,"zink_mg":null,"omega3_mg":120}},{"name":"Testsaft","menge":200,"einheit":"ml","kcal":90,"protein":null,"kohlenhydrate":20,"fett":0}]}\n```'));
    await sheet.getByRole("button", { name: "Antwort einfügen" }).click(); await has(sheet, "Werte prüfen"); await shot("4-pruefen");
    assert.equal(await main.getByText("Testpfanne").count(), 0);
    await sheet.getByLabel("Kalorien").first().fill("540");
    await sheet.getByRole("button", { name: "2 Mahlzeiten speichern" }).click();
    await has(main, "540 kcal"); await has(main, "1 Eintrag ohne Wert"); await shot("5-tag");
  });
  step("Mikros je Mahlzeit, auch nachträglich", async () => {
    await has(main, "Eisen ~3 mg"); await main.getByRole("button", { name: /Testpfanne/ }).click(); await has(sheet, "ca. 3 mg · 21%"); await has(sheet, "Sauerstofftransport"); await shot("5b-detail"); await page.keyboard.press("Escape");
    await main.getByRole("button", { name: /Testbrot/ }).click(); await sheet.getByRole("button", { name: "Mikros mit Gemini schätzen" }).click(); await sheet.getByRole("button", { name: "Vorlage kopieren" }).click();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Testbrot \(500 kcal, 50 g Protein/);
    await sheet.getByRole("button", { name: "Antwort einfügen" }).click(); await has(sheet, "keine Mikro-Werte");
    await sheet.locator("#gBox").fill('{"mahlzeiten":[{"name":"A","kcal":1,"mikros":{"zink_mg":9}},{"name":"B","kcal":1,"mikros":{"zink_mg":8}}]}'); await sheet.getByRole("button", { name: "Text auslesen" }).click(); await has(sheet, "mehrere Gerichte");
    await sheet.locator("#gBox").fill('{"mahlzeiten":[{"name":"A","kcal":1,"mikros":{"zink_mg":9}},{"name":"Testbrot","kcal":1,"mikros":{"zink_mg":null}}]}'); await sheet.getByRole("button", { name: "Text auslesen" }).click(); await has(sheet, "keine Mikro-Werte");
    await sheet.locator("#gBox").fill('{"mahlzeiten":[{"name":"Beilage","kcal":1,"mikros":{"magnesium_mg":5}},{"name":"Testbrot","kcal":999,"mikros":{"magnesium_mg":75,"zink_mg":null}}]}'); await sheet.getByRole("button", { name: "Text auslesen" }).click();
    assert.equal(await sheet.getByLabel("Magnesium").inputValue(), "75"); assert.equal(await sheet.getByLabel("Kalorien").inputValue(), "500");
    await sheet.getByRole("button", { name: "Speichern", exact: true }).click(); await has(main, "Magnesium ~75 mg");
  });
  step("Tage getrennt", async () => { await page.locator("#prev").click(); await has(page.locator("#dateLabel"), "Gestern"); await has(main, "Noch nichts eingetragen."); await add("Testsuppe", { Kalorien: "2700", Protein: "190" }); await has(main, "300 kcal über dem Ziel"); await page.locator("#next").click(); assert.equal(await main.getByText("Testsuppe").count(), 0); });
  step("Woche", async () => { await page.getByRole("link", { name: "Woche" }).click(); await has(main, "Schnitt aus 2 Tagen"); await has(main, "1.915"); await shot("6-woche"); await page.getByRole("button", { name: "Protein" }).click(); await has(main, "Ziel 180"); await has(main, "Schnitt aus 1 Tag mit vollständigen Angaben"); await has(main, "10 g über dem Ziel"); await page.getByRole("button", { name: /9\. Mär/ }).click(); await has(main, "Testsuppe"); await page.locator("#next").click(); });
  step("Mikros", async () => { await page.getByRole("link", { name: "Mikros" }).click(); await has(main, "ca. 3 / 14 mg"); await has(main, "Grobe Schätzung"); await has(main, "keine Angabe"); await shot("7-mikros"); });
  step("Ziele, Dunkelmodus", async () => {
    await page.getByRole("link", { name: "Ziele" }).click(); await has(main, "2.517 kcal"); await main.getByLabel("Kalorien").fill("0"); await main.getByRole("button", { name: "Ziele speichern" }).click(); await has(main, "Zahl über 0");
    await main.getByLabel("Kalorien").fill("2.500"); await main.getByRole("button", { name: "Ziele speichern" }).click(); await main.getByLabel("Protein").fill("200"); await main.getByRole("button", { name: "Dunkel" }).click(); assert.equal(await main.getByLabel("Protein").inputValue(), "200"); await shot("8-ziele-dunkel");
    await page.getByRole("link", { name: "Tag" }).click(); await has(main, "/ 2.500 kcal Ziel"); await shot("9-tag-dunkel"); await page.getByRole("link", { name: "Woche" }).click(); await shot("10-woche-dunkel");
  });
  step("Export, Löschen mit Rückfrage, Import", async () => {
    await page.getByRole("link", { name: "Ziele" }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name: "Backup exportieren" }).click()]);
    assert.equal(dl.suggestedFilename(), "ernaehrung-2026-03-10.json"); const file = await dl.path();
    const load = async (name, content) => { await page.locator("input[type=file]").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(content) }); };
    await load("x.json", "kaputt"); await has(page.locator("#toast"), "kein gültiges Backup");
    await main.getByRole("button", { name: "Alle Daten löschen" }).click(); await sheet.getByRole("button", { name: "Abbrechen" }).click(); await has(main, "4 Mahlzeiten");
    await main.getByRole("button", { name: "Alle Daten löschen" }).click(); await sheet.getByRole("button", { name: "Endgültig löschen" }).click(); await has(main, "0 Mahlzeiten");
    await load("b.json", fs.readFileSync(file)); await sheet.getByRole("button", { name: "Alles durch Backup ersetzen" }).click(); await has(main, "4 Mahlzeiten");
    await load("b.json", fs.readFileSync(file)); await has(sheet, "davon 0 neue"); await page.keyboard.press("Escape");
  });
  step("Volle Speicherung wird gemeldet", async () => {
    await page.evaluate(() => { window.__o = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error("voll"); }; });
    await page.getByRole("link", { name: "Tag" }).click(); await add("Verloren", { Kalorien: "1" }); await has(sheet, "Speichern hat nicht geklappt"); assert.ok(await sheet.isVisible());
    await page.evaluate(() => { Storage.prototype.setItem = window.__o; }); await page.keyboard.press("Escape");
  });
  step("Datumswechsel um Mitternacht", async () => { await page.clock.runFor(12.5 * 3600e3); await has(page.locator("#dateLabel"), "Heute, 11. Mär"); });
  step("Offline und nach Neustart sind die Daten da", async () => {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    await ctx.setOffline(true); await page.goto(url); await page.locator("#prev").click(); await has(main, "Testpfanne");
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true); await ctx.setOffline(false);
  });
  step("Installierbar", async () => { const cdp = await ctx.newCDPSession(page); const r = await cdp.send("Page.getInstallabilityErrors"); const e = r.installabilityErrors.map((x) => x.errorId).filter((x) => x !== "in-incognito"); assert.deepEqual(e, []); });
  let fail = 0;
  for (const [n, f] of steps) { try { await f(); console.log("ok   ", n); } catch (e) { fail++; console.log("FEHLT", n, "\n", String(e.message).slice(0, 700)); break; } }
  if (errors.length) { fail++; console.log("Konsole:", errors); }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
