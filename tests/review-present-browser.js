/* Review screen: only kids who were here get technique rows, "Edit class" round trip, stripe wording.
   Needs puppeteer-core and Chrome. Skips itself when either is missing.
   BJJ_ROOT points at another checkout (before/after shots). BJJ_SHOT_DIR saves screenshots.
   BJJ_SHOTS_ONLY=1 stops after the first review screenshot. */
const assert = require("assert");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PORT = Number(process.env.BJJ_REVIEW_PORT || 8793);
const BASE = "http://127.0.0.1:" + PORT;
const PASS = "correct-horse";
const root = process.env.BJJ_ROOT || path.join(__dirname, "..");
const dbDir = fs.mkdtempSync(path.join("/tmp", "bjj-review-"));
const dbPath = path.join(dbDir, "data.db");
const shotDir = process.env.BJJ_SHOT_DIR || "";
const shotPrefix = process.env.BJJ_SHOT_PREFIX || "review";
const CLASS_DATE = "2026-12-08";

function loadPuppeteer() {
  try {
    return require("puppeteer-core");
  } catch (err) {
    try {
      return require("/tmp/pw/node_modules/puppeteer-core");
    } catch (again) {
      return null;
    }
  }
}

function chromePath() {
  return process.env.CHROME_PATH || "/usr/bin/google-chrome-stable";
}

function seed() {
  const script = `
import json, os
from server.db import connect, migrate, iso, utcnow
from server.httpapp import hash_password
conn = connect(os.environ["DB"])
migrate(conn)
now = iso(utcnow())
pw = hash_password(os.environ["PW"])
conn.execute(
    "INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)",
    ("u-dakota", "dakota", pw, now),
)
conn.execute(
    "INSERT INTO staff (id, name, belt, stripes, user_id, created_at) VALUES (?, ?, 'blue', 0, ?, ?)",
    ("st-dakota", "Dakota", "u-dakota", now),
)
for sid, name, age in (
    ("s-areli", "Areli Souliere", 8),
    ("s-baron", "Baron Morris", 8),
    ("s-valor", "Valor Morris", 9),
    ("s-violet", "Violet Blackburn", 7),
    ("s-yumi", "Yumi DeWolfe", 9),
):
    conn.execute(
        "INSERT INTO students (id, name, age, belt, stripes, created_at) VALUES (?, ?, ?, 'white', 0, ?)",
        (sid, name, age, now),
    )
def add_class(cid, date, taught, kids):
    conn.execute(
        "INSERT INTO classes (id, date, age_group, theme, theme_label, techniques, game, attended, taught) VALUES (?, ?, 'upper', '', '', '[]', '', ?, ?)",
        (cid, date, json.dumps(kids), taught),
    )
add_class("k-sept", "2026-09-14", 0, ["s-yumi", "s-baron"])
add_class("k-nov", "2026-11-10", 1, ["s-yumi"])
add_class("k-dec", "${CLASS_DATE}", 0, ["s-baron", "s-valor", "s-violet", "s-yumi"])
conn.commit()
conn.close()
`;
  execFileSync("python3", ["-c", script], {
    cwd: root,
    env: { ...process.env, PYTHONPATH: root, DB: dbPath, PW: PASS },
  });
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      http
        .get(BASE + "/login/", (res) => {
          res.resume();
          if (res.statusCode === 200) resolve();
          else if (Date.now() - started > 8000) reject(new Error("review server status " + res.statusCode));
          else setTimeout(tick, 150);
        })
        .on("error", () => {
          if (Date.now() - started > 8000) reject(new Error("review server did not start"));
          else setTimeout(tick, 150);
        });
    };
    tick();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, shotPrefix + "-" + name + ".png"), fullPage: true });
}

async function ev(page, fn, ...args) {
  let last;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await page.waitForSelector("body.authed", { timeout: 15000 });
      return await page.evaluate(fn, ...args);
    } catch (err) {
      last = err;
      if (!/destroyed|navigat|Execution context/i.test(String(err))) throw err;
      await sleep(400);
    }
  }
  throw last;
}

const snap = (page) => ev(page, () => JSON.parse(JSON.stringify(window.BJJ_APP.snapshot())));
/* selector "" keeps the scroll position the app chose. */
async function shotView(page, name, selector) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  if (selector) {
    await ev(page, (sel) => {
      const top = document.querySelector(sel);
      window.scrollTo(0, top.getBoundingClientRect().top + window.scrollY - 70);
    }, selector);
  }
  await sleep(200);
  await page.screenshot({ path: path.join(shotDir, shotPrefix + "-" + name + ".png"), fullPage: false });
}

const noSideways = (page, label) =>
  ev(page, () => document.documentElement.scrollWidth - window.innerWidth).then((extra) =>
    assert.ok(extra <= 1, label + " scrolls sideways by " + extra + "px")
  );

async function main() {
  const puppeteer = loadPuppeteer();
  if (!puppeteer || !fs.existsSync(chromePath())) {
    console.log("review browser check skipped: Chrome or puppeteer-core is not installed");
    return;
  }
  seed();
  const server = spawn(
    "python3",
    ["-m", "server", "serve", "--static", root, "--db", dbPath, "--insecure-cookie", "--port", String(PORT)],
    { cwd: root, env: { ...process.env, PYTHONPATH: root }, stdio: "ignore" }
  );
  let browser;
  try {
    await waitForServer();
    browser = await puppeteer.launch({
      executablePath: chromePath(),
      headless: "new",
      protocolTimeout: 30000,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("dialog", (dialog) => dialog.accept());
    const wide = Number(process.env.BJJ_VIEW_WIDTH || 0);
    await page.setViewport(
      wide ? { width: wide, height: 900 } : { width: 390, height: 844, isMobile: true, hasTouch: true }
    );
    await page.goto(BASE + "/login/", { waitUntil: "networkidle0" });
    await page.evaluate(() => localStorage.clear());
    await page.type("#username", "dakota");
    await page.type("#password", PASS);
    await page.click("button.big");
    await page.waitForSelector("body.authed #plan .plan-kicker", { timeout: 15000 });
    await sleep(700);

    // Pee Wees only, on the seeded class date.
    await ev(page, () => document.querySelector('#ageGroup button[data-group="upper"]').click());
    await sleep(300);
    await ev(page, () => document.querySelector('#ageGroup button[data-group="mite"]').click());
    await sleep(500);
    await ev(page, (date) => {
      const input = document.getElementById("date");
      input.value = date;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, CLASS_DATE);
    await sleep(500);
    const planned = await snap(page);
    assert.strictEqual(planned.plan.settings.ageGroup, "upper");
    assert.strictEqual(planned.plan.settings.date, CLASS_DATE);

    // Areli was not here but already has a stored level on this class's first technique.
    await ev(page, () => document.querySelector('[data-view="review"]').click());
    await page.waitForSelector("#saveClassBtn");
    const techId = await ev(page, () => document.querySelector("#reviewView [data-level]").dataset.tech);
    await ev(page, async (id) => {
      await window.BJJ_API.send("PUT", "/api/levels", { studentId: "s-areli", techId: id, level: "introduced" });
    }, techId);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector("body.authed #plan .plan-kicker", { timeout: 15000 });
    await sleep(700);
    await ev(page, () => document.querySelector('[data-view="review"]').click());
    await page.waitForSelector("#saveClassBtn");
    await sleep(300);
    const arelisChip = await ev(page, () => document.querySelector('#reviewView [data-attend="s-areli"]').className);
    assert.ok(!/\bon\b/.test(arelisChip), "Areli is not checked in: " + arelisChip);
    await shot(page, "1-review");
    await shotView(page, "1a-review-phone", "#reviewView h2");
    if (process.env.BJJ_SHOTS_ONLY) return;

    // Kids who are not here get no technique rows and no Mark-all credit.
    let rows = await ev(page, () => [...document.querySelectorAll("#reviewView [data-level][data-kid]")].map((b) => b.dataset.kid));
    assert.ok(!rows.includes("s-areli"), "Areli has no technique rows");
    assert.ok(rows.includes("s-baron") && rows.includes("s-yumi"), "present kids keep rows");
    const reviewText = await ev(page, () => document.getElementById("reviewView").textContent);
    assert.ok(reviewText.includes("1 not selected"), reviewText.slice(0, 400));
    await noSideways(page, "review");

    await ev(page, () => document.querySelector('#reviewView [data-mark-all="introduced"]').click());
    await sleep(500);
    let state = await snap(page);
    const lv = (kid, tech) => (state.progress.levels[kid] || {})[tech];
    assert.strictEqual(lv("s-baron", techId), "introduced");
    assert.strictEqual(lv("s-valor", techId), "introduced");
    assert.strictEqual(lv("s-areli", techId), "introduced", "Areli's stored level is untouched");
    const arelisOthers = Object.keys(state.progress.levels["s-areli"] || {}).filter((id) => id !== techId);
    assert.deepStrictEqual(arelisOthers, [], "Mark all did not reach Areli");

    // Marking Valor absent drops what this review gave him.
    await ev(page, () => document.querySelector('#reviewView [data-attend="s-valor"]').click());
    await page.waitForFunction(
      (id) => {
        const levels = window.BJJ_APP.snapshot().progress.levels["s-valor"] || {};
        return !levels[id];
      },
      { timeout: 8000 },
      techId
    );
    rows = await ev(page, () => [...document.querySelectorAll("#reviewView [data-level][data-kid]")].map((b) => b.dataset.kid));
    assert.ok(!rows.includes("s-valor"), "Valor left the technique lists when marked absent");
    state = await snap(page);
    assert.strictEqual(lv("s-baron", techId), "introduced", "Baron keeps his mark");
    assert.strictEqual(lv("s-areli", techId), "introduced", "Areli's earlier level stays");
    await shotView(page, "2-review-valor-absent", "#reviewView h2");

    // Edit class: the plan opens with a way back, a changed technique count comes back to the review.
    const before = await ev(page, () => document.querySelectorAll("#reviewView .review-tech").length);
    await ev(page, () => document.getElementById("editClassBtn").click());
    await sleep(400);
    const bar = await ev(page, () => ({
      shown: !document.getElementById("editReturnBar").classList.contains("hidden"),
      view: document.body.dataset.staffView,
      plan: !document.getElementById("planWrap").classList.contains("hidden"),
    }));
    assert.deepStrictEqual(bar, { shown: true, view: "plan", plan: true });
    await noSideways(page, "plan with edit bar");
    await shotView(page, "3-edit-class", "");
    await ev(page, () => {
      document.querySelector('[data-step="1"][data-for="lessonCount"]').click();
    });
    await sleep(600);
    await ev(page, () => document.getElementById("editReturnBtn").click());
    await page.waitForSelector("#saveClassBtn");
    await sleep(300);
    const after = await ev(page, () => document.querySelectorAll("#reviewView .review-tech").length);
    assert.strictEqual(after, before + 1, "the added technique shows in the review");
    const barBack = await ev(page, () => document.getElementById("editReturnBar").classList.contains("hidden"));
    assert.ok(barBack, "the edit bar is gone after returning");
    const chips = await ev(page, () =>
      Object.fromEntries([...document.querySelectorAll("#reviewView [data-attend]")].map((b) => [b.dataset.attend, b.classList.contains("on")]))
    );
    assert.deepStrictEqual(chips, { "s-areli": false, "s-baron": true, "s-valor": false, "s-violet": true, "s-yumi": true });
    await noSideways(page, "review after edit");
    await shotView(page, "4-review-after-edit", "#reviewView h2");

    // Save: only the kids who were here are credited.
    await ev(page, () => document.getElementById("saveClassBtn").click());
    await page.waitForFunction(
      (date) => window.BJJ_APP.snapshot().progress.classes.some((c) => c.date === date && c.taught),
      { timeout: 8000 },
      CLASS_DATE
    );
    await sleep(800);
    state = await snap(page);
    const saved = state.progress.classes.find((c) => c.date === CLASS_DATE && c.ageGroup === "upper");
    assert.deepStrictEqual([...saved.attended].sort(), ["s-baron", "s-violet", "s-yumi"]);
    const levelIds = (kid) => Object.keys(state.progress.levels[kid] || {});
    assert.deepStrictEqual(levelIds("s-areli"), [techId], "Areli got no new credit");
    assert.deepStrictEqual(levelIds("s-valor"), [], "Valor got no credit");
    assert.ok(levelIds("s-violet").length >= 1, "Violet was credited");

    // Stripe wording and the attendance list.
    await ev(page, () => document.querySelector('[data-view="progress"]').click());
    await page.waitForSelector("#progressView [data-open-student]");
    await ev(page, () => document.querySelector('#progressView [data-open-student="s-yumi"]').click());
    await page.waitForSelector("#progressView .attendance-edit");
    const detail = await ev(page, () => document.getElementById("progressView").textContent.replace(/\s+/g, " "));
    assert.ok(/Stripe hint: 0 of 6 Mastered, 2 of 8 taught classes\./.test(detail), detail);
    assert.ok(detail.includes("3 checked in, 2 marked taught."), detail);
    const tags = await ev(page, () =>
      [...document.querySelectorAll(".attendance-edit li")].map((li) => li.textContent.replace(/\s+/g, " ").replace("Remove", "").trim())
    );
    assert.deepStrictEqual(tags, [
      "2026-12-08Counts toward the stripe hint",
      "2026-11-10Counts toward the stripe hint",
      "2026-09-14Checked in, not marked taught",
    ]);
    await noSideways(page, "student page");
    await shotView(page, "5-student-attendance", "#progressView .attendance-edit");

    // Add check-in on the student page makes a class that does not count until it is taught.
    const manual = await ev(page, async () => {
      const body = await window.BJJ_API.send("POST", "/api/students/s-baron/attendance", { date: "2026-10-27", present: true });
      return body.classes.map((c) => c.taught);
    });
    assert.deepStrictEqual(manual, [false]);

    assert.deepStrictEqual(errors, [], errors.join("\n"));
    console.log("review browser checks passed");
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
