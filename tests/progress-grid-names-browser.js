/* Progress grid: custom activities show their names even when this browser has no copy of them
   (custom activities are saved per browser, progress is on the server). Falls back to
   "(removed activity)" when no saved class has the name. Needs puppeteer-core and Chrome. */
const assert = require("assert");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.BJJ_GRID_PORT || 8795);
const BASE = "http://127.0.0.1:" + PORT;
const PASS = "correct-horse";
const root = process.env.BJJ_ROOT || path.join(__dirname, "..");
const dbPath = path.join(fs.mkdtempSync(path.join("/tmp", "bjj-grid-")), "data.db");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadPuppeteer() {
  try { return require("puppeteer-core"); } catch (e) {
    try { return require("/workspace/bjj-diag/pw/node_modules/puppeteer-core"); } catch (e2) { return null; }
  }
}

function seed(withClassNames) {
  const script = `
import json, os
from server.db import connect, migrate, iso, utcnow
from server.httpapp import hash_password
conn = connect(os.environ["DB"]); migrate(conn)
now = iso(utcnow())
conn.execute("INSERT INTO users (id, username, password_hash, role, created_at) VALUES ('u-dakota','dakota',?,'admin',?)", (hash_password(os.environ["PW"]), now))
conn.execute("INSERT INTO staff (id, name, belt, stripes, user_id, created_at) VALUES ('st-dakota','Dakota','blue',0,'u-dakota',?)", (now,))
kids = [("s-areli","Areli Souliere",8),("s-baron","Baron Morris",8),("s-yumi","Yumi DeWolfe",9)]
for sid, name, age in kids:
    conn.execute("INSERT INTO students (id, name, age, belt, stripes, created_at) VALUES (?,?,?,'white',0,?)", (sid, name, age, now))
techs = [{"id":"ls-elbows","name":"Elbows tight","position":"Defense"},
         {"id":"c-od77li57","name":"Combat Stance - Orthodox/South Paw","position":"Standing"},
         {"id":"c-rwp019xt","name":"Collar and elbow tie","position":"Standing"}] if os.environ["NAMES"] == "1" else []
conn.execute("INSERT INTO classes (id, date, age_group, theme, theme_label, techniques, game, attended, taught) VALUES ('k-dec','2026-12-15','upper','','',?,'',?,1)", (json.dumps(techs), json.dumps([k[0] for k in kids])))
for sid, _, _ in kids:
    for t in ("c-od77li57", "c-rwp019xt"):
        conn.execute("INSERT INTO levels (student_id, tech_id, level) VALUES (?,?, 'mastered')", (sid, t))
conn.commit()
`;
  fs.rmSync(dbPath, { force: true });
  execFileSync("python3", ["-c", script], { cwd: root, env: { ...process.env, PYTHONPATH: root, DB: dbPath, PW: PASS, NAMES: withClassNames ? "1" : "0" } });
}

async function headersFor(browser, opts) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(BASE + "/login/", { waitUntil: "networkidle0" });
    await page.evaluate((withCustom) => {
      localStorage.clear();
      if (withCustom) localStorage.setItem("bjj-grace-kids-planner-v2", JSON.stringify({ version: 2, custom: [
        { id: "c-od77li57", category: "base", name: "Combat Stance - Orthodox/South Paw", position: "Standing" },
        { id: "c-rwp019xt", category: "base", name: "Collar and elbow tie", position: "Standing" }] }));
    }, !!opts.withCustom);
    await page.type("#username", "dakota");
    await page.type("#password", PASS);
    await page.click("button.big");
    await page.waitForSelector("body.authed #plan .plan-kicker", { timeout: 15000 });
    await sleep(600);
    await page.evaluate(() => document.querySelector('[data-view="progress"]').click());
    await sleep(400);
    await page.evaluate(() => { const b = document.querySelector('#progressView [data-progress-mode="matrix"]'); if (b) b.click(); });
    await sleep(400);
    const headers = await page.evaluate(() => [...document.querySelectorAll("#progressView .matrix thead th")].map((t) => t.textContent.trim()).slice(-2));
    await page.evaluate(() => document.querySelector('#progressView [data-open-student="s-baron"]').click());
    await sleep(400);
    const rows = await page.evaluate(() => [...document.querySelectorAll("#progressView .stage-name-col")].map((t) => t.textContent.trim()));
    return { headers, rows };
  } finally {
    await page.close();
  }
}

async function main() {
  const puppeteer = loadPuppeteer();
  const chrome = process.env.CHROME_PATH || "/usr/bin/google-chrome-stable";
  if (!puppeteer || !fs.existsSync(chrome)) {
    console.log("progress grid names check skipped: Chrome or puppeteer-core is not installed");
    return;
  }
  let server;
  let browser;
  const start = async () => {
    server = spawn("python3", ["-m", "server", "serve", "--static", root, "--db", dbPath, "--insecure-cookie", "--port", String(PORT)], { cwd: root, env: { ...process.env, PYTHONPATH: root }, stdio: "ignore" });
    await sleep(1500);
  };
  const noRawIds = (list, label) => list.forEach((t) => assert.ok(!/\bc-[a-z0-9]{8}\b/.test(t), label + " shows a raw id: " + t));
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    const names = ["Combat Stance - Orthodox/South Paw", "Collar and elbow tie"];

    seed(true);
    await start();
    let got = await headersFor(browser, { withCustom: false });
    assert.deepStrictEqual(got.headers, names, "grid headers without local custom copy");
    names.forEach((n) => assert.ok(got.rows.includes(n), "student page missing " + n));
    noRawIds(got.rows, "student page");
    got = await headersFor(browser, { withCustom: true });
    assert.deepStrictEqual(got.headers, names, "grid headers with local custom copy");
    server.kill();
    await sleep(500);

    seed(false);
    await start();
    got = await headersFor(browser, { withCustom: false });
    assert.deepStrictEqual(got.headers, ["(removed activity)", "(removed activity)"], "deleted activity fallback");
    noRawIds(got.rows, "student page");
    console.log("progress grid names check passed");
  } finally {
    if (browser) await browser.close();
    if (server) server.kill();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
