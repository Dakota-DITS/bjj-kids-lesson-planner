(() => {
  const DATA = window.BJJ_DATA;
  const P = window.BJJ_PLAN;
  const STORAGE_KEY = "bjj-grace-kids-planner-v2";
  const OLD_STORAGE_KEY = "bjj-kids-lesson-planner-v1";
  const IMPORT_KEY = "bjj-grace-import-v1";
  const LOGO = P.safeSrc(DATA.logo) || "/img/logo/grace-logo-mark-transparent.png";

  const FIRST_CLASS_IDS = {
    warmup: ["wu-light-jog", "wu-gorilla", "wu-bear", "wu-frog", "wu-worm", "wu-mat-slaps"],
    lesson: ["ls-burrito", "ls-race-stand", "ls-capture-flag"],
    game: ["gm-grab-donuts", "gm-protect-donuts"],
  };

  const state = {
    custom: [],
    disabled: [],
    pinned: [],
    reps: {},
    roster: [],
    renamingId: "",
    rosterAdults: [],
    program: "kids",
    adultChecks: {},
    adultAttendance: [],
    adultCurriculum: { levels: [] },
    plan: null,
    libCat: "warmup",
    showItemShuffle: false,
    preset: "grace",
    ageGroup: "mite",
    sheetId: "first-gi",
    uploads: [],
    progress: { classes: [], levels: {}, notes: {}, stripe: { own: 6, attend: 8 } },
    view: "plan",
    themeOffset: 0,
    themeSkip: 0,
    cardPick: {},
    cardLayout: "wallet",
    cards: [],
    pendingCard: "",
    session: null,
    kidsEnrollment: { cap: 12, enrolled: 0, spotsOpen: 12, full: false, submissionsEnabled: false },
    featured: { sheetId: "", caption: "" },
    serverSheets: [],
    staff: [],
    instructorId: "",
    instructorName: "",
    assistantIds: [],
    pendingHelperNames: [],
    hadInstructor: false,
    staffDefaulted: false,
    helpersApplied: false,
    freeHelperNames: [],
    ratioSource: "roster",
    levelDrafts: {},
    progressMode: "overview",
    progressFocus: "",
    progressReturn: "overview",
    progressSort: "name",
    progressFilter: "all",
    planQuery: { warmup: "", base: "", lesson: "", game: "", sparring: "" },
    planFocus: null,
    editingPlanId: "",
    loadedPlanAge: "",
    savedPlans: [],
    classExceptions: [],
    adultExceptions: [],
    reviewDraft: null,
    reviewBaseline: null,
    reviewFocus: null,
    editFromReview: false,
  };

  let cameraStream = null;
  let cameraTimer = 0;
  let noteTimer = 0;
  let claimOpen = false;
  let progressScrollNext = false;
  let stationTicks = 0;
  let stationLog = [];
  let stationLastKey = "";
  let stationFilter = "all";
  let waiverWatch = null;

  const $ = (id) => document.getElementById(id);
  const esc = P.escapeHtml;
  const ADULT_BELT_IDS = ["white", "blue", "purple", "brown", "black"];

  function listen(id, type, handler) {
    const el = $(id);
    if (!el) return null;
    el.addEventListener(type, handler);
    return el;
  }

  function adultBelts() {
    return Array.isArray(P.ADULT_BELTS) && P.ADULT_BELTS.length ? P.ADULT_BELTS : ADULT_BELT_IDS;
  }

  function canHead(person) {
    if (!person) return false;
    if (typeof P.canHeadClass === "function") return P.canHeadClass(person);
    return adultBelts().indexOf(person.belt) >= 1;
  }

  function canAssist(person) {
    if (!person) return false;
    if (typeof P.canAssistClass === "function") return P.canAssistClass(person);
    const rank = adultBelts().indexOf(person.belt);
    if (rank >= 1) return true;
    return person.belt === "white" && P.clampInt(person.stripes, 0, 4, 0) >= 2;
  }

  function runPanel(label, fn) {
    try {
      return fn();
    } catch (err) {
      reportPanel(label, err);
      return undefined;
    }
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    const hold = String(msg || "").length > 80 ? 7000 : 2800;
    toast._t = setTimeout(() => el.classList.remove("show"), hold);
  }

  function passwordChangeError(current, next) {
    if (!current) return "Enter the current password.";
    if (next.length < 10) return "Use at least 10 characters.";
    if (next === current) return "Choose a different password.";
    return "";
  }

  function generateTemporaryPassword() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    const limit = 256 - (256 % alphabet.length);
    let out = "";
    while (out.length < 20) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length && out.length < 20; i += 1) {
        if (bytes[i] < limit) out += alphabet[bytes[i] % alphabet.length];
      }
    }
    return out;
  }

  function setFormNote(id, message, ok) {
    const el = $(id);
    if (!el) return;
    el.textContent = message || "";
    el.classList.toggle("ok", !!ok && !!message);
    el.classList.toggle("bad", !!message && !ok);
  }

  function staffById(id) {
    return staffList().find((person) => person.id === id) || null;
  }

  function normalizeStaff(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = P.cleanId(raw.id);
    const name = String(raw.name || "").trim().slice(0, 40);
    if (!id || !name) return null;
    return {
      id,
      name,
      belt: adultBelts().includes(raw.belt) ? raw.belt : "white",
      stripes: P.clampInt(raw.stripes, 0, 4, 0),
      userId: P.cleanId(raw.userId) || "",
      username: String(raw.username || "").trim().slice(0, 40),
      login: !!(raw.login || raw.userId),
    };
  }

  function staffList() {
    return Array.isArray(state.staff) ? state.staff : [];
  }

  function assistantIdList() {
    if (!Array.isArray(state.assistantIds)) state.assistantIds = [];
    return state.assistantIds;
  }

  function personNames(value) {
    const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
    return list
      .map((item) => {
        if (item && typeof item === "object") return String(item.name || "").trim();
        return String(item == null ? "" : item).trim();
      })
      .filter(Boolean);
  }

  function reportPanel(label, err) {
    console.error(label, err);
  }

  function staffLabel(name, username) {
    if (typeof P.displayStaffName === "function") return P.displayStaffName(name, username);
    const stored = String(name == null ? "" : name).trim();
    const login = String(username == null ? "" : username).trim();
    const source = stored || login;
    if (!source) return "";
    if (stored && (!login || stored.toLowerCase() !== login.toLowerCase())) return stored;
    return source.charAt(0).toLocaleUpperCase() + source.slice(1);
  }

  function loginFor(person) {
    if (!person) return "";
    if (person.username) return String(person.username);
    if (person.userId && state.session && person.userId === state.session.id) return state.session.username || "";
    return "";
  }

  function shownStaffName(person) {
    if (!person) return "";
    return staffLabel(person.name, loginFor(person));
  }

  function shownHelperLabel(name) {
    const raw = String(name == null ? "" : name).trim();
    if (!raw) return "";
    const wanted = raw.toLowerCase();
    const person = staffList().find((item) => {
      const stored = String(item.name || "").trim().toLowerCase();
      return stored === wanted || shownStaffName(item).toLowerCase() === wanted;
    });
    return person ? shownStaffName(person) : raw;
  }

  function sessionDisplayName() {
    if (!state.session) return "";
    const mine = staffList().find((person) => person.userId && person.userId === state.session.id);
    if (mine) return shownStaffName(mine);
    if (state.session.displayName) return String(state.session.displayName);
    return staffLabel("", state.session.username);
  }

  function instructorName() {
    const person = staffById(state.instructorId);
    if (person) return shownStaffName(person);
    const typed = String(state.instructorName || "").trim();
    if (!typed) return "";
    const sessionName = state.session && state.session.username ? String(state.session.username) : "";
    if (sessionName && typed.toLowerCase() === sessionName.toLowerCase()) return staffLabel(typed, sessionName);
    return staffLabel(typed, "");
  }

  function displayInstructor(settings) {
    settings = settings || {};
    const person = staffById(settings.instructorId) || staffById(state.instructorId);
    if (person) return shownStaffName(person) || "the teacher";
    const raw = typeof settings.instructor === "string" ? settings.instructor.trim() : "";
    if (raw && raw.toLowerCase() !== "the teacher") {
      const sessionName = state.session && state.session.username ? String(state.session.username) : "";
      if (sessionName && raw.toLowerCase() === sessionName.toLowerCase()) return staffLabel(raw, sessionName);
      return staffLabel(raw, "");
    }
    return instructorName() || "the teacher";
  }

  function assistantPeople() {
    return assistantIdList().map((id) => staffById(id)).filter(Boolean);
  }

  function helperNames() {
    const names = assistantPeople().map((person) => shownStaffName(person));
    const pending = Array.isArray(state.pendingHelperNames) ? state.pendingHelperNames : [];
    if (!state.helpersApplied && pending.length) return pending.map((name) => shownHelperLabel(name));
    const free = Array.isArray(state.freeHelperNames) ? state.freeHelperNames : [];
    return names.concat(
      free
        .filter((name) => !names.some((have) => have.toLowerCase() === String(name).toLowerCase()))
        .map((name) => shownHelperLabel(name))
    );
  }

  function fill(str, extra = {}) {
    if (!str) return "";
    const instructor = instructorName() || "the teacher";
    const helperName = helperNames().join(", ");
    let text = String(str);
    if (!helperName) {
      text = text.replaceAll("Teacher {helper}", "our assistant");
      text = text.replaceAll("Assistant {helper}", "Assistant");
    }
    const reps = extra.reps != null ? extra.reps : extra.item?.reps;
    return text
      .replaceAll("{instructor}", instructor)
      .replaceAll("{helper}", helperName || "________")
      .replaceAll("{role}", "Teacher")
      .replaceAll("{lead}", `Teacher ${instructor}`)
      .replaceAll("{name}", extra.name || "this friend")
      .replaceAll("{reps}", String(reps != null ? reps : ""));
  }

  function asList(value) {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  function uid() {
    return `c-${Math.random().toString(36).slice(2, 10)}`;
  }

  function builtinIds() {
    return new Set(DATA.activities.map((activity) => activity.id));
  }

  function stashImport(parsed) {
    if (!parsed || typeof parsed !== "object" || localStorage.getItem(IMPORT_KEY)) return;
    const roster = Array.isArray(parsed.roster) ? parsed.roster : [];
    const progress = parsed.progress && typeof parsed.progress === "object" ? parsed.progress : null;
    const hasProgress =
      progress &&
      ((Array.isArray(progress.classes) && progress.classes.length) ||
        (progress.levels && Object.keys(progress.levels).length) ||
        (progress.notes && Object.keys(progress.notes).length));
    if (!roster.length && !hasProgress) return;
    localStorage.setItem(IMPORT_KEY, JSON.stringify({ roster, progress: progress || {} }));
  }

  function load() {
    try {
      const current = localStorage.getItem(STORAGE_KEY);
      const legacy = localStorage.getItem(OLD_STORAGE_KEY);
      const raw = current || legacy;
      if (!raw) return;
      const parsed = JSON.parse(raw);
      stashImport(parsed);
      const imported = importLibrary(parsed, {
        replace: true,
        silent: true,
        fromLegacy: !current && !!legacy,
        skipAttendance: true,
      });
      if (!imported.ok && current) console.warn(imported.reason);
    } catch (err) {
      console.warn("Could not load saved library", err);
    }
  }

  function save() {
    pruneReps();
    const payload = {
      version: 2,
      custom: state.custom,
      disabled: state.disabled,
      pinned: state.pinned,
      reps: state.reps,
      settings: readSettings(),
      plan: state.plan,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn("Could not save planner", err);
      toast("This browser could not store the plan.");
    }
  }

  function pruneReps() {
    const ids = new Set(allActivities().map((activity) => activity.id));
    Object.keys(state.reps).forEach((id) => {
      if (!ids.has(id)) delete state.reps[id];
    });
  }

  function applySettings(s) {
    if (!s || typeof s !== "object") return;
    const text = {
      title: "title",
      ages: "ages",
      date: "date",
      startTime: "startTime",
    };
    if (typeof s.instructor === "string" && s.instructor.trim()) {
      state.hadInstructor = true;
      state.instructorName = s.instructor.trim();
    }
    if (P.cleanId(s.instructorId)) state.instructorId = P.cleanId(s.instructorId);
    if (Array.isArray(s.assistantIds) && s.assistantIds.length) {
      state.assistantIds = s.assistantIds.map((id) => P.cleanId(id)).filter(Boolean);
      state.helpersApplied = true;
    }
    const fromAssistants = personNames(s.assistants);
    state.pendingHelperNames = fromAssistants.length ? fromAssistants : personNames(s.helper);
    Object.entries(text).forEach(([key, id]) => {
      const el = $(id);
      if (el && typeof s[key] === "string") el.value = s[key];
    });
    const nums = {
      totalMin: [15, 120],
      openingMin: [0, 30],
      waterMin: [0, 10],
      finishMin: [0, 20],
      warmupCount: [0, 12],
      lessonCount: [0, 12],
      gameCount: [0, 12],
      kidCount: [0, 40],
      adultCount: [0, 20],
      warmupMin: [0, 20],
      baseMin: [0, 20],
      lessonMin: [0, 60],
      sparringMin: [0, 30],
      gameMin: [0, 20],
    };
    Object.entries(nums).forEach(([key, range]) => {
      if (s[key] == null || s[key] === "") return;
      const n = Number(s[key]);
      if (!Number.isFinite(n)) return;
      const el = $(key);
      if (el) el.value = String(P.clampNum(n, range[0], range[1], n));
    });
    const firstClass = $("firstClass");
    if (firstClass && typeof s.firstClass === "boolean") firstClass.checked = s.firstClass;
    if (typeof s.themeLock === "string") state.pendingTheme = s.themeLock;
    if (s.preset === "toddler" || s.preset === "grace") state.preset = s.preset;
    if (typeof s.ageGroup === "string") setAgeGroup(s.ageGroup, false);
  }

  function readSettings() {
    const num = (id, min, max, fallback) => P.clampNum($(id).value, min, max, fallback);
    const group = P.normalizeAgeKey(state.ageGroup);
    const names = helperNames();
    return {
      title: $("title").value.trim() || "GRACE BJJ KIDS",
      instructor: instructorName() || "the teacher",
      instructorId: state.instructorId,
      helper: names.join(", "),
      assistants: names,
      assistantIds: state.assistantIds.slice(),
      ages: $("ages").value.trim() || classLabel(group),
      kidCount: num("kidCount", 0, 40, 8),
      adultCount: num("adultCount", 0, 20, 2),
      date: $("date").value,
      startTime: /^\d{2}:\d{2}$/.test($("startTime").value) ? $("startTime").value : "17:30",
      firstClass: $("firstClass").checked,
      preset: state.preset === "toddler" ? "toddler" : "grace",
      ageGroup: group,
      totalMin: num("totalMin", 15, 120, 45),
      openingMin: num("openingMin", 0, 30, 2),
      warmupMin: num("warmupMin", 0, 20, 3),
      baseMin: num("baseMin", 0, 20, 4),
      lessonMin: num("lessonMin", 0, 60, 20),
      waterMin: num("waterMin", 0, 10, 1),
      sparringMin: num("sparringMin", 0, 30, 6),
      gameMin: num("gameMin", 0, 20, 5),
      finishMin: num("finishMin", 0, 20, 2),
      warmupCount: Math.round(num("warmupCount", 0, 12, 7)),
      lessonCount: Math.round(num("lessonCount", 0, 12, 3)),
      gameCount: Math.round(num("gameCount", 0, 12, 1)),
      themeLock: $("themeLock") ? $("themeLock").value : "",
      sheetId: state.sheetId,
    };
  }

  function ageLabel(id) {
    const group = DATA.ageGroups[id] || DATA.ageGroups[P.normalizeAgeKey(id)];
    if (!group) return "3–6 Mighty Mites";
    const label = String(group.label || "").trim();
    return label ? `${group.range} ${label}` : group.range;
  }

  function classLabel(id) {
    const key = P.normalizeAgeKey(id);
    if (P.isCombo(key)) return P.comboLabel(key);
    if (key === "toddler") return "Toddler 3–5";
    return ageLabel(key);
  }

  function curriculumAge(ageGroup, mode) {
    if (mode === "toddler" || ageGroup === "toddler") return "toddler";
    return P.youngestAge(ageGroup);
  }

  function syncAgeButtons() {
    const ids = P.parseAgeKey(state.ageGroup);
    if (!ids.length) {
      state.ageGroup = "mite";
      ids.push("mite");
    }
    document.querySelectorAll("#ageGroup button").forEach((btn) => {
      const on = ids.includes(btn.dataset.group);
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const blurb = $("ageBlurb");
    if (!blurb) return;
    if (ids.length > 1) {
      const young = DATA.ageGroups[ids[0]];
      const youngName = young.label ? `${young.range} ${young.label}` : young.range;
      blurb.textContent = `${P.comboLabel(state.ageGroup)}. Technique and games use the ${youngName} level.`;
    } else {
      const group = DATA.ageGroups[ids[0]] || DATA.ageGroups.mite;
      blurb.textContent = group.focus;
    }
  }

  function applyAgeSelection() {
    state.preset = "grace";
    state.themeOffset = 0;
    state.themeSkip = 0;
    if ($("themeLock")) $("themeLock").value = "";
    const key = state.ageGroup;
    const young = DATA.ageGroups[P.youngestAge(key)] || DATA.ageGroups.mite;
    const youngName = young.label ? `${young.range} ${young.label}` : young.range;
    $("ages").value = P.isCombo(key) ? P.comboLabel(key) : ageLabel(young.id);
    if ($("title").value === "FIRST BJJ CLASS") $("title").value = "GRACE BJJ KIDS";
    fillThemeLock();
    writeClassCounts();
    buildPlan({ mode: "grace" });
    renderHome();
    toast(P.isCombo(key) ? P.comboLabel(key) : `${youngName}. ${young.pace}`);
  }

  function setAgeGroup(id, rebuild) {
    const key = P.normalizeAgeKey(id);
    if (state.loadedPlanAge && P.normalizeAgeKey(state.loadedPlanAge) !== key) state.loadedPlanAge = "";
    state.ageGroup = key === "toddler" ? "mite" : key;
    syncAgeButtons();
    fillThemeLock();
    if (rebuild) applyAgeSelection();
  }

  function toggleAgeGroup(id) {
    if (!DATA.ageGroups[id]) return;
    const ids = P.parseAgeKey(state.ageGroup);
    const next = ids.includes(id) ? ids.filter((item) => item !== id) : ids.concat(id);
    if (!next.length) return;
    const key = P.ageKey(next);
    if (state.loadedPlanAge && P.normalizeAgeKey(state.loadedPlanAge) !== key) state.loadedPlanAge = "";
    state.ageGroup = key;
    syncAgeButtons();
    applyAgeSelection();
  }

  function defaultReps(activity) {
    const n = Number(activity?.reps);
    return Number.isFinite(n) && n >= 1 ? Math.min(20, Math.round(n)) : 1;
  }

  function repsOf(activity) {
    if (!activity) return 1;
    if (state.reps[activity.id] != null) {
      const n = Number(state.reps[activity.id]);
      if (Number.isFinite(n) && n >= 1) return Math.min(20, Math.round(n));
    }
    return defaultReps(activity);
  }

  function displayName(item) {
    const name = fill(item.name || "", item);
    const n = Number(item.reps) || repsOf(item);
    return n > 1 ? `${name} x${n}` : name;
  }

  function allActivities() {
    const builtin = DATA.activities.map((activity) => ({
      ...activity,
      builtin: true,
      reps: defaultReps(activity),
    }));
    return builtin.concat(
      state.custom.map((activity) => ({ ...activity, builtin: false, reps: defaultReps(activity) }))
    );
  }

  function ageAllows(activity, ageGroup) {
    if (!ageGroup) return true;
    const ages = P.canonicalTechniqueAges(activity && activity.ages);
    if (!ages.length) return true;
    return ages.includes(ageGroup);
  }

  function lessonThemes(item) {
    const ids = [];
    if (!item || typeof item !== "object") return ids;
    if (item.theme) ids.push(item.theme);
    (Array.isArray(item.themes) ? item.themes : []).forEach((id) => {
      if (id && !ids.includes(id)) ids.push(id);
    });
    return ids;
  }

  function lessonInTheme(item, themeId) {
    if (!themeId) return true;
    return lessonThemes(item).includes(themeId);
  }

  function pool(category, ageGroup) {
    return allActivities().filter(
      (activity) =>
        activity.category === category &&
        !state.disabled.includes(activity.id) &&
        ageAllows(activity, ageGroup)
    );
  }

  function withCurrentReps(activity, ageGroup) {
    const catalogReps = defaultReps(activity);
    const stored = repsOf(activity);
    const reps =
      activity.category === "warmup" || activity.category === "base"
        ? P.pacedReps(stored, ageGroup)
        : stored;
    const catalogMinutes = Number(activity.duration) || 2;
    return {
      ...activity,
      catalogMinutes,
      catalogReps,
      baseReps: stored,
      reps,
      prefMinutes: P.prefMinutes(catalogMinutes, catalogReps, reps),
    };
  }

  function pick(category, count, ageGroup, opts = {}) {
    const keepIds = opts.keep || [];
    const exclude = new Set(opts.exclude || []);
    const prefer = opts.prefer || [];
    const items = pool(category, ageGroup).filter((activity) => !exclude.has(activity.id));
    const byId = Object.fromEntries(items.map((activity) => [activity.id, activity]));
    const chosen = [];
    const used = new Set();
    const take = (id) => {
      if (byId[id] && !used.has(id) && chosen.length < count) {
        chosen.push(withCurrentReps(byId[id], ageGroup));
        used.add(id);
      }
    };
    keepIds.forEach(take);
    prefer.forEach(take);
    state.pinned.forEach(take);
    const rest = items.filter((activity) => !used.has(activity.id));
    shuffle(rest);
    while (chosen.length < count && rest.length) chosen.push(withCurrentReps(rest.shift(), ageGroup));
    return chosen;
  }

  function baseItems(ageGroup, keepIds) {
    const items = pool("base", ageGroup);
    const byId = Object.fromEntries(items.map((activity) => [activity.id, activity]));
    if (keepIds) {
      return keepIds.filter((id) => byId[id]).map((id) => withCurrentReps(byId[id], ageGroup));
    }
    const chosen = [];
    P.BASE_ORDER.forEach((id) => {
      if (byId[id]) chosen.push(withCurrentReps(byId[id], ageGroup));
    });
    items.forEach((activity) => {
      if (!chosen.some((item) => item.id === activity.id)) chosen.push(withCurrentReps(activity, ageGroup));
    });
    return chosen;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function prayerItems() {
    const src = DATA.openingPrayer;
    if (!src || typeof src !== "object") return [];
    return [
      {
        ...src,
        catalogMinutes: 2,
        catalogReps: 1,
        reps: 1,
        prefMinutes: 2,
      },
    ];
  }

  function openingItems(settings) {
    const toddler = settings.preset === "toddler";
    const src = toddler
      ? settings.firstClass
        ? DATA.firstClassOpening
        : DATA.regularOpening
      : settings.firstClass
        ? DATA.graceFirstOpening
        : DATA.graceOpening;
    return (Array.isArray(src) ? src : []).map((item) => ({
      ...item,
      catalogMinutes: item.weight || 3,
      catalogReps: 1,
      reps: 1,
      prefMinutes: item.weight || 3,
    }));
  }

  function prefSum(items) {
    return items.reduce(
      (total, item) => total + Math.max(30, Math.round((Number(item.prefMinutes) || 2) * 60)),
      0
    );
  }

  function sectionParts(content, settings) {
    content = content || {};
    settings = settings || {};
    const warmup = Array.isArray(content.warmup) ? content.warmup : [];
    const base = Array.isArray(content.base) ? content.base : [];
    const lesson = Array.isArray(content.lesson) ? content.lesson : [];
    const games = Array.isArray(content.games) ? content.games : [];
    const waterSec = Math.round(P.clampNum(settings.waterMin, 0, 10, 1) * 60);
    const parts = [{ id: "opening", flex: false, seconds: Math.round(settings.openingMin * 60) }];
    const grace = content.mode === "grace";
    const wantWater1 = warmup.length > 0 && waterSec > 0;
    const wantWater2 =
      waterSec > 0 &&
      (grace
        ? lesson.length + base.length > 0 && (games.length > 0 || content.sparring)
        : lesson.length > 0 && games.length > 0);
    if (warmup.length) {
      parts.push(
        grace
          ? { id: "warmup", flex: false, seconds: 5 * 60 }
          : { id: "warmup", flex: true, weight: prefSum(warmup) }
      );
    }
    if (wantWater1) parts.push({ id: "water1", flex: false, seconds: waterSec });
    if (grace && base.length) parts.push({ id: "base", flex: true, weight: prefSum(base) });
    if (lesson.length) parts.push({ id: "lesson", flex: true, weight: prefSum(lesson) });
    if (wantWater2) parts.push({ id: "water2", flex: false, seconds: waterSec });
    if (games.length) {
      parts.push(
        grace
          ? { id: "games", flex: false, seconds: 5 * 60 }
          : { id: "games", flex: true, weight: prefSum(games) }
      );
    }
    if (content.sparring) parts.push({ id: "sparring", flex: true, weight: 6 * 60 });
    parts.push({ id: "finish", flex: false, seconds: Math.round(settings.finishMin * 60) });
    return parts;
  }

  function stampItems(items, start, budget, startMinutes) {
    return P.stampItemClocks(items, start, budget, startMinutes);
  }

  function gameMeta(games, mode) {
    if (mode === "grace") return { title: "Game", note: DATA.playNote };
    const coneish = games.length && games.every((game) => /donut|cone|shark|treasure|superhero save/i.test(game.name));
    return {
      title: coneish ? "Cone games" : "Games",
      note: games.some((game) => /donut|cone/i.test(game.name)) ? "Scatter 8–10 small cones." : "",
    };
  }

function assembleGrace(content, settings) {
  settings = settings || {};
  content = content || {};
  const total = Math.round(P.clampNum(settings.totalMin, 15, 120, 45) * 60);
  const startMinutes = P.parseStartMinutes(settings.startTime);
  const sec = (min) => Math.max(0, Math.round(Number(min) * 60));
  const opening = Array.isArray(content.opening) ? content.opening : [];
  const warmup = Array.isArray(content.warmup) ? content.warmup : [];
  const base = Array.isArray(content.base) ? content.base : [];
  const lesson = Array.isArray(content.lesson) ? content.lesson : [];
  const games = Array.isArray(content.games) ? content.games : [];
  const prayer = prayerItems();
  const requestedBase = {
    prayer: prayer.length ? Number(P.PRAYER_SECONDS) || 120 : 0,
    opening: opening.length ? sec(settings.openingMin) : 0,
    warmup: warmup.length ? sec(settings.warmupMin) : 0,
    base: base.length ? sec(settings.baseMin) : 0,
    lesson: lesson.length ? sec(settings.lessonMin) : 0,
    water: sec(settings.waterMin),
    sparring: sec(settings.sparringMin),
    game: games.length ? sec(settings.gameMin) : 0,
    finish: sec(settings.finishMin),
  };
  const requested =
    typeof P.applySparringTime === "function"
      ? P.applySparringTime(requestedBase, !!content.sparring)
      : requestedBase;
  const covered = typeof P.coverOpeningPrayer === "function" ? P.coverOpeningPrayer(requested, total) : requested;
  const fit = P.fitClassTimes(covered, total);
  const byId = { ...fit.seconds };
  if (prayer.length && byId.prayer == null) byId.prayer = Number(P.PRAYER_SECONDS) || 120;
  if (!lesson.length && byId.lesson) {
    byId.game += byId.lesson;
    byId.lesson = 0;
  }
  let cursor = 0;
  const plan = {
    mode: "grace",
    settings: { ...settings, preset: "grace" },
    startMinutes,
    squeezed: fit.squeezed,
    headerTitle: "Grace BJJ Kids Lesson Plan",
    theme: content.theme || null,
    sessionId: content.sessionId || uid(),
    liveSparring: !!content.liveSparring,
  };
  const placeItems = (id, items, extra, budgetKey) => {
    const dur = byId[budgetKey || id] || 0;
    if (!dur || !items || !items.length) return;
    plan[id] = {
      start: cursor,
      duration: dur,
      when: P.clockRange(startMinutes, cursor, dur),
      items: stampItems(items, cursor, dur, startMinutes),
      ...extra,
    };
    cursor += dur;
  };
  const placeMark = (id, extra) => {
    const dur = byId[id] || 0;
    if (!dur) return;
    plan[id] = {
      start: cursor,
      duration: dur,
      when: P.clockRange(startMinutes, cursor, dur),
      ...extra,
    };
    cursor += dur;
  };
  placeItems("prayer", prayer);
  placeItems("opening", opening);
  placeItems("warmup", warmup);
  placeItems("base", base);
  placeItems("lesson", lesson);
  placeMark("water");
  placeMark("sparring");
  placeItems("games", games, gameMeta(games, "grace"), "game");
  placeMark("finish");
  if (cursor !== total && plan.lesson) {
    const extra = total - cursor;
    plan.lesson.duration += extra;
    plan.lesson.when = P.clockRange(startMinutes, plan.lesson.start, plan.lesson.duration);
    plan.lesson.items = stampItems(lesson, plan.lesson.start, plan.lesson.duration, startMinutes);
    cursor = plan.lesson.start + plan.lesson.duration;
    ["water", "sparring", "games", "finish"].forEach((id) => {
      if (!plan[id]) return;
      const dur = plan[id].duration;
      plan[id].start = cursor;
      plan[id].when = P.clockRange(startMinutes, cursor, dur);
      if (plan[id].items) plan[id].items = stampItems(plan[id].items, cursor, dur, startMinutes);
      cursor += dur;
    });
  }
  plan.end = cursor;
  return plan;
}

function assemble(content, settings) {
  if (content.mode === "grace") return assembleGrace(content, settings);
  const total = Math.round(P.clampNum(settings.totalMin, 15, 120, 45) * 60);
    const startMinutes = P.parseStartMinutes(settings.startTime);
    const allocated = P.allocateParts(sectionParts(content, settings), total);
    const byId = {};
    allocated.ids.forEach((id, index) => {
      byId[id] = allocated.seconds[index];
    });
    if (typeof P.fundOpeningPrayer === "function") {
      const funded = P.fundOpeningPrayer(byId);
      Object.keys(byId).forEach((key) => {
        delete byId[key];
      });
      Object.assign(byId, funded);
    } else if (prayerItems().length) {
      byId.prayer = Number(P.PRAYER_SECONDS) || 120;
    }
    let cursor = 0;
    const plan = {
      mode: content.mode,
      settings: { ...settings, preset: content.mode },
      startMinutes,
      squeezed: allocated.squeezed,
      headerTitle:
        content.mode === "toddler"
          ? settings.firstClass
            ? "First Class Lesson Plan"
            : "Toddler Class Lesson Plan"
          : "Grace BJJ Kids Lesson Plan",
    };
    const placeItems = (id, items, extra) => {
      const dur = byId[id] || 0;
      if (!dur || !items || !items.length) return;
      plan[id] = {
        start: cursor,
        duration: dur,
        when: P.clockRange(startMinutes, cursor, dur),
        items: stampItems(items, cursor, dur, startMinutes),
        ...extra,
      };
      cursor += dur;
    };
    const placeMark = (id, extra) => {
      const dur = byId[id] || 0;
      if (!dur) return;
      plan[id] = {
        start: cursor,
        duration: dur,
        when: P.clockRange(startMinutes, cursor, dur),
        ...extra,
      };
      cursor += dur;
    };
    placeItems("prayer", prayerItems());
    placeItems("opening", content.opening);
    placeItems("warmup", content.warmup);
    placeMark("water1");
    if (content.mode === "grace") placeItems("base", content.base);
    placeItems("lesson", content.lesson);
    placeMark("water2");
    placeItems("games", content.games, gameMeta(content.games, content.mode));
    if (content.sparring) placeMark("sparring");
    placeMark("finish");
    if (cursor !== total && plan.finish) {
      const next = plan.finish.duration + (total - cursor);
      if (next >= 0) {
        plan.finish.duration = next;
        plan.finish.when = P.clockRange(startMinutes, plan.finish.start, plan.finish.duration);
        cursor = total;
      }
    }
    plan.end = cursor;
    return plan;
  }

function liveSparring(settings, mode) {
  if (mode !== "grace") return false;
  const key = settings.ageGroup;
  const ratio = P.ratioStatus(settings.kidCount, settings.adultCount);
  if (!ratio.ok) return false;
  return state.roster.some((kid) => P.kidCanSpar(kid, key, true));
}

function themesForAge(age) {
    return (DATA.themes || []).filter((theme) => pool("lesson", age).some((item) => lessonInTheme(item, theme.id)));
}

function fillThemeLock() {
  const select = $("themeLock");
  if (!select) return;
  const current = state.pendingTheme || select.value;
  state.pendingTheme = "";
  const themes = themesForAge(curriculumAge(state.ageGroup));
  select.innerHTML = [`<option value="">Auto — least recently taught</option>`]
    .concat(themes.map((theme) => `<option value="${esc(theme.id)}">${esc(theme.label)}</option>`))
    .join("");
  if ([...select.options].some((option) => option.value === current)) select.value = current;
  const formSelect = $("actTheme");
  if (formSelect) {
    const keep = formSelect.value;
    formSelect.innerHTML =
      `<option value="">None</option>` +
      (DATA.themes || []).map((theme) => `<option value="${esc(theme.id)}">${esc(theme.label)}</option>`).join("");
    if ([...formSelect.options].some((option) => option.value === keep)) formSelect.value = keep;
  }
}

function pickGraceLessons(age, count) {
  const choice = P.chooseTheme(
    themesForAge(age),
    state.progress.classes,
    age,
    $("themeLock") ? $("themeLock").value : "",
    state.themeSkip
  );
  if (!choice) return { items: [], theme: null };
  const themed = pool("lesson", age)
    .filter((item) => lessonInTheme(item, choice.id))
    .sort((a, b) => (Number(a.order) || 50) - (Number(b.order) || 50) || a.name.localeCompare(b.name));
  const already = new Set();
  state.progress.classes.forEach((entry) => {
    if (!entry.taught || !P.ageKeyIncludes(entry.ageGroup, age) || entry.theme !== choice.id) return;
    (entry.techniques || []).forEach((tech) => {
      if (!tech || tech.skipped) return;
      already.add(tech.id);
    });
  });
  const resume = themed.length ? already.size % themed.length : 0;
  const seq = P.takeSequence(themed, count, resume + state.themeOffset);
  const pinned = state.pinned
    .map((id) => pool("lesson", age).find((item) => item.id === id))
    .filter((item) => item && (!lessonThemes(item).length || lessonInTheme(item, choice.id)));
  const items = [];
  const used = new Set();
  pinned.forEach((item) => {
    items.push(withCurrentReps(item, age));
    used.add(item.id);
  });
  seq.forEach((item) => {
    if (used.has(item.id) || items.length >= count) return;
    items.push(withCurrentReps(item, age));
    used.add(item.id);
  });
  return { items, theme: choice };
}

function themeGamePrefer(themeId, age) {
  const themed = pool("game", age)
    .filter((item) => (item.themes || []).includes(themeId))
    .map((item) => item.id);
  return themed.concat(P.STANDARD_PLAY.filter((id) => !themed.includes(id)));
}

  function cleanItem(item) {
    if (!item || typeof item !== "object") return null;
    const catalogMinutes = Number(item.catalogMinutes) || Number(item.prefMinutes) || 2;
    const catalogReps = Math.max(1, Number(item.catalogReps) || 1);
    const reps = Math.max(1, Math.min(20, Number(item.reps) || catalogReps));
    return {
      ...item,
      catalogMinutes,
      catalogReps,
      reps,
      prefMinutes: P.prefMinutes(catalogMinutes, catalogReps, reps),
      ageOverride: !!item.ageOverride,
    };
  }

  function cleanItems(items) {
    return (Array.isArray(items) ? items : []).map(cleanItem).filter(Boolean);
  }

  function overrideCarryCount(key) {
    const previous = state.plan && state.plan[key] && state.plan[key].items;
    return (Array.isArray(previous) ? previous : []).filter((item) => item && item.ageOverride && item.id != null).length;
  }

  function carryAgeOverrides(picked, key, age) {
    const previous = state.plan && state.plan[key] && state.plan[key].items;
    const expected = key === "games" ? "game" : key;
    return P.keepAgeOverrides(picked, previous)
      .filter((item) => item && !state.disabled.includes(item.id))
      .map((item) => {
        if (!item.ageOverride) return item;
        const activity = findActivity(item.id);
        if (!activity || activity.category !== expected) return { ...item, ageOverride: true };
        return { ...withCurrentReps(activity, age), ageOverride: !ageAllows(activity, age) };
      });
  }

  function sparringAge(mode) {
    if (mode === "toddler") return "toddler";
    return P.normalizeAgeKey(state.ageGroup);
  }

  function rosterForSparring(age) {
    const key = P.normalizeAgeKey(age);
    if (key === "toddler") {
      return state.roster.filter((kid) => {
        const n = Number(kid.age);
        return n >= 3 && n <= 5;
      });
    }
    const ids = P.parseAgeKey(key);
    return state.roster.filter((kid) => {
      const group = groupForAge(kid.age);
      return !!(group && ids.includes(group.id));
    });
  }

  function kidsForSparring(age) {
    const date = ($("date") && $("date").value) || "";
    const entry = date ? classFor(date, age) : null;
    const attended = entry && Array.isArray(entry.attended) ? entry.attended : [];
    if (attended.length) {
      return attended.map((id) => state.roster.find((kid) => kid && kid.id === id)).filter(Boolean);
    }
    return rosterForSparring(age);
  }

  function takeSparring(mode) {
    const age = sparringAge(mode);
    if (typeof P.resolveSparring !== "function") return { enabled: true, choice: "default", reason: "" };
    return P.resolveSparring(state.plan, age, kidsForSparring(age));
  }

  function stampSparring(plan, spar) {
    if (!plan || !spar) return;
    plan.sparringEnabled = !!spar.enabled;
    plan.sparringChoice = spar.choice === "manual" ? "manual" : "default";
    plan.sparringReason = spar.reason || "";
  }

function buildPlan(opts = {}) {
  const mode = opts.mode || state.preset || "grace";
  state.preset = mode;
  const settings = readSettings();
  settings.preset = mode;
  const age = curriculumAge(settings.ageGroup, mode);
  const keep = opts.keep || {};
  const exclude = opts.exclude || {};
  const prefer = opts.prefer || {};
  const warmupPrefer =
    prefer.warmup !== undefined ? prefer.warmup : mode === "grace" && !keep.warmup ? P.STANDARD_WARMUP : [];
  let lesson = [];
  let theme = null;
  const lessonPick = Math.max(0, settings.lessonCount - overrideCarryCount("lesson"));
  if (lessonPick > 0) {
    if (mode === "grace" && !keep.lesson) {
      const picked = pickGraceLessons(age, lessonPick);
      lesson = picked.items;
      theme = picked.theme;
    } else {
      lesson = pick("lesson", lessonPick, age, {
        keep: keep.lesson,
        exclude: exclude.lesson,
        prefer: prefer.lesson || [],
      });
      theme = opts.keepSession ? state.plan?.theme || null : null;
    }
  } else if (overrideCarryCount("lesson") > 0) {
    theme = state.plan?.theme || null;
  }
  const gamePrefer =
    prefer.game !== undefined
      ? prefer.game
      : mode === "grace" && !keep.game
        ? themeGamePrefer(theme && theme.id, age)
        : [];
  const warmupPick = Math.max(0, settings.warmupCount - overrideCarryCount("warmup"));
  const gamePick = Math.max(0, settings.gameCount - overrideCarryCount("games"));
  const content = {
    mode,
    opening: openingItems(settings),
    warmup: carryAgeOverrides(
      warmupPick > 0
        ? pick("warmup", warmupPick, age, {
            keep: keep.warmup,
            exclude: exclude.warmup,
            prefer: warmupPrefer,
          })
        : [],
      "warmup",
      age
    ),
    base: carryAgeOverrides(mode === "grace" ? baseItems(age, keep.base) : [], "base", age),
    lesson: carryAgeOverrides(lesson, "lesson", age),
    games: carryAgeOverrides(
      gamePick > 0
        ? pick("game", gamePick, age, {
            keep: keep.game,
            exclude: exclude.game,
            prefer: gamePrefer,
          })
        : [],
      "games",
      age
    ),
    sparring: false,
    liveSparring: liveSparring(settings, mode),
    theme,
    sessionId: opts.keepSession && state.plan?.sessionId ? state.plan.sessionId : uid(),
  };
  const spar = takeSparring(mode);
  content.sparring = spar.enabled;
  state.plan = assemble(content, settings);
  stampSparring(state.plan, spar);
  $("warmupCount").value = String(content.warmup.length);
  $("lessonCount").value = String(content.lesson.length);
  $("gameCount").value = String(content.games.length);
  save();
  renderPlan();
  updateMeta();
}

  function retimePlan() {
    if (!state.plan) return;
    const settings = readSettings();
    const mode = state.plan.mode === "toddler" ? "toddler" : "grace";
    settings.preset = mode;
    state.preset = mode;
    const content = {
      mode,
      opening: cleanItems(state.plan.opening?.items || openingItems(settings)),
      warmup: cleanItems(state.plan.warmup?.items),
      base: cleanItems(state.plan.base?.items),
      lesson: cleanItems(state.plan.lesson?.items),
      games: cleanItems(state.plan.games?.items),
      sparring: false,
      liveSparring: liveSparring(settings, mode),
      theme: state.plan.theme || null,
      sessionId: state.plan.sessionId || uid(),
    };
    const spar = takeSparring(mode);
    content.sparring = spar.enabled;
    state.plan = assemble(content, settings);
    stampSparring(state.plan, spar);
    save();
    renderPlan();
    updateMeta();
  }

  function resizeSection(section, count) {
    if (!state.plan) {
      updateTimeSum();
      save();
      return;
    }
    const key = section === "game" ? "games" : section;
    const cat = section === "game" ? "game" : section;
    const age = curriculumAge(readSettings().ageGroup, state.plan.mode);
    const current = cleanItems(state.plan[key]?.items);
    let next = current;
    if (count < current.length) next = current.slice(0, count);
    else if (count > current.length) {
      if (cat === "lesson" && state.plan.mode === "grace" && state.plan.theme) {
        const more = pool("lesson", age)
          .filter((item) => lessonInTheme(item, state.plan.theme.id) && !current.some((have) => have.id === item.id))
          .sort((a, b) => (Number(a.order) || 50) - (Number(b.order) || 50));
        next = current.concat(more.slice(0, count - current.length).map((item) => withCurrentReps(item, age)));
      } else {
        next = current.concat(
          pick(cat, count - current.length, age, {
            exclude: current.map((item) => item.id),
            prefer: [],
          })
        );
      }
    }
    if (next.length !== count) {
      toast(`The ${catLabel(cat).toLowerCase()} pool has ${next.length}.`);
    }
    const inputId = section === "game" ? "gameCount" : section === "lesson" ? "lessonCount" : "warmupCount";
    $(inputId).value = String(next.length);
    if (next.length) state.plan[key] = { ...(state.plan[key] || {}), items: next };
    else delete state.plan[key];
    retimePlan();
  }

  function setSectionItems(section, ids, opts = {}) {
    if (!state.plan) return;
    const key = blockKey(section);
    const cat = key === "games" ? "game" : key;
    const age = curriculumAge(state.plan.settings.ageGroup, state.plan.mode);
    const current = cleanItems(state.plan[key]?.items);
    const have = new Map(current.map((item) => [item.id, item]));
    const overrideId = opts.overrideId != null ? String(opts.overrideId) : "";
    const next = [];
    ids.forEach((id) => {
      if (have.has(id)) {
        next.push(have.get(id));
        return;
      }
      const activity = findActivity(id);
      if (!activity || activity.category !== cat) return;
      if (state.disabled.includes(id)) return;
      const allowed = ageAllows(activity, age);
      if (!allowed && String(id) !== overrideId) return;
      const item = withCurrentReps(activity, age);
      if (!allowed) item.ageOverride = true;
      next.push(item);
    });
    if (next.length) state.plan[key] = { ...(state.plan[key] || {}), items: next };
    else delete state.plan[key];
    const inputId = section === "game" ? "gameCount" : section === "lesson" ? "lessonCount" : section === "warmup" ? "warmupCount" : "";
    if (inputId && $(inputId)) $(inputId).value = String(next.length);
    retimePlan();
  }

  function sayHtml(value, extra) {
    return asList(value)
      .filter(Boolean)
      .map((line) => `<p class="say">“${esc(fill(line, extra))}”</p>`)
      .join("");
  }

  function extraHtml(text, extra) {
    if (!text) return "";
    return `<p class="extra">${esc(fill(text, extra)).replaceAll("\n", "<br>")}</p>`;
  }

  function howHtml(text, extra) {
    if (!text) return "";
    return `<p>${esc(fill(text, extra)).replaceAll("\n", "<br>")}</p>`;
  }

  function repsCtrl(item, section) {
    if (!item?.id || section === "opening" || section === "prayer") return "";
    const n = Number(item.reps) || 1;
    const id = esc(item.id);
    const sec = esc(section);
    return `<span class="reps-ctrl" title="How many">
      <button type="button" data-reps="-1" data-id="${id}" data-section="${sec}">−</button>
      <span>x${n}</span>
      <button type="button" data-reps="1" data-id="${id}" data-section="${sec}">+</button>
    </span>`;
  }

  function shuffleBtn(section, id) {
    if (!state.showItemShuffle || !id || section === "prayer") return "";
    return `<button class="reroll" type="button" data-swap="${esc(section)}" data-id="${esc(id)}">shuffle</button>`;
  }

  function lineupHtml() {
    const ordered = P.sortByRank(state.roster);
    if (!ordered.length) return "<p>Highest belt in front. Add the roster to print the order.</p>";
    return `<ol class="lineup">${ordered
      .map((kid) => {
        const stripes = P.clampInt(kid.stripes, 0, 4, 0);
        const stripeText = stripes === 0 ? "no stripes" : `${stripes} stripe${stripes === 1 ? "" : "s"}`;
        return `<li><strong>${esc(kid.name)}</strong> — ${esc(P.beltLabel(kid.belt))}, ${stripeText}, age ${esc(kid.age)}</li>`;
      })
      .join("")}</ol>`;
  }

function techniqueHtml(item) {
  const steps = Array.isArray(item.steps) ? item.steps.filter(Boolean) : [];
  if (!item.position && !steps.length && !item.drill && !item.safety) return "";
  return (
    (item.position ? `<p class="position">From ${esc(item.position)}.</p>` : "") +
    (steps.length ? `<ol class="steps">${steps.map((step) => `<li>${esc(fill(step, item))}</li>`).join("")}</ol>` : "") +
    (item.drill ? `<p class="drill">${esc(fill(item.drill, item))}</p>` : "") +
    (item.safety ? `<p class="safety">${esc(fill(item.safety, item))}</p>` : "")
  );
}

function bodyHtml(item) {
  if (item.parts) {
    return item.parts
      .map((part) => (part.say != null ? sayHtml(part.say, item) : howHtml(part.p, item)))
      .join("");
  }
  const steps = Array.isArray(item.steps) && item.steps.length;
  return (
    (steps ? "" : howHtml(item.how, item)) +
    techniqueHtml(item) +
    (steps ? "" : sayHtml(item.say, item)) +
    extraHtml(item.extra, item) +
    howHtml(item.after, item) +
    sayHtml(item.sayAfter, item) +
    (item.lineup ? lineupHtml() : "")
  );
}

  const PICK = {
    warmup: { cat: "warmup", search: "Search warmups", clear: "Clear warmup search" },
    base: { cat: "base", search: "Search base movements", clear: "Clear base search" },
    lesson: { cat: "lesson", search: "Search techniques", clear: "Clear technique search" },
    game: { cat: "game", search: "Search games", clear: "Clear game search" },
    sparring: { cat: "", search: "Search sparring", clear: "Clear sparring search" },
  };

  function planQuery(section) {
    return state.planQuery[section] || "";
  }

  function countMark(n) {
    const count = Math.max(0, Number(n) || 0);
    return `<span class="in-plan-count no-print">${count} in plan</span>`;
  }

  function searchField(section) {
    const meta = PICK[section];
    const value = planQuery(section);
    return `<div class="plan-search no-print">
      <input id="planSearch-${esc(section)}" type="search" data-plan-search="${esc(section)}" aria-label="${esc(meta.search)}" placeholder="${esc(meta.search)}" value="${esc(value)}" />
      <button type="button" class="plan-clear" data-plan-clear="${esc(section)}" aria-label="${esc(meta.clear)}"${value.trim() ? "" : " disabled"}>Clear</button>
    </div>`;
  }

  function planToggleButton(section, id, name, inPlan) {
    const verb = inPlan ? "Remove from plan" : "Add to plan";
    return `<button type="button" class="plan-toggle no-print${inPlan ? " is-on" : ""}" data-plan-toggle="${esc(section)}" data-id="${esc(id)}" aria-pressed="${inPlan ? "true" : "false"}" aria-label="${esc(verb)}: ${esc(name || "item")}">${verb}</button>`;
  }

  function libraryFor(cat) {
    const age = state.plan ? curriculumAge(state.plan.settings.ageGroup, state.plan.mode) : curriculumAge(state.ageGroup, state.preset);
    const key = blockKey(cat);
    const inIds = new Set((state.plan?.[key]?.items || []).map((item) => item && item.id).filter(Boolean));
    return allActivities().filter((activity) => {
      if (activity.category !== cat) return false;
      if (inIds.has(activity.id)) return true;
      return !state.disabled.includes(activity.id) && ageAllows(activity, age);
    });
  }

  function libraryOutOfAge(cat) {
    const age = state.plan ? curriculumAge(state.plan.settings.ageGroup, state.plan.mode) : curriculumAge(state.ageGroup, state.preset);
    const key = blockKey(cat);
    const inIds = new Set((state.plan?.[key]?.items || []).map((item) => item && item.id).filter(Boolean));
    return allActivities().filter((activity) => {
      if (activity.category !== cat) return false;
      if (inIds.has(activity.id) || state.disabled.includes(activity.id)) return false;
      return !ageAllows(activity, age);
    });
  }

  function sectionGroups(section, query) {
    const cat = PICK[section].cat;
    const key = blockKey(section);
    const ids = (state.plan?.[key]?.items || []).map((item) => item && item.id).filter(Boolean);
    return P.ageOverrideGroups(libraryFor(cat), libraryOutOfAge(cat), ids, query);
  }

  function byPlanName(a, b) {
    return String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
  }

  function blurbOf(activity) {
    const raw = activity.how || (Array.isArray(activity.say) ? activity.say[0] : activity.say) || activity.extra || "";
    return fill(String(raw).split("\n")[0], { ...activity, reps: repsOf(activity) });
  }

  function pickerRest(section) {
    const cat = PICK[section].cat;
    if (!cat) return "";
    const groups = sectionGroups(section, planQuery(section));
    const inAge = groups.rest
      .slice()
      .sort(byPlanName)
      .map((activity) => {
        return `<article class="pick-row">
          <div class="pick-copy">
            <strong>${esc(activity.name || "")}${skippedFlagHtml(section, activity.id)}</strong>
            <p>${esc(blurbOf(activity))}</p>
          </div>
          ${planToggleButton(section, activity.id, activity.name, false)}
        </article>`;
      });
    const outOfAge = groups.outOfAge
      .slice()
      .sort(byPlanName)
      .map((activity) => {
        const name = activity.name || "item";
        return `<article class="pick-row is-out-of-age">
          <div class="pick-copy">
            <strong>${esc(activity.name || "")}${skippedFlagHtml(section, activity.id)}</strong>
            <p>${esc(blurbOf(activity))}</p>
            <p class="age-limit">${esc(P.ageLimitLabel(activity.ages))}</p>
          </div>
          <button type="button" class="danger plan-override no-print" data-plan-override="${esc(section)}" data-id="${esc(activity.id)}" aria-label="Override age limit and add ${esc(name)} to plan">Override</button>
        </article>`;
      });
    return `<div class="plan-rest no-print">${inAge.concat(outOfAge).join("")}</div>`;
  }

  function pickerEmpty(section) {
    const query = planQuery(section).trim();
    if (!query) return "";
    if (section === "sparring") {
      const on = state.plan && state.plan.sparring;
      const record = {
        name: "Sparring",
        how: DATA.sparring.how,
        tags: DATA.sparring.points,
      };
      if (on && P.matchesPlanQuery(record, query)) return "";
      return `<p class="pick-empty no-print">No matches</p>`;
    }
    const key = blockKey(section);
    const items = (state.plan?.[key]?.items || []).filter((item) => item && typeof item === "object");
    const shown = items.filter((item) => P.matchesPlanQuery(item, query)).length;
    const groups = sectionGroups(section, query);
    if (shown + groups.rest.length + groups.outOfAge.length > 0) return "";
    return `<p class="pick-empty no-print">No matches</p>`;
  }

  function builderShell(section, title) {
    if (section === "base" && state.plan && state.plan.mode !== "grace") return "";
    const key = blockKey(section);
    const n = (state.plan?.[key]?.items || []).length;
    return `<section class="block plan-build no-print" data-build="${esc(section)}">
      <h2 class="block-title">${esc(title)} ${countMark(n)}</h2>
      ${searchField(section)}
      ${pickerEmpty(section)}
      ${pickerRest(section)}
    </section>`;
  }

  function restorePlanFocus() {
    const focus = state.planFocus;
    state.planFocus = null;
    if (!focus) return;
    if (focus.kind === "search") {
      const el = document.getElementById(`planSearch-${focus.section}`);
      if (!el) return;
      el.focus();
      const pos = Number(focus.pos);
      if (Number.isFinite(pos)) {
        try { el.setSelectionRange(pos, pos); } catch (err) { /* search inputs can reject a range */ }
      }
      return;
    }
    if (focus.kind === "toggle") {
      const buttons = document.querySelectorAll("#plan [data-plan-toggle]");
      const el = [...buttons].find((btn) => btn.dataset.planToggle === focus.section && btn.dataset.id === focus.id);
      if (el) el.focus();
    }
    if (focus.kind === "reorder") {
      const handles = document.querySelectorAll("#plan .reorder-handle");
      const el = [...handles].find((btn) => btn.dataset.reorder === focus.section && btn.dataset.id === focus.id);
      if (el) el.focus();
    }
  }

  function reorderTools(item, section, index, count) {
    if (!item || item.id == null) return "";
    if (!["warmup", "base", "lesson", "game"].includes(section)) return "";
    if (!Number.isInteger(index) || !(count > 0)) return "";
    const name = fill(item.name || "", item) || "item";
    const upOff = index <= 0 ? " disabled" : "";
    const downOff = index >= count - 1 ? " disabled" : "";
    return `<div class="reorder-tools no-print">
      <button type="button" class="reorder-handle" data-reorder="${esc(section)}" data-id="${esc(item.id)}" aria-label="Reorder ${esc(name)}" aria-keyshortcuts="ArrowUp ArrowDown"><span aria-hidden="true">≡</span></button>
      <button type="button" class="reorder-step" data-move="up" data-reorder="${esc(section)}" data-id="${esc(item.id)}" aria-label="Move ${esc(name)} up"${upOff}>Move up</button>
      <button type="button" class="reorder-step" data-move="down" data-reorder="${esc(section)}" data-id="${esc(item.id)}" aria-label="Move ${esc(name)} down"${downOff}>Move down</button>
    </div>`;
  }

  function announceReorder(name, position, total) {
    const el = $("reorderStatus");
    if (!el) return;
    el.textContent = "";
    el.textContent = `${name} moved to position ${position} of ${total}`;
  }

  function applyReorder(section, fromId, toId, placement) {
    if (!state.plan || !P.REORDER_SECTIONS.includes(section)) return;
    const key = blockKey(section);
    const current = state.plan[key] && state.plan[key].items;
    if (!Array.isArray(current) || current.length < 2) return;
    const next = P.reorderSectionItems(section, current, fromId, toId, placement);
    const before = current.map((item) => String(item.id)).join("\n");
    const after = next.map((item) => String(item.id)).join("\n");
    if (before === after) return;
    state.plan[key] = { ...state.plan[key], items: next };
    const position = next.findIndex((item) => String(item.id) === String(fromId)) + 1;
    const moved = next[position - 1];
    const name = (moved && moved.name) || "Item";
    state.planFocus = { kind: "reorder", section, id: String(fromId) };
    retimePlan();
    announceReorder(name, position, next.length);
  }

  function applyReorderStep(section, id, dir) {
    const key = blockKey(section);
    const items = (state.plan?.[key]?.items || []).filter((item) => item && item.id != null);
    const index = items.findIndex((item) => String(item.id) === String(id));
    const target = index + dir;
    if (index < 0 || target < 0 || target >= items.length) return;
    applyReorder(section, id, items[target].id, dir < 0 ? "before" : "after");
  }

  function renderItem(item, section, index, count) {
    if (!item || typeof item !== "object") return "";
    const picker = !!PICK[section] && section !== "sparring";
    const hidden = picker && planQuery(section).trim() && !P.matchesPlanQuery(item, planQuery(section));
    const name = fill(item.name || "", item);
    const equip = item.equipment ? `<p>Equipment: ${esc(fill(item.equipment, item))}</p>` : "";
    return `
      <div class="item${hidden ? " is-search-hidden" : ""}" data-plan-section="${esc(section)}" data-id="${esc(item.id || "")}">
        ${reorderTools(item, section, index, count)}
        <h3 class="item-title">
          <span class="when">${esc(item.when || "")}</span>
          <strong class="name-live">${esc(name)}</strong>
          <strong class="name-print">${esc(displayName(item))}</strong>
          ${item.ageOverride ? `<span class="age-override">Age override</span>` : ""}
          ${skippedFlagHtml(section, item.id)}
          ${picker ? `<span class="in-plan-mark no-print">In plan</span>` : ""}
          ${repsCtrl(item, section)}
          ${shuffleBtn(section, item.id)}
        </h3>
        ${picker ? planToggleButton(section, item.id, name, true) : ""}
        ${bodyHtml(item)}
        ${equip}
      </div>`;
  }

  function staffRows(settings) {
    settings = settings || {};
    if (settings.preset === "toddler") {
      const rows = settings.firstClass ? DATA.staffFirst : DATA.staffRegular;
      return rows
        .map(
          (row) => `
        <tr>
          <td>${esc(fill(row.role))}</td>
          <td>${esc(fill(row.job))}</td>
        </tr>`
        )
        .join("");
    }
    const teacher = displayInstructor(settings);
    const namedAssistants = personNames(settings.assistants).map((name) => shownHelperLabel(name)).filter(Boolean);
    const assistants = namedAssistants.length
      ? namedAssistants
      : personNames(settings.helper).map((name) => shownHelperLabel(name)).filter(Boolean);
    const job =
      "Must be a two-stripe white belt or above. Help run drills, supervise sparring, and stay with a child who needs a break.";
    const rows = [
      {
        role: `Teacher ${teacher}`,
        job: "Head instructor. Must be a blue belt or above. Line the class up by rank, lead every drill, and praise by name.",
      },
    ];
    if (!assistants.length) rows.push({ role: "Assistant", job });
    assistants.forEach((name) => rows.push({ role: `Assistant ${name}`, job }));
    rows.push({
      role: "Parent",
      job: "Help with a loaner gi the first week. After that, stay at the edge unless the teacher asks. Kids ask the teacher before they leave for the bathroom.",
    });
    return rows
      .map(
        (row) => `
        <tr>
          <td>${esc(row.role)}</td>
          <td>${esc(row.job)}</td>
        </tr>`
      )
      .join("");
  }

  function rulesFor(plan) {
    if (plan.mode === "toddler") return DATA.rules.slice();
    const key = plan.settings.ageGroup;
    const rules = DATA.rulesCommon.concat(DATA.rulesSparring);
    if (P.isCombo(key)) rules.push(P.COMBO_SPARRING_SAFETY);
    return rules;
  }

  function comboNoteHtml(text) {
    if (!text) return "";
    return `<div class="combo-note">${esc(text)}</div>`;
  }

  function comboPlanNotes(plan) {
    if (!plan || plan.mode !== "grace" || !P.isCombo(plan.settings.ageGroup)) return { lesson: "", game: "" };
    const groups = P.parseAgeKey(plan.settings.ageGroup);
    const young = groups[0];
    const themeId = plan.theme && plan.theme.id;
    const lessons = allActivities().filter(
      (item) => item.category === "lesson" && lessonInTheme(item, themeId)
    );
    const games = allActivities().filter((item) => {
      if (item.category !== "game") return false;
      const themes = Array.isArray(item.themes) ? item.themes : [];
      return themeId ? themes.includes(themeId) : true;
    });
    return {
      lesson: P.olderVariationNote(young, groups, lessons),
      game: P.olderVariationNote(young, groups, games),
    };
  }

  function sparringToggle(plan) {
    const on = !!plan.sparringEnabled;
    const label = on ? "Remove sparring" : "Add sparring";
    const reason =
      !on && plan.sparringChoice !== "manual" && plan.sparringReason
        ? `<p class="hint sparring-reason">${esc(plan.sparringReason)}</p>`
        : "";
    return `<button type="button" class="ghost sparring-toggle no-print" data-sparring-toggle aria-pressed="${
      on ? "true" : "false"
    }">${esc(label)}</button>${reason}`;
  }

function sparringSection(plan) {
  const toggle = sparringToggle(plan);
  if (!plan.sparring) {
    return `<section class="block no-print"><h2 class="block-title">Sparring</h2>${toggle}</section>`;
  }
  const ratio = P.ratioStatus(plan.settings.kidCount, plan.settings.adultCount);
  const roster = P.sortByRank(state.roster);
  if (!plan.liveSparring) {
    const theme = plan.theme ? plan.theme.label : "the lesson";
    const line = `No one can spar yet. Only kids with at least one stripe spar, with enough adults. Use this block to drill ${theme} positions. Reset often and keep the same partners as the lesson.`;
    const copy = { name: "Positional drilling", how: line };
    const hidden = planQuery("sparring").trim() && !P.matchesPlanQuery(copy, planQuery("sparring"));
    return `
      <section class="block">
        <h2 class="block-title"><span class="when">${esc(plan.sparring.when)}</span> Positional drilling ${countMark(1)}</h2>
        ${toggle}
        ${searchField("sparring")}
        ${hidden ? `<p class="pick-empty no-print">No matches</p>` : ""}
        <div class="item${hidden ? " is-search-hidden" : ""}">
          <p>${esc(line)}</p>
        </div>
        ${comboNoteHtml(P.isCombo(plan.settings.ageGroup) ? P.COMBO_SPARRING_SAFETY : "")}
      </section>`;
  }
  const points = DATA.sparring.points.map((point) => `<li>${esc(point)}</li>`).join("");
  const who = roster
    .filter((kid) => P.kidFitsClass(kid.age, plan.settings.ageGroup))
    .map((kid) => {
      const ok = P.kidCanSpar(kid, plan.settings.ageGroup, ratio.ok);
      const stripes = P.clampInt(kid.stripes, 0, 4, 0);
      return `<li>${esc(kid.name)} — ${esc(P.beltLabel(kid.belt))}, ${stripes} stripe${stripes === 1 ? "" : "s"} — ${
        ok ? "sparring" : "no sparring yet"
      }</li>`;
    })
    .join("");
  const liveCopy = {
    name: "Sparring",
    how: DATA.sparring.how,
    tags: DATA.sparring.points.concat(roster.map((kid) => kid.name)),
  };
  const liveHidden = planQuery("sparring").trim() && !P.matchesPlanQuery(liveCopy, planQuery("sparring"));
    return `
    <section class="block">
      <h2 class="block-title"><span class="when">${esc(plan.sparring.when)}</span> Sparring ${countMark(1)}</h2>
      ${toggle}
      ${searchField("sparring")}
      ${liveHidden ? `<p class="pick-empty no-print">No matches</p>` : ""}
      <div class="item${liveHidden ? " is-search-hidden" : ""}">
        <p>${esc(DATA.sparring.how)}</p>
        <ul>${points}</ul>
        <ul>${who}</ul>
      </div>
      ${comboNoteHtml(P.isCombo(plan.settings.ageGroup) ? P.COMBO_SPARRING_SAFETY : "")}
    </section>`;
}

  function waterBlock(block, mode) {
    if (!block) return "";
    const say = mode === "grace" && DATA.water.sayGrace ? DATA.water.sayGrace : DATA.water.say;
    return `
      <section class="block">
        <h2 class="block-title"><span class="when">${esc(block.when)}</span> Water Break!</h2>
        <div class="item">
          <h3 class="item-title"><span class="when">${esc(block.when)}</span> <strong>${esc(DATA.water.name)}</strong></h3>
          ${howHtml(DATA.water.how)}
          ${sayHtml(say)}
        </div>
      </section>`;
  }

  function blockItems(block) {
    const items = block && Array.isArray(block.items) ? block.items : [];
    return items.filter((item) => item && typeof item === "object");
  }

  function renderPlan() {
    const plan = state.plan;
    if (!plan || !plan.settings) return;
    const s = plan.settings;
    const ratio = P.ratioStatus(s.kidCount, s.adultCount);
    const span = P.classSpan(plan.startMinutes, s.totalMin);
    const dateBit = s.date
      ? `  ·  ${new Date(`${s.date}T00:00:00`).toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
        })}`
      : "";
    const youngId = curriculumAge(s.ageGroup, plan.mode);
    const group = DATA.ageGroups[youngId];
    const notes = comboPlanNotes(plan);
    const kicker =
      plan.mode === "toddler"
        ? "Toddler intro"
        : P.isCombo(s.ageGroup)
          ? P.comboLabel(s.ageGroup)
          : group
            ? `${group.range} ${group.label}`
            : "Grace BJJ Kids";
    const paceNote =
      plan.mode === "toddler"
        ? DATA.ageNotes.toddler
        : DATA.ageNotes[youngId] || DATA.ageNotes.mite;
    $("plan").dataset.editing = state.showItemShuffle ? "true" : "false";
    $("plan").dataset.mode = plan.mode;
    $("plan").dataset.group = s.ageGroup || "";
    $("plan").dataset.end = String(plan.end || "");
    $("plan").innerHTML = `
      <div class="plan-running-header">
        <img class="plan-logo" src="${esc(LOGO)}" alt="Grace Jiu-Jitsu" />
        <span class="plan-kicker">Grace BJJ Kids · ${esc(kicker)}</span>
        <span class="right">Teacher ${esc(displayInstructor(s))}</span>
      </div>
      <h1 class="title">${esc(s.title)}</h1>
      <p class="class-meta">${esc(s.ages)}<span class="sep"></span>|<span class="sep"></span>${esc(
        String(s.totalMin)
      )} Minutes<span class="sep"></span>|<span class="sep"></span>${esc(
        String(s.kidCount)
      )} Kids${esc(dateBit)}<span class="sep"></span>|<span class="sep"></span>${esc(span)}</p>
      <p class="coaching">${esc(DATA.coaching)}</p>
      ${
        plan.mode === "toddler"
          ? `<p class="callout">Toddler intro preset, ages 3–5. Pick an age group, or press Generate, for a Grace BJJ Kids plan.</p>`
          : ""
      }
      ${
        plan.squeezed
          ? `<p class="callout warn">Times were shortened so this plan still ends at ${esc(
              P.formatClock(plan.startMinutes + s.totalMin)
            )}.</p>`
          : ""
      }
      ${ratio.ok ? "" : `<p class="callout warn no-print">${esc(ratio.text)}</p>`}

      <h2 class="section-name">Staff</h2>
      ${
        plan.mode === "grace"
          ? `<p class="req">${esc(DATA.staffRequirements.head)} ${esc(DATA.staffRequirements.assistant)}</p>`
          : ""
      }
      <table class="staff-table">
        <thead><tr><th>Role</th><th>Job</th></tr></thead>
        <tbody>${staffRows(s)}</tbody>
      </table>

      ${
        plan.prayer
          ? `<section class="block prayer-block">
              <h2 class="block-title"><span class="when">${esc(plan.prayer.when)}</span> Opening prayer <span class="always-first">Always first</span></h2>
              ${blockItems(plan.prayer).map((item) => renderItem(item, "prayer")).join("")}
            </section>`
          : ""
      }
      ${
        plan.opening
          ? `<section class="block">
              <h2 class="block-title"><span class="when">${esc(plan.opening.when)}</span> ${
                plan.mode === "grace" ? "Line up and come on the mat" : "Get ready and come on the mat"
              }</h2>
              ${blockItems(plan.opening).map((item) => renderItem(item, "opening")).join("")}
            </section>`
          : ""
      }
      ${
        plan.warmup
          ? `<section class="block">
              <h2 class="block-title"><span class="when">${esc(plan.warmup.when)}</span> ${
                plan.mode === "grace" ? "Fun warm-up" : "Warm-up"
              } ${countMark(blockItems(plan.warmup).length)}</h2>
              <p class="callout">${esc(paceNote)}</p>
              ${searchField("warmup")}
              ${blockItems(plan.warmup).map((item, index, list) => renderItem(item, "warmup", index, list.length)).join("")}
              ${pickerEmpty("warmup")}
              <div class="item"><p>If they get wild:</p>${sayHtml(DATA.wildReset)}</div>
              ${pickerRest("warmup")}
            </section>`
          : builderShell("warmup", plan.mode === "grace" ? "Fun warm-up" : "Warm-up")
      }
      ${waterBlock(plan.water1, plan.mode)}
      ${
        plan.base
          ? `<section class="block">
              <h2 class="block-title"><span class="when">${esc(plan.base.when)}</span> Base ${countMark(blockItems(plan.base).length)}</h2>
              ${searchField("base")}
              ${blockItems(plan.base).map((item, index, list) => renderItem(item, "base", index, list.length)).join("")}
              ${pickerEmpty("base")}
              ${pickerRest("base")}
            </section>`
          : builderShell("base", "Base")
      }
      ${
        plan.lesson
          ? `<section class="block${plan.mode === "grace" ? " lesson-block" : ""}">
              <h2 class="block-title"><span class="when">${esc(plan.lesson.when)}</span> ${
                plan.mode === "grace"
                  ? `Technique${plan.theme ? ` — ${esc(plan.theme.label)}` : ""}`
                  : "Lesson"
              } ${countMark(blockItems(plan.lesson).length)}</h2>
              ${
                plan.mode === "grace" && plan.theme
                  ? `<p class="focus">${esc(plan.theme.reason)}. ${esc(group ? group.focus : "")}</p>`
                  : ""
              }
              ${comboNoteHtml(notes.lesson)}
              ${searchField("lesson")}
              ${blockItems(plan.lesson).map((item, index, list) => renderItem(item, "lesson", index, list.length)).join("")}
              ${pickerEmpty("lesson")}
              ${pickerRest("lesson")}
            </section>`
          : builderShell("lesson", plan.mode === "grace" ? "Technique" : "Lesson")
      }
      ${waterBlock(plan.water, plan.mode)}
      ${waterBlock(plan.water2, plan.mode)}
      ${sparringSection(plan)}
      ${
        plan.games
          ? `<section class="block">
              <h2 class="block-title"><span class="when">${esc(plan.games.when)}</span> ${esc(
                plan.games.title || "Games"
              )} ${countMark(blockItems(plan.games).length)}</h2>
              ${plan.games.note ? `<p>${esc(plan.games.note)}</p>` : ""}
              ${comboNoteHtml(notes.game)}
              ${searchField("game")}
              ${blockItems(plan.games).map((item, index, list) => renderItem(item, "game", index, list.length)).join("")}
              ${pickerEmpty("game")}
              ${pickerRest("game")}
            </section>`
          : builderShell("game", "Play time")
      }
      ${
        plan.finish
          ? `<section class="block">
              <h2 class="block-title"><span class="when">${esc(plan.finish.when)}</span> Finish</h2>
              <div class="item">
                <ul>${DATA.finish.bullets.map((bullet) => `<li>${esc(fill(bullet))}</li>`).join("")}</ul>
                ${sayHtml(DATA.finish.say)}
                <p>${esc(DATA.finish.after)}</p>
              </div>
            </section>`
          : ""
      }
      ${classSummarySection(plan)}
      <section class="block">
        <h2 class="block-title">Class rules</h2>
        <div class="item">
          <ul>${rulesFor(plan).map((rule) => `<li>${esc(rule)}</li>`).join("")}</ul>
          ${plan.mode === "grace" ? `<p class="no-print${ratio.ok ? "" : " warn-text"}">${esc(ratio.text)}</p>` : ""}
        </div>
      </section>
      <div class="plan-running-footer">
        ${esc(s.ages)} · ${esc(span)} · ${esc(String(s.kidCount))} kids · ${esc(String(s.adultCount))} adults
      </div>`;
    if ($("themeReason")) $("themeReason").textContent = plan.theme ? plan.theme.reason : "";
    restorePlanFocus();
  }

  function catLabel(cat) {
    if (cat === "warmup") return "Warm-up";
    if (cat === "base") return "Base";
    if (cat === "lesson") return "Technique";
    return "Play";
  }

  function ageTags(activity) {
    const ages = P.canonicalTechniqueAges(activity && activity.ages);
    if (!ages.length) return "all ages";
    const legacy = { teen: "13–15" };
    return ages
      .map((id) => (id === "toddler" ? "3–5" : DATA.ageGroups[id]?.range || legacy[id] || id))
      .join(" ");
  }

  const SHEET_DB = "bjj-kids-sheets-v1";

  function openSheetDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(SHEET_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("uploads")) db.createObjectStore("uploads", { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadUploads() {
    try {
      const db = await openSheetDb();
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction("uploads", "readonly");
        const req = tx.objectStore("uploads").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      state.uploads = rows.map(sanitizeUpload).filter(Boolean);
    } catch (err) {
      console.warn("Could not load uploaded sheets", err);
      state.uploads = [];
    }
  }

  function sheetIds() {
    return new Set((DATA.sheets || []).map((sheet) => sheet.id));
  }

  function sanitizeUpload(raw) {
    if (!raw || typeof raw !== "object") return null;
    const src = P.safeSrc(raw.src);
    if (!src) return null;
    let id = P.cleanId(raw.id);
    if (!id || sheetIds().has(id)) id = uid();
    return {
      id,
      name: String(raw.name || "Uploaded sheet").slice(0, 80),
      src,
      title: String(raw.title || raw.name || "Uploaded sheet").slice(0, 80),
      pins: P.sanitizePins(raw.pins),
    };
  }

  async function saveUpload(sheet) {
    const db = await openSheetDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("uploads", "readwrite");
      tx.objectStore("uploads").put(sheet);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  async function deleteUpload(id) {
    try {
      const db = await openSheetDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("uploads", "readwrite");
        tx.objectStore("uploads").delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (err) {
      console.warn(err);
    }
    state.uploads = state.uploads.filter((sheet) => sheet.id !== id);
  }

  function allSheets() {
    return (DATA.sheets || [])
      .map((sheet) => ({ ...sheet, builtin: true }))
      .concat(state.uploads.map((sheet) => ({ ...sheet, builtin: false })));
  }

  function currentSheet() {
    return allSheets().find((sheet) => sheet.id === state.sheetId) || allSheets()[0];
  }

  function sheetThumb(sheet) {
    return (
      P.safeSrc(sheet.src) ||
      P.safeSrc(sheet.panels && sheet.panels[0] && sheet.panels[0].src) ||
      ""
    );
  }

  function randomSheetId(except) {
    const available = allSheets().filter((sheet) => !sheet.firstClass && sheet.id !== except);
    const list = available.length ? available : allSheets().filter((sheet) => sheet.id !== except);
    if (!list.length) return state.sheetId;
    return list[Math.floor(Math.random() * list.length)].id;
  }

  function setSheet(id, silent = false) {
    const sheet = allSheets().find((item) => item.id === id);
    if (!sheet) return;
    state.sheetId = id;
    save();
    renderSheet();
    renderSheetList();
    if (!silent) toast(`Coloring sheet: ${sheet.name}`);
  }

  function pickSheetForClass() {
    if (readSettings().firstClass) setSheet("first-gi", true);
    else setSheet(randomSheetId(), true);
  }

  const GI_PINS = [
    { n: 1, ask: "This is a", from: [10, 28], to: [40, 40] },
    { n: 2, ask: "I can", from: [10, 52], to: [40, 54] },
    { n: 3, ask: "Today I", from: [10, 74], to: [40, 72] },
  ];

  function pinsOf(sheet) {
    if (Array.isArray(sheet.pins)) return sheet.pins;
    if (sheet.builtin && !sheet.bakedIn && sheet.type !== "comic") return GI_PINS;
    return [];
  }

  function questionRow(pin, index) {
    const n = pin.n != null ? pin.n : index + 1;
    return `<li>
      <span class="n">${esc(String(n))}</span>
      <span class="ask">${esc(pin.ask || "")}</span>
      <span class="blank"></span>
    </li>`;
  }

  function outlinedArrow(fromPct, toPct) {
    const [fx, fy] = fromPct;
    const [tx, ty] = toPct;
    const dx = tx - fx;
    const dy = ty - fy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const half = 2.3;
    const headLen = 11;
    const headHalf = 5.6;
    const sx = fx + ux * 7;
    const sy = fy + uy * 7;
    const bx = tx - ux * headLen;
    const by = ty - uy * headLen;
    const pts = [
      [sx + px * half, sy + py * half],
      [bx + px * half, by + py * half],
      [bx + px * headHalf, by + py * headHalf],
      [tx, ty],
      [bx - px * headHalf, by - py * headHalf],
      [bx - px * half, by - py * half],
      [sx - px * half, sy - py * half],
    ]
      .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
      .join(" ");
    return `<polygon points="${pts}" fill="#ffffff" stroke="#111111" stroke-width="0.7" stroke-linejoin="round" />`;
  }

  function arrowLayer(pins) {
    const marks = pins
      .filter((pin) => pin.from && pin.to)
      .map((pin) => outlinedArrow(pin.from, pin.to))
      .join("");
    const nums = pins
      .filter((pin) => pin.from)
      .map((pin) => {
        const [x, y] = pin.from;
        return `<span class="sheet-num" style="left:${Number(x)}%;top:${Number(y)}%">${esc(String(pin.n))}</span>`;
      })
      .join("");
    return `<svg class="sheet-arrows" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>${nums}`;
  }

  function sheetBrand() {
    return `<div class="sheet-brand"><img class="sheet-logo" src="${esc(LOGO)}" alt="Grace Jiu-Jitsu"></div>`;
  }

  function renderSheet() {
    const sheet = currentSheet();
    const el = $("sheet");
    if (!sheet || !el) return;
    if ($("sheetMeta")) {
      $("sheetMeta").textContent = sheet.firstClass
        ? "Using the first class sheet: My First Gi"
        : `This class: ${sheet.name} — color at home, bring back next class`;
    }
    if (sheet.bakedIn) {
      el.classList.add("baked");
      el.innerHTML = `${sheetBrand()}<img class="sheet-full" src="${esc(P.safeSrc(sheet.src))}" alt="${esc(sheet.name)}">`;
      return;
    }
    el.classList.remove("baked");
    if (sheet.type === "comic") {
      const panels = (sheet.panels || [])
        .map((panel, index) => {
          const src = P.safeSrc(panel.src);
          return `
          <figure class="comic-panel">
            ${src ? `<img src="${esc(src)}" alt="Panel ${index + 1}">` : ""}
            ${panel.bubble ? `<figcaption class="bubble">${esc(panel.bubble)}</figcaption>` : ""}
          </figure>`;
        })
        .join("");
      const extraQs =
        sheet.layout === "six"
          ? `<ol class="sheet-qs">
              <li><span class="n">1</span><span class="ask">My favorite position is</span><span class="blank"></span></li>
              <li><span class="n">2</span><span class="ask">The one on top is</span><span class="blank"></span></li>
            </ol>`
          : "";
      el.innerHTML = `
        ${sheetBrand()}
        <h1 class="sheet-title">${esc(sheet.title || sheet.name)}</h1>
        <p class="sheet-sub">Grace BJJ Kids Comic</p>
        <div class="comic-grid${sheet.layout === "six" ? " six" : ""}">${panels}</div>
        ${extraQs}
        <div class="sheet-name">My name is <span class="line"></span></div>
        <p class="sheet-foot">Bring this back next class for a special surprise.</p>`;
      return;
    }
    const pins = pinsOf(sheet);
    const src = P.safeSrc(sheet.src);
    const sub = sheet.subtitle ? `<p class="sheet-sub">${esc(sheet.subtitle)}</p>` : "";
    el.innerHTML = `
      ${sheetBrand()}
      <h1 class="sheet-title">${esc(sheet.title || sheet.name)}</h1>
      ${sub}
      <div class="sheet-stage">
        ${src ? `<img class="sheet-art" src="${esc(src)}" alt="${esc(sheet.name)}">` : ""}
        ${arrowLayer(pins)}
      </div>
      ${pins.length ? `<ol class="sheet-qs">${pins.map(questionRow).join("")}</ol>` : ""}
      <div class="sheet-name">My name is <span class="line"></span></div>
      <p class="sheet-foot">Bring this back next class for a special surprise.</p>`;
  }

  function renderSheetList() {
    const list = $("sheetList");
    if (!list) return;
    list.innerHTML = allSheets()
      .map((sheet) => {
        const on = sheet.id === state.sheetId;
        const thumb = sheetThumb(sheet);
        const art = thumb
          ? `<img class="sheet-list-art" src="${esc(thumb)}" alt="">`
          : `<div class="sheet-list-art sheet-list-empty">${sheet.type === "comic" ? "Comic" : "Sheet"}</div>`;
        return `<article class="card ${on ? "using" : ""}" data-sheet="${esc(sheet.id)}">
          <header>
            <h3>${esc(sheet.name)}</h3>
            <span class="badge ${sheet.builtin ? "" : "custom"}">${
              sheet.firstClass ? "first class" : sheet.builtin ? "built-in" : "yours"
            }</span>
          </header>
          ${art}
            <div class="card-actions">
            <button type="button" data-act="use">${on ? "Using" : "Use this"}</button>
            ${
              sheet.builtin
                ? ""
                : `<button type="button" data-act="edit-sheet">Edit prompts</button>
                   <button type="button" data-act="clear-sheet">Clear prompts</button>
                   <button type="button" class="danger" data-act="delete-sheet">Delete</button>
                   <button type="button" class="admin-only" data-act="publish-sheet">${
                     state.serverSheets.some((row) => row.clientId === sheet.id && row.published)
                       ? "Published"
                       : "Publish for parents"
                   }</button>`
            }
          </div>
        </article>`;
      })
      .join("");
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function handleSheetUpload(file) {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast("Pick a PNG, JPEG, or WebP.");
      return;
    }
    const src = P.safeSrc(await fileToDataUrl(file));
    if (!src) {
      toast("That picture could not be used.");
      return;
    }
    const name = String(file.name || "Uploaded sheet").replace(/\.[^.]+$/, "").slice(0, 80) || "Uploaded sheet";
    const sheet = { id: uid(), name, src, title: name, pins: [] };
    state.uploads.push(sheet);
    try {
      await saveUpload(sheet);
    } catch (err) {
      console.warn(err);
    }
    setSheet(sheet.id);
    toast(`Added “${name}”. Add prompts if you want them, or leave the art clear.`);
  }

  function renderLibrary() {
    const list = $("libraryList");
    if (!list) return;
    const cat = state.libCat;
    const items = allActivities()
      .filter((activity) => activity.category === cat)
      .sort((a, b) => {
        if (!!a.builtin !== !!b.builtin) return a.builtin ? 1 : -1;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
    list.innerHTML = items
      .map((activity) => {
        const off = state.disabled.includes(activity.id);
        const pin = state.pinned.includes(activity.id);
        const id = esc(activity.id);
        return `
          <article class="card ${off ? "off" : ""}" data-id="${id}">
            <header>
              <h3>${esc(displayName({ ...activity, reps: repsOf(activity) }))}</h3>
              <span class="badge ${activity.builtin ? "" : "custom"}">${
                activity.builtin ? "built-in" : "yours"
              } · ${esc(ageTags(activity))}</span>
            </header>
            <p>${esc(
              fill(String(activity.how || activity.say || "").split("\n")[0], {
                ...activity,
                reps: repsOf(activity),
              })
            )}</p>
            <div class="reps-ctrl" title="How many">
              <button type="button" data-act="reps" data-delta="-1">−</button>
              <span>x${repsOf(activity)}</span>
              <button type="button" data-act="reps" data-delta="1">+</button>
            </div>
            <div class="card-actions">
              <button type="button" data-act="pin">${pin ? "Unpin" : "Always include"}</button>
              <button type="button" data-act="toggle">${off ? "Use in randomizer" : "Leave out"}</button>
              ${
                activity.builtin
                  ? `<button type="button" data-act="copy">Copy &amp; edit</button>`
                  : `<button type="button" data-act="edit">Edit</button>
                     <button type="button" class="danger" data-act="delete">Delete</button>`
              }
            </div>
          </article>`;
      })
      .join("");
  }

  function renderRoster() {
    const list = $("rosterList");
    if (!list) return;
    const ordered = P.sortByRank(state.roster);
    if (!ordered.length) {
      list.innerHTML = `<p class="hint">No kids yet. Highest rank will line up first.</p>`;
      renderHome();
      return;
    }
    const beltOptions = DATA.belts
      .map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`)
      .join("");
    list.innerHTML = ordered
      .map((kid) => {
        const id = esc(kid.id);
        const waiver = kid.waiver || {};
        const waiverLine = waiver.signed
          ? `Waiver signed ${esc(waiver.signedOn)} by ${esc(waiver.signerName)}`
          : "No signed waiver";
        const waiverBtn = waiver.signed
          ? `<button type="button" data-roster="waiver">View / print waiver</button>`
          : "";
        const renaming = state.renamingId === kid.id;
        const nameHtml = renaming
          ? `<form class="rename-form btn-grid" data-roster="rename-form">
              <label for="rename-${id}">Name</label>
              <input id="rename-${id}" data-roster="rename-input" maxlength="40" value="${esc(kid.name)}" autocomplete="off" />
              <button type="submit">Save</button>
              <button type="button" data-roster="rename-cancel">Cancel</button>
            </form>`
          : `<h3>${esc(kid.name)}</h3>`;
        const editBtn = renaming ? "" : `<button type="button" data-roster="rename">Edit name</button>`;
        return `<article class="card roster-card" data-id="${id}">
          <header>
            ${nameHtml}
            <span class="badge">age ${esc(kid.age)}</span>
          </header>
          <p class="${waiver.signed ? "hint" : "error"}">${waiverLine}</p>
          <div class="roster-edit">
            ${editBtn}
            ${waiverBtn}
            <button type="button" data-roster="token">New parent code</button>
            <button type="button" data-roster="revoke">Turn off parent code</button>
            <select data-roster="belt" aria-label="Belt for ${esc(kid.name)}">${beltOptions}</select>
            <select data-roster="stripes" aria-label="Stripes for ${esc(kid.name)}">
              ${[0, 1, 2, 3, 4].map((n) => `<option value="${n}">${n} stripe${n === 1 ? "" : "s"}</option>`).join("")}
            </select>
            <button type="button" class="danger" data-roster="delete">Remove</button>
            <label class="check"><input type="checkbox" data-card-kid="${id}" ${state.cardPick[kid.id] === false ? "" : "checked"} /> Card</label>
          </div>
        </article>`;
      })
      .join("");
    list.querySelectorAll(".roster-card").forEach((card) => {
      const kid = state.roster.find((item) => item.id === card.dataset.id);
      if (!kid) return;
      card.querySelector('[data-roster="belt"]').value = kid.belt;
      card.querySelector('[data-roster="stripes"]').value = String(kid.stripes);
    });
    renderHome();
  }

  function renderHome() {
    const root = $("homeSummary");
    if (!root) return;
    const iso = nextMeetingIso(new Date());
    const when = new Date(`${iso}T00:00:00`);
    const nextLabel = Number.isNaN(when.getTime())
      ? iso
      : when.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const groups = ["mite", "upper"].map((id) => {
      const group = DATA.ageGroups[id];
      const count = state.roster.filter((kid) => {
        const match = groupForAge(kid.age);
        return match && match.id === id;
      }).length;
      return `${group.range}: ${count}`;
    });
    const outside = state.roster.filter((kid) => !groupForAge(kid.age)).length;
    const close = [];
    const belts = [];
    state.roster.forEach((kid) => {
      const hint = stripeHint(kid);
      const ownLeft = Math.max(0, hint.needOwn - hint.own);
      const classLeft = Math.max(0, hint.needAttend - hint.attended);
      if (!hint.ready && ownLeft <= 2 && classLeft <= 2 && (ownLeft > 0 || classLeft > 0)) close.push(kid.name);
      const belt = P.promotionHint(kid);
      if (belt && belt.ready) belts.push(kid.name);
    });
    const closeText = close.length
      ? close.map((name) => esc(name)).join(", ")
      : "Nobody is one or two steps from a stripe.";
    const beltText = belts.length
      ? `${belts.map((name) => esc(name)).join(", ")}. The head instructor decides.`
      : "Nobody is ready for a belt hint.";
    const ratio = P.ratioStatus(
      $("kidCount") ? $("kidCount").value : 0,
      $("adultCount") ? $("adultCount").value : 0
    );
    root.innerHTML = `
      <h2>At a glance</h2>
      <div class="home-cards">
        <article class="home-card"><strong>Next class</strong><p>${esc(nextLabel)}, 5:30–6:15 PM</p><p>Opens with a short prayer.</p><p>Teacher ${esc(instructorName() || "the teacher")}</p>${
          P.isCombo(state.ageGroup) ? `<p>${esc(P.comboLabel(state.ageGroup))}</p>` : ""
        }</article>
        <article class="home-card${ratio.ok ? "" : " is-warn"}" id="glanceRatio"><strong>Ratio</strong><p>${esc(ratio.text)}</p></article>
        <article class="home-card"><strong>Roster</strong><p>${esc(enrollmentLine())}</p><p>${esc(groups.join(" · "))}${outside ? esc(` · Other ages: ${outside}`) : ""}</p></article>
        <article class="home-card"><strong>Close to a stripe</strong><p>${closeText}</p></article>
        <article class="home-card"><strong>Belt hint</strong><p>${beltText}</p></article>
      </div>`;
    paintEnrollment();
  }

  function updateMeta() {
    const age = state.preset === "toddler" ? "toddler" : curriculumAge(state.ageGroup);
    const counts = ["warmup", "base", "lesson", "game"].map((cat) => {
      const n = pool(cat, age).length;
      const custom = state.custom.filter((activity) => activity.category === cat).length;
      return `${n} ${catLabel(cat).toLowerCase()}${custom ? ` (${custom} yours)` : ""}`;
    });
    const meta = $("poolMeta");
    if (meta) meta.textContent = "Pool: " + counts.join(" · ");
    updateTimeSum();
    updateScheduleHint();
  }

  function updateTimeSum() {
    const s = readSettings();
    const el = $("timeSum");
    if (!el) return;
    const ratio = P.ratioStatus(s.kidCount, s.adultCount);
    const ratioEl = $("ratioNote");
    if (ratioEl) {
      let source = "";
      if (state.ratioSource === "attendance") source = " Kids are who checked in for this date and class.";
      else if (state.ratioSource === "roster") {
        source = P.isCombo(state.ageGroup)
          ? " Kids are everyone on the roster in the selected age groups. Nobody is checked in for this date and class."
          : " Kids are everyone on the roster. Nobody is checked in for this date and class.";
      }
      else if (state.ratioSource === "edited") source = " The kid count was typed in.";
      ratioEl.className = ratio.ok ? "hint" : "hint warn";
      ratioEl.textContent = ratio.text + source;
    }
    const glance = $("glanceRatio");
    if (glance) {
      glance.classList.toggle("is-warn", !ratio.ok);
      const line = glance.querySelector("p");
      if (line) line.textContent = ratio.text;
    }
    const span = P.classSpan(P.parseStartMinutes(s.startTime), s.totalMin);
    if (!state.plan) {
      el.className = "time-sum ok";
      el.textContent = `${span}. Generate a class to fill it.`;
      return;
    }
    const target = Math.round(s.totalMin * 60);
    if (state.plan.squeezed) {
      el.className = "time-sum over";
      el.textContent = `${span}. Some blocks were shortened so the plan still ends on time.`;
      return;
    }
    if (state.plan.end === target) {
      el.className = "time-sum ok";
      el.textContent = `${span}. The plan on the page matches this clock.`;
      return;
    }
    el.className = "time-sum over";
    el.textContent = `The plan is ${Math.round((state.plan.end || 0) / 60)} min and the class is ${s.totalMin} min.`;
  }

  function prettyDate(iso) {
    const date = P.parseISODate(iso);
    if (!date) return iso;
    return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  }

  function classDayApi() {
    return window.GRACE_CLASS_DAYS || null;
  }

  function calendarProgram() {
    return state.program === "adult" ? "adult" : "kids";
  }

  function calendarDays() {
    const days = classDayApi();
    if (!days) return null;
    return days.forProgram ? days.forProgram(calendarProgram()) : days;
  }

  function calendarExceptions() {
    return state.program === "adult" ? state.adultExceptions || [] : state.classExceptions || [];
  }

  function syncCalendarDefaults() {
    const adult = state.program === "adult";
    if ($("extraStart")) $("extraStart").value = adult ? "18:30" : "17:30";
    if ($("extraEnd")) $("extraEnd").value = adult ? "20:00" : "18:15";
    if ($("extraReason")) {
      $("extraReason").placeholder = adult ? "Reason, optional" : "Make-up for a skipped Tuesday";
    }
  }

  function nextMeetingIso(from) {
    const days = classDayApi();
    if (!days) return P.nextClassDate(from);
    const hit = days.nextClass(from || new Date(), state.classExceptions);
    return days.toIso(hit.year, hit.month, hit.day);
  }

  function exceptionOn(iso) {
    return (state.classExceptions || []).find((item) => item.date === iso) || null;
  }

  function clockLabel(hhmm) {
    const match = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ""));
    if (!match) return hhmm || "";
    const hour = Number(match[1]);
    const minute = match[2];
    const suffix = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 || 12;
    return `${h12}:${minute} ${suffix}`;
  }

  function noteSkippedDate() {
    const note = $("dateSkipNote");
    if (!note || !$("date")) return;
    const hit = exceptionOn($("date").value);
    if (hit && hit.kind === "skip") {
      note.hidden = false;
      note.textContent = `No class this day${hit.reason ? `: ${hit.reason}` : ""}. A saved plan on this date stays.`;
      return;
    }
    note.hidden = true;
    note.textContent = "";
  }

  function syncClaimPotty() {
    const note = $("claimPotty");
    if (!note) return;
    const age = Number($("claimAge") && $("claimAge").value);
    const group = $("claimGroup") ? $("claimGroup").value : "";
    const byAge = Number.isInteger(age) && age >= 3 && age <= 6;
    const byGroup = group === "mite" && !($("claimAge") && $("claimAge").value.trim());
    note.classList.toggle("hidden", !(byAge || byGroup));
  }

  function updateScheduleHint() {
    const el = $("scheduleHint");
    if (!el) return;
    const next = nextMeetingIso(new Date());
    const picked = $("date").value;
    let text = `2nd and 4th Tuesday, 5:30–6:15 PM PT. First class ${prettyDate(P.FIRST_CLASS_ISO)}. Next on the schedule: ${prettyDate(next)}.`;
    const pickedHit = exceptionOn(picked);
    if (pickedHit && pickedHit.kind === "skip") {
      text += ` This date is skipped${pickedHit.reason ? `: ${pickedHit.reason}` : ""}. The saved plan stays.`;
    } else if (pickedHit && pickedHit.kind === "extra") {
      text += " This date is a make-up class.";
    } else if (picked && picked !== next) {
      const when = P.parseISODate(picked);
      text +=
        when && P.isClassTuesday(when) && when >= P.parseISODate(P.FIRST_CLASS_ISO)
          ? " This date is also a class Tuesday."
          : " This date overrides the schedule.";
    }
    el.textContent = text;
    noteSkippedDate();
  }

  function renderClassCalendar() {
    const root = $("calendarList");
    if (!root) return;
    const days = calendarDays();
    const intro = $("calendarIntro");
    if (intro) {
      if (state.program === "adult") {
        intro.textContent = "Regular classes stay on Tuesday and Thursday, 6:30–8:00 PM PT. Ages 11 and up. Any staff member can skip a date or add a make-up. Those edits are saved in the change log.";
      } else if (isAdmin()) {
        intro.textContent = "Regular classes stay on the 2nd and 4th Tuesday, 5:30–6:15 PM PT, starting Tuesday, October 27, 2026.";
      } else {
        intro.textContent = "Regular classes stay on the 2nd and 4th Tuesday, 5:30–6:15 PM PT. Ask an admin to skip a date or add a make-up.";
      }
    }
    if (!days) {
      root.innerHTML = `<p class="hint">The class calendar did not load.</p>`;
      return;
    }
    const rows = days.upcomingMeetings(new Date(), 184, calendarExceptions());
    if (!rows.length) {
      root.innerHTML = `<p class="hint">No class dates in the next six months.</p>`;
      return;
    }
    root.innerHTML = rows
      .map((row) => {
        const title = days.longDate(row.year, row.month, row.day);
        const when = `${clockLabel(row.start)}–${clockLabel(row.end)}`;
        if (row.skipped) {
          const undo = canEditCalendar()
            ? `<button class="ghost" type="button" data-cal-undo="${esc(row.iso)}">Undo skip</button>`
            : "";
          return `<article class="calendar-row is-skip">
            <p><strong>${esc(title)}</strong><br>No class${row.reason ? `: ${esc(row.reason)}` : ""}</p>
            ${undo}
          </article>`;
        }
        if (row.extra) {
          const remove = canEditCalendar()
            ? `<button class="ghost" type="button" data-cal-undo="${esc(row.iso)}">Remove</button>`
            : "";
          return `<article class="calendar-row">
            <p><strong>${esc(title)}</strong><br>Make-up · ${esc(when)}${row.reason ? `<br>${esc(row.reason)}` : ""}</p>
            ${remove}
          </article>`;
        }
        const skip = canEditCalendar()
          ? `<div class="skip-box">
              <label for="skip-reason-${esc(row.iso)}">Reason, optional</label>
              <textarea id="skip-reason-${esc(row.iso)}" class="skip-reason" maxlength="120" rows="3" placeholder="Reason, optional" aria-label="Reason for skipping ${esc(title)}" data-skip-reason="${esc(row.iso)}"></textarea>
              <button class="danger skip-class" type="button" data-cal-skip="${esc(row.iso)}">Skip this class</button>
            </div>`
          : "";
        return `<article class="calendar-row">
          <p><strong>${esc(title)}</strong><br>${esc(when)}</p>
          ${skip}
        </article>`;
      })
      .join("");
  }

  async function refreshClassExceptions() {
    const kids = await window.BJJ_API.send("GET", "/api/class-exceptions?program=kids");
    state.classExceptions = Array.isArray(kids.exceptions) ? kids.exceptions : [];
    const adult = await window.BJJ_API.send("GET", "/api/class-exceptions?program=adult");
    state.adultExceptions = Array.isArray(adult.exceptions) ? adult.exceptions : [];
    noteSkippedDate();
    updateScheduleHint();
    renderHome();
    if (state.plansLoaded) renderSavedPlans();
    if (state.view === "calendar") renderClassCalendar();
  }

  function writeClassCounts() {
    const date = $("date") && $("date").value;
    const entry = date ? classFor(date, state.ageGroup) : null;
    const attended = entry && Array.isArray(entry.attended) ? entry.attended : [];
    const fromAttendance = attended.length > 0;
    state.ratioSource = fromAttendance ? "attendance" : "roster";
    const rosterKids = (Array.isArray(state.roster) ? state.roster : []).filter((kid) =>
      P.kidFitsClass(kid.age, state.ageGroup)
    );
    const kids = fromAttendance ? attended.length : rosterKids.length;
    const adults = (state.instructorId || state.instructorName ? 1 : 0) + assistantIdList().length;
    if ($("kidCount")) $("kidCount").value = String(P.clampInt(kids, 0, 40, 0));
    if ($("adultCount")) $("adultCount").value = String(P.clampInt(adults, 0, 20, 0));
  }

  function syncPlanCounts() {
    if (document.body.dataset.station === "scan") return;
    writeClassCounts();
    if (state.plan) retimePlan();
    else updateTimeSum();
  }

  function adultBeltOptions(selected) {
    return adultBelts().map(
      (id) => `<option value="${esc(id)}"${id === selected ? " selected" : ""}>${esc(P.beltLabel(id))}</option>`
    ).join("");
  }

  function stripeOptions(selected) {
    return [0, 1, 2, 3, 4]
      .map((n) => `<option value="${n}"${Number(selected) === n ? " selected" : ""}>${n}</option>`)
      .join("");
  }

  function beltStripeLabel(person) {
    const stripes = P.clampInt(person.stripes, 0, 4, 0);
    const stripeText = stripes === 1 ? "1 stripe" : `${stripes} stripes`;
    return `${P.beltLabel(person.belt)} · ${stripeText}`;
  }

  function settleStaffSelection() {
    const people = staffList();
    if (!state.hadInstructor && !state.staffDefaulted) {
      const mine = people.find((person) => person.userId && state.session && person.userId === state.session.id);
      if (mine) {
        state.instructorId = mine.id;
        state.instructorName = mine.name;
      }
      state.staffDefaulted = true;
    } else if (state.instructorName && !staffById(state.instructorId)) {
      const wanted = String(state.instructorName).toLowerCase();
      const match = people.find((person) => String(person.name || "").toLowerCase() === wanted);
      if (match) state.instructorId = match.id;
    }
    const pending = Array.isArray(state.pendingHelperNames) ? state.pendingHelperNames : [];
    if (!state.helpersApplied && !assistantIdList().length && pending.length) {
      const matched = [];
      const free = [];
      pending.forEach((name) => {
        const wanted = String(name).toLowerCase();
        const match = people.find((person) => String(person.name || "").toLowerCase() === wanted);
        if (match && !matched.includes(match.id)) matched.push(match.id);
        else if (!match) free.push(name);
      });
      state.assistantIds = matched;
      state.freeHelperNames = free;
      state.helpersApplied = true;
    }
    state.assistantIds = assistantIdList().filter((id, index, list) => {
      const person = staffById(id);
      return person && canAssist(person) && id !== state.instructorId && list.indexOf(id) === index;
    });
  }

  function renderStaffPickers() {
    const head = $("instructorPick");
    const assist = $("assistantPick");
    if (!head || !assist) return;
    settleStaffSelection();
    const current = staffById(state.instructorId);
    const headOptions = [`<option value="">Choose head instructor</option>`];
    if (state.instructorName && !current) {
      headOptions.push(`<option value="__saved__">${esc(instructorName() || state.instructorName)}</option>`);
    }
    staffList().forEach((person) => {
      const eligible = canHead(person);
      const disabled = !eligible && (!current || current.id !== person.id) ? " disabled" : "";
      const flag = eligible ? "" : " · below blue";
      headOptions.push(
        `<option value="${esc(person.id)}"${disabled}>${esc(shownStaffName(person))} · ${esc(beltStripeLabel(person))}${flag}</option>`
      );
    });
    head.innerHTML = headOptions.join("");
    if (current) head.value = current.id;
    else if (state.instructorName) head.value = "__saved__";
    else head.value = "";
    const choices = staffList().filter(
      (person) => canAssist(person) && person.id !== state.instructorId && !assistantIdList().includes(person.id)
    );
    assist.innerHTML = choices.length
      ? [`<option value="">Add an assistant</option>`]
          .concat(choices.map((person) => `<option value="${esc(person.id)}">${esc(shownStaffName(person))} · ${esc(beltStripeLabel(person))}</option>`))
          .join("")
      : `<option value="">No one else is a two-stripe white or higher</option>`;
    const list = $("assistantList");
    if (list) {
      list.innerHTML = assistantPeople()
        .map(
          (person) =>
            `<li><span>${esc(shownStaffName(person))} · ${esc(beltStripeLabel(person))}</span> <button class="ghost" type="button" data-remove-assistant="${esc(person.id)}">Remove</button></li>`
        )
        .join("");
    }
    const note = $("staffBeltNote");
    if (note) {
      note.textContent =
        current && !canHead(current)
          ? `${shownStaffName(current)} is below a blue belt. A head instructor is a blue belt or higher.`
          : "";
    }
  }

  function renderStaffAdmin() {
    const root = $("staffList");
    if (!root) return;
    if (!isAdmin()) {
      root.innerHTML = "";
      return;
    }
    if ($("helperBelt") && !$("helperBelt").options.length) $("helperBelt").innerHTML = adultBeltOptions("white");
    if ($("helperStripes") && !$("helperStripes").options.length) $("helperStripes").innerHTML = stripeOptions(0);
    root.innerHTML = staffList()
      .map((person) => {
        const remove = person.login
          ? `<span class="hint">Login</span>`
          : `<button class="ghost" type="button" data-staff-remove="${esc(person.id)}">Remove</button>`;
        return `<div class="staff-row" data-staff-id="${esc(person.id)}">
          <input data-staff-name="${esc(person.id)}" value="${esc(person.name)}" maxlength="40" aria-label="Name on the plan" />
          <select data-staff-belt="${esc(person.id)}" aria-label="Belt">${adultBeltOptions(person.belt)}</select>
          <select data-staff-stripes="${esc(person.id)}" aria-label="Stripes">${stripeOptions(person.stripes)}</select>
          ${remove}
        </div>`;
      })
      .join("");
  }

  async function refreshStaff() {
    const body = await window.BJJ_API.send("GET", "/api/staff");
    state.staff = (body.staff || []).map(normalizeStaff).filter(Boolean);
    renderStaffAdmin();
    renderStaffPickers();
    syncPlanCounts();
  }

  function openModal(activity) {
    $("modalTitle").textContent = activity && activity.id ? "Edit activity" : "Add activity";
    $("actId").value = activity && activity.id && !activity.builtin ? activity.id : "";
    $("actCategory").value = activity?.category || state.libCat;
    $("actName").value = activity?.name || "";
    $("actReps").value = activity ? repsOf(activity) : 2;
    $("actDuration").value = activity?.duration || 2;
    $("actHow").value = activity?.how || "";
    $("actSay").value = asList(activity?.say).join("\n") || "";
    $("actExtra").value = activity?.extra || "";
    $("actEquip").value = activity?.equipment || "";
    if ($("actPosition")) $("actPosition").value = activity?.position || "";
    if ($("actTheme")) $("actTheme").value = activity?.theme || "";
    if ($("actSteps")) $("actSteps").value = asList(activity?.steps).join("\n");
    if ($("actDrill")) $("actDrill").value = activity?.drill || "";
    if ($("actSafety")) $("actSafety").value = activity?.safety || "";
    const selected = new Set(P.canonicalTechniqueAges(activity?.ages || []));
    document.querySelectorAll("#actAges input").forEach((box) => {
      box.checked = selected.has(box.value);
    });
    $("modalBack").classList.add("open");
    $("actName").focus();
  }

  function closeModal() {
    $("modalBack").classList.remove("open");
    $("activityForm").reset();
    $("actId").value = "";
  }

  function formActivity() {
    const sayRaw = $("actSay").value.trim();
    const say = sayRaw.includes("\n") ? sayRaw.split("\n").map((line) => line.trim()).filter(Boolean) : sayRaw;
    const ages = [...document.querySelectorAll("#actAges input:checked")].map((box) => box.value);
    const id = P.cleanId($("actId").value);
    return {
      id: id && !builtinIds().has(id) ? id : uid(),
      category: P.CATEGORIES.includes($("actCategory").value) ? $("actCategory").value : "warmup",
      name: $("actName").value.trim().slice(0, 80),
      reps: P.clampInt($("actReps").value, 1, 20, 1),
      duration: P.clampNum($("actDuration").value, 0.5, 20, 2),
      how: $("actHow").value.trim().slice(0, 800),
      say,
      extra: $("actExtra").value.trim().slice(0, 400),
      equipment: $("actEquip").value.trim().slice(0, 120),
      ages: ages.filter((age) => P.AGE_IDS.includes(age)),
      position: $("actPosition") ? $("actPosition").value : "",
      theme: $("actTheme") ? $("actTheme").value : "",
      steps: $("actSteps") ? $("actSteps").value.split("\n") : [],
      drill: $("actDrill") ? $("actDrill").value : "",
      safety: $("actSafety") ? $("actSafety").value : "",
    };
  }

  function findActivity(id) {
    return allActivities().find((activity) => activity.id === id);
  }

  /* Custom activities live only in the browser that made them, but saved classes keep each
     technique's name on the server. Use that name when this browser has no copy, and never
     show a raw id. */
  function loggedTechnique(id) {
    const classes = (state.progress && state.progress.classes) || [];
    for (let i = classes.length - 1; i >= 0; i -= 1) {
      const techs = (classes[i] && classes[i].techniques) || [];
      for (const tech of techs) {
        if (tech && tech.id === id && typeof tech.name === "string" && tech.name.trim()) return tech;
      }
    }
    return null;
  }

  function techniqueInfo(id) {
    const act = findActivity(id);
    if (act && act.name) return { name: act.name, position: act.position || "" };
    const logged = loggedTechnique(id);
    if (logged) return { name: logged.name.trim(), position: logged.position || "" };
    return { name: "(removed activity)", position: "" };
  }

  function blockKey(section) {
    return section === "game" || section === "games" ? "games" : section;
  }

  function idsOf(section) {
    const key = blockKey(section);
    return (state.plan?.[key]?.items || []).map((item) => item.id);
  }

  function swapOne(section, id) {
    const key = blockKey(section);
    const block = state.plan?.[key];
    if (!block) return;
    const age = curriculumAge(state.plan.settings.ageGroup, state.plan.mode);
    const cat = key === "games" ? "game" : key;
    let replacement = [];
    if (cat === "lesson" && state.plan.mode === "grace" && state.plan.theme) {
      const next = pool("lesson", age)
        .filter((item) => lessonInTheme(item, state.plan.theme.id) && !block.items.some((have) => have.id === item.id))
        .sort((a, b) => (Number(a.order) || 50) - (Number(b.order) || 50));
      if (next[0]) replacement = [withCurrentReps(next[0], age)];
    } else {
      replacement = pick(cat, 1, age, {
        exclude: block.items.map((item) => item.id),
        prefer: [],
      });
    }
    if (!replacement.length) {
      toast("Nothing else in that pool.");
      return;
    }
    block.items = block.items.map((item) => (item.id === id ? replacement[0] : cleanItem(item)));
    retimePlan();
  }

  function bumpReps(id, delta, section, fromPlan = false) {
    const current = fromPlan
      ? Number(state.plan?.[blockKey(section)]?.items?.find((item) => item.id === id)?.reps) || repsOf(findActivity(id) || { id, reps: 1 })
      : repsOf(findActivity(id) || { id, reps: 1 });
    const next = Math.max(1, Math.min(20, current + delta));
    state.reps[id] = next;
    if (state.custom.some((activity) => activity.id === id)) {
      state.custom = state.custom.map((activity) => (activity.id === id ? { ...activity, reps: next } : activity));
    }
    const age = state.plan?.mode === "toddler" ? "toddler" : curriculumAge(state.ageGroup);
    ["warmup", "base", "lesson", "games"].forEach((key) => {
      const item = state.plan?.[key]?.items?.find((entry) => entry.id === id);
      if (!item) return;
      const paced =
        !fromPlan && (key === "warmup" || key === "base") ? P.pacedReps(next, age) : next;
      item.reps = fromPlan ? next : paced;
      item.baseReps = next;
      item.prefMinutes = P.prefMinutes(item.catalogMinutes || 2, item.catalogReps || 1, item.reps);
    });
    if (state.plan) retimePlan();
    else save();
    renderLibrary();
  }

  function loadFirstClass(silent = false) {
    $("title").value = "FIRST BJJ CLASS";
    $("firstClass").checked = true;
    $("totalMin").value = 45;
    $("openingMin").value = 13;
    $("waterMin").value = 1;
    $("finishMin").value = 3;
    $("warmupCount").value = 6;
    $("lessonCount").value = 3;
    $("gameCount").value = 2;
    $("ages").value = "3–5";
    $("kidCount").value = 4;
    $("adultCount").value = 1;
    state.preset = "toddler";
    buildPlan({
      mode: "toddler",
      keep: FIRST_CLASS_IDS,
      prefer: { warmup: [], lesson: [], game: [] },
    });
    setSheet("first-gi", true);
    if (!silent) toast("Loaded the toddler first-class plan.");
  }

  function fillBeltSelect() {
    const options = DATA.belts.map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join("");
    $("rosterBelt").innerHTML = options;
    if ($("claimBelt")) $("claimBelt").innerHTML = options;
  }

  function isAdmin() {
    return state.session && state.session.role === "admin";
  }

  function canEditCalendar() {
    return state.program === "adult" || isAdmin();
  }

  function replaceClass(saved) {
    if (!saved || !saved.date) return;
    const idx = state.progress.classes.findIndex((entry) => entry.date === saved.date && entry.ageGroup === saved.ageGroup);
    if (idx >= 0) state.progress.classes[idx] = saved;
    else state.progress.classes.push(saved);
    renderHome();
  }

  async function pushClass(entry, merge) {
    const saved = await window.BJJ_API.send(merge ? "POST" : "PUT", merge ? "/api/attendance" : "/api/classes", entry);
    replaceClass(saved);
    syncPlanCounts();
    return saved;
  }

  async function resync() {
    const body = await window.BJJ_API.bootstrap();
    applyBootstrap(body);
    renderRoster();
    renderAdultRoster();
    renderStaffPickers();
    renderStaffAdmin();
    if (state.view === "review") renderReview();
    if (state.view === "progress") renderProgress();
    if (state.view === "checkin") renderCheckinList();
    syncPlanCounts();
  }

  function applyBootstrap(body) {
    state.session = body.user || null;
    const incoming = Array.isArray(body.students) ? body.students : [];
    state.rosterAdults = incoming
      .filter((kid) => kid && kid.program === "adult")
      .map((kid) => sanitizeAdult(kid))
      .filter(Boolean);
    state.roster = incoming
      .filter((kid) => !(kid && kid.program === "adult") && !(kid && Number(kid.age) > 17))
      .map((kid) => {
        const clean = P.sanitizeRosterKid(kid);
        if (!clean) return null;
        const link = staffLinkOf(kid);
        if (link) clean.staffLink = link;
        return clean;
      })
      .filter(Boolean);
    state.adultChecks = body.adultChecks && typeof body.adultChecks === "object" ? body.adultChecks : {};
    state.adultAttendance = Array.isArray(body.adultAttendance) ? body.adultAttendance : [];
    state.adultCurriculum = body.adultCurriculum && Array.isArray(body.adultCurriculum.levels)
      ? body.adultCurriculum
      : { levels: [] };
    state.progress = P.sanitizeProgress({
      classes: body.classes,
      levels: body.levels,
      notes: body.notes,
      stripe: body.stripe,
    });
    state.featured = body.featured || { sheetId: "", caption: "" };
    state.serverSheets = body.sheets || [];
    state.cards = (Array.isArray(body.cards) ? body.cards : []).map(normalizeCard).filter(Boolean);
    state.staff = (Array.isArray(body.staff) ? body.staff : []).map(normalizeStaff).filter(Boolean);
    state.kidsEnrollment = body.kidsEnrollment || state.kidsEnrollment;
    document.body.classList.toggle("role-admin", isAdmin());
    paintEnrollment();
    const who = $("whoami");
    if (who && state.session) who.textContent = `${sessionDisplayName()} · ${state.session.role}`;
    const banner = $("importBanner");
    if (banner) banner.classList.toggle("hidden", !localStorage.getItem(IMPORT_KEY));
  }

  function fillFeatured() {
    const select = $("featuredSheet");
    if (!select) return;
    const options = [{ id: "", name: "None" }].concat(
      (DATA.sheets || []).map((sheet) => ({ id: sheet.id, name: sheet.name })),
      state.uploads.map((sheet) => ({ id: sheet.id, name: sheet.name }))
    );
    select.innerHTML = options.map((option) => `<option value="${esc(option.id)}">${esc(option.name)}</option>`).join("");
    select.value = state.featured.sheetId || "";
    if (!select.value) select.value = "";
    if ($("featuredCaption")) $("featuredCaption").value = state.featured.caption || "";
  }

  function enrollmentLine() {
    const snap = state.kidsEnrollment || { enrolled: 0, cap: 12 };
    const enrolled = Number(snap.enrolled);
    const cap = Number(snap.cap);
    if (!Number.isFinite(enrolled) || !Number.isFinite(cap)) return "";
    return enrolled + " of " + cap + " enrolled";
  }

  function paintEnrollment() {
    const line = enrollmentLine();
    const roster = $("kidsEnrolled");
    if (roster) roster.textContent = line;
    const plan = $("planEnrolled");
    if (plan) plan.textContent = line;
    const input = $("kidsCap");
    if (input && document.activeElement !== input && state.kidsEnrollment && state.kidsEnrollment.cap != null) {
      input.value = String(state.kidsEnrollment.cap);
    }
    const banner = $("waitlistBanner");
    if (banner) {
      const snap = state.kidsEnrollment || {};
      const active = Number(snap.waitlistActive) || 0;
      const show = isAdmin() && state.program !== "adult" && snap.waitlistSpotOpen === true && active > 0;
      banner.classList.toggle("hidden", !show);
      banner.textContent = "";
      if (show) {
        const next = snap.waitlistNext || {};
        function who(head) {
          if (!head || !head.childName) return "no one waiting";
          return head.childName + (head.parentName ? " (" + head.parentName + ")" : "");
        }
        banner.append(document.createTextNode(
          "A spot is open. Next in 3–6 Mighty Mites: " + who(next.mite) +
          ". Next in 7–10 Pee Wees: " + who(next.upper) +
          ". You choose which group to fill. This does not email or text them. "
        ));
        const link = document.createElement("a");
        link.href = "/app/waitlist/";
        link.textContent = "Open the waitlist";
        banner.append(link);
      }
    }
  }

  async function addKid() {
    const name = $("rosterName").value.trim().slice(0, 40);
    if (!name) {
      toast("Add the kid's name.");
      return;
    }
    if (!isAdmin()) {
      toast("An admin adds students.");
      return;
    }
    const kid = P.sanitizeRosterKid({
      id: uid(),
      name,
      age: $("rosterAge").value,
      belt: $("rosterBelt").value,
      stripes: $("rosterStripes").value,
    });
    if (!kid) return;
    async function post(extra) {
      return window.BJJ_API.send("POST", "/api/students", Object.assign({}, kid, extra || {}));
    }
    let saved;
    try {
      saved = await post();
    } catch (err) {
      if (!(err.status === 409 && err.needsConfirm)) {
        toast(err.message || "Could not add that student.");
        return;
      }
      if (!window.confirm(err.message)) return;
      try {
        saved = await post({ confirmOverCap: true });
      } catch (err2) {
        toast(err2.message || "Could not add that student.");
        return;
      }
    }
    if (saved.kidsEnrollment) state.kidsEnrollment = saved.kidsEnrollment;
    state.roster.push(P.sanitizeRosterKid(saved));
    $("rosterName").value = "";
    renderRoster();
    paintEnrollment();
    syncPlanCounts();
    toast(`${saved.name} is on the roster.`);
  }

  async function saveKidsCap() {
    const cap = Number($("kidsCap") && $("kidsCap").value);
    if (!isAdmin()) {
      toast("An admin sets the kids class size.");
      return;
    }
    try {
      state.kidsEnrollment = await window.BJJ_API.send("PUT", "/api/kids-cap", { cap });
      paintEnrollment();
      renderHome();
      toast("Kids class size saved.");
    } catch (err) {
      toast(err.message || "Could not save the kids class size.");
    }
  }

  function openSheetEditor(id) {
    const sheet = state.uploads.find((item) => item.id === id);
    if (!sheet) return;
    $("sheetEditId").value = sheet.id;
    $("sheetEditTitle").value = sheet.title || sheet.name;
    $("sheetEditPrompts").value = (sheet.pins || []).map((pin) => pin.ask).join("\n");
    $("sheetModal").classList.add("open");
  }

  function closeSheetEditor() {
    $("sheetModal").classList.remove("open");
  }

  async function writeSheetPrompts(id, title, lines) {
    const sheet = state.uploads.find((item) => item.id === id);
    if (!sheet) return;
    const old = sheet.pins || [];
    sheet.title = String(title || sheet.name).trim().slice(0, 80) || sheet.name;
    sheet.pins = P.sanitizePins(
      lines.map((ask, index) => {
        const pin = { n: index + 1, ask };
        if (old[index] && old[index].from && old[index].to) {
          pin.from = old[index].from;
          pin.to = old[index].to;
        }
        return pin;
      })
    );
    await saveUpload(sheet);
    renderSheet();
    renderSheetList();
  }

  function exportedPlan() {
    if (!state.plan) return state.plan;
    const settings = readSettings();
    return {
      ...state.plan,
      settings: {
        ...(state.plan.settings || {}),
        instructor: settings.instructor,
        instructorId: settings.instructorId,
        helper: settings.helper,
        assistants: settings.assistants,
        assistantIds: settings.assistantIds,
      },
    };
  }

  async function exportBackup() {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      custom: state.custom,
      disabled: state.disabled,
      pinned: state.pinned,
      reps: state.reps,
      settings: readSettings(),
      plan: exportedPlan(),
      uploads: state.uploads,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "grace-bjj-kids-backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Exported a full backup.");
  }

  function importLibrary(data, opts = {}) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, reason: "That file is not a planner backup." };
    }
    const incoming = Array.isArray(data.custom) ? data.custom : [];
    const builtins = builtinIds();
    const seen = new Set(opts.replace ? [] : state.custom.map((activity) => activity.id));
    const nextCustom = opts.replace ? [] : state.custom.slice();
    let kept = 0;
    let skipped = 0;
    let remapped = 0;
    let firstSkip = "";
    incoming.forEach((raw) => {
      if (!raw || typeof raw !== "object") {
        skipped += 1;
        return;
      }
      let id = P.cleanId(raw.id);
      let force = false;
      if (!id || builtins.has(id) || seen.has(id)) force = true;
      const result = P.sanitizeActivity(force ? { ...raw, id: "" } : raw, builtins);
      if (!result.ok) {
        skipped += 1;
        if (!firstSkip) firstSkip = result.reason;
        return;
      }
      if (force || result.remapped) remapped += 1;
      seen.add(result.activity.id);
      const idx = nextCustom.findIndex((activity) => activity.id === result.activity.id);
      if (idx >= 0) nextCustom[idx] = result.activity;
      else nextCustom.push(result.activity);
      kept += 1;
    });
    state.custom = nextCustom;
    if (opts.replace || data.disabled) state.disabled = P.sanitizeIdList(data.disabled);
    if (opts.replace || data.pinned) state.pinned = P.sanitizeIdList(data.pinned);
    if (data.reps && typeof data.reps === "object") {
      const reps = opts.replace ? {} : { ...state.reps };
      Object.entries(data.reps).forEach(([id, value]) => {
        const clean = P.cleanId(id);
        const n = Number(value);
        if (!clean || !Number.isFinite(n)) return;
        reps[clean] = P.clampInt(n, 1, 20, 1);
      });
      state.reps = reps;
    } else if (opts.replace) state.reps = {};
    if (!opts.skipAttendance && Array.isArray(data.roster)) {
      const roster = [];
      const rosterSeen = new Set();
      data.roster.forEach((raw) => {
        const kid = P.sanitizeRosterKid(raw);
        if (!kid || rosterSeen.has(kid.id)) return;
        rosterSeen.add(kid.id);
        roster.push(kid);
      });
      state.roster = roster;
    } else if (opts.replace && !opts.skipAttendance) state.roster = [];
    if (data.settings && typeof data.settings === "object" && !opts.fromLegacy) applySettings(data.settings);
    if (!opts.skipAttendance && data.progress && !opts.fromLegacy) state.progress = P.sanitizeProgress(data.progress);
    else if (opts.replace && !opts.skipAttendance && !opts.fromLegacy) state.progress = P.sanitizeProgress(null);
    if (data.plan && !opts.fromLegacy) {
      const plan = sanitizePlan(data.plan);
      if (plan) {
        state.plan = plan;
        state.preset = plan.mode === "toddler" ? "toddler" : "grace";
        if (plan.settings) applySettings(plan.settings);
      }
    }
    pruneReps();
    return { ok: true, kept, skipped, remapped, firstSkip };
  }

  function sanitizePlan(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (raw.mode !== "grace" && raw.mode !== "toddler") return null;
    if (!raw.settings || typeof raw.settings !== "object") return null;
    const plan = {
      mode: raw.mode,
      settings: raw.settings,
      startMinutes: P.clampInt(raw.startMinutes, 0, 24 * 60 - 1, 17 * 60 + 30),
      squeezed: !!raw.squeezed,
      headerTitle: String(raw.headerTitle || "").slice(0, 80),
      end: Number(raw.end) || 0,
      sessionId: P.cleanId(raw.sessionId) || "",
      liveSparring: !!raw.liveSparring,
      theme: raw.theme && typeof raw.theme === "object"
        ? {
            id: String(raw.theme.id || "").slice(0, 32),
            label: String(raw.theme.label || "").slice(0, 48),
            reason: String(raw.theme.reason || "").slice(0, 80),
            position: String(raw.theme.position || "").slice(0, 40),
            locked: !!raw.theme.locked,
          }
        : null,
    };
    if (raw.sparringChoice === "manual" || raw.sparringChoice === "default") {
      plan.sparringChoice = raw.sparringChoice;
      plan.sparringEnabled = !!raw.sparringEnabled;
    }
    if (typeof raw.sparringReason === "string") plan.sparringReason = raw.sparringReason.slice(0, 120);
    ["opening", "warmup", "base", "lesson", "games", "water", "water1", "water2", "sparring", "finish"].forEach((key) => {
      if (raw[key] && typeof raw[key] === "object") plan[key] = raw[key];
    });
    return plan;
  }

  async function importUploads(rows) {
    if (!Array.isArray(rows)) return 0;
    let count = 0;
    for (const raw of rows) {
      const sheet = sanitizeUpload(raw);
      if (!sheet) continue;
      const existing = state.uploads.findIndex((item) => item.id === sheet.id);
      if (existing >= 0) state.uploads[existing] = sheet;
      else state.uploads.push(sheet);
      try {
        await saveUpload(sheet);
      } catch (err) {
        console.warn(err);
      }
      count += 1;
    }
    return count;
  }

  function groupForAge(age) {
    const n = Number(age);
    if (!Number.isFinite(n)) return null;
    if (n >= 3 && n <= 6) return DATA.ageGroups.mite || null;
    if (n >= 7 && n <= 10) return DATA.ageGroups.upper || null;
    return null;
  }

  function groupText(group, age) {
    if (group && group.range && group.label) return `${group.range} ${group.label}`;
    if (age != null && age !== "") return `Age ${age}`;
    return "";
  }

  function stripeText(kid) {
    const stripes = P.clampInt(kid.stripes, 0, 4, 0);
    return stripes === 0 ? "no stripes" : `${stripes} stripe${stripes === 1 ? "" : "s"}`;
  }

  function techniquesOf(plan) {
    return (plan?.lesson?.items || [])
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        id: item.id,
        name: item.name,
        position: item.position || "",
        theme: item.theme || plan.theme?.id || "",
      }))
      .filter((item) => item.id && item.name);
  }

  function gameName(plan) {
    return (plan?.games?.items || [])
      .filter((item) => item && item.name)
      .map((item) => item.name)
      .join(", ");
  }

  function blankClass(date, age) {
    const plan = state.plan;
    const match = plan && plan.mode === "grace" && plan.settings.date === date && plan.settings.ageGroup === age;
    return {
      id: match && plan.sessionId ? plan.sessionId : uid(),
      date,
      ageGroup: age,
      theme: match ? plan.theme?.id || "" : "",
      themeLabel: match ? plan.theme?.label || "" : "",
      techniques: match ? techniquesOf(plan) : [],
      game: match ? gameName(plan) : "",
      attended: [],
      taught: false,
    };
  }

  function classFor(date, age) {
    return state.progress.classes.find((entry) => entry.date === date && entry.ageGroup === age) || null;
  }

  function ensureClass(date, age) {
    let entry = classFor(date, age);
    if (!entry) {
      entry = blankClass(date, age);
      state.progress.classes.push(entry);
    }
    return entry;
  }

  function setLevel(kidId, techId, level) {
    if (!P.LEVELS.includes(level)) return;
    state.progress.levels[kidId] = state.progress.levels[kidId] || {};
    state.progress.levels[kidId][techId] = level;
    renderHome();
  }

  function applyIntroduced(entry) {
    (entry.techniques || []).forEach((tech) => {
      if (!P.techniqueCountsForProgress(tech)) return;
      entry.attended.forEach((kidId) => {
        if (isOwnRecord(state.roster.find((kid) => kid.id === kidId))) return;
        const have = state.progress.levels[kidId] && state.progress.levels[kidId][tech.id];
        if (!have) setLevel(kidId, tech.id, "introduced");
      });
    });
  }

  function reviewKey(date, age) {
    return `${date || ""}|${age || ""}`;
  }

  function skipIsActive(skip) {
    if (!skip || !P.SKIP_REASONS.includes(skip.reason)) return false;
    if (skip.reason === "other" && !String(skip.note || "").trim()) return false;
    return true;
  }

  function captureBaseline(techId) {
    if (!state.reviewBaseline || !techId || state.reviewBaseline.levels[techId]) return;
    const levels = {};
    state.roster.forEach((kid) => {
      const level = (state.progress.levels[kid.id] || {})[techId] || "";
      if (level) levels[kid.id] = level;
    });
    state.reviewBaseline.levels[techId] = levels;
  }

  function ensureReviewSession(date, age, planned) {
    const key = reviewKey(date, age);
    if (!state.reviewBaseline || state.reviewBaseline.key !== key) {
      state.reviewBaseline = { key, levels: {} };
    }
    (planned || []).forEach((tech) => captureBaseline(tech.id));
    if (!state.reviewDraft || state.reviewDraft.key !== key) {
      const entry = classFor(date, age);
      const skips = {};
      const offScript = [];
      const plannedIds = new Set((planned || []).map((tech) => tech.id));
      ((entry && entry.techniques) || []).forEach((tech) => {
        if (!tech) return;
        if (tech.offScript) {
          offScript.push({
            id: tech.id,
            name: tech.name,
            position: tech.position || "",
            theme: tech.theme || "",
            note: tech.note || "",
          });
          captureBaseline(tech.id);
          return;
        }
        if (plannedIds.has(tech.id) && tech.skipped && P.SKIP_REASONS.includes(tech.skipReason)) {
          skips[tech.id] = { reason: tech.skipReason, note: tech.skipNote || "" };
        }
      });
      state.reviewDraft = {
        key,
        skips,
        offScript,
        present: null,
        startAttended: entry && Array.isArray(entry.attended) ? entry.attended.slice() : [],
        startTaught: Boolean(entry && entry.taught),
      };
    }
  }

  function techniqueTaughtElsewhere(techId, kidId, date, age) {
    return state.progress.classes.some((entry) => {
      if (!entry || !entry.taught) return false;
      if (entry.date === date && entry.ageGroup === age) return false;
      if (!Array.isArray(entry.attended) || !entry.attended.includes(kidId)) return false;
      return (entry.techniques || []).some((tech) => tech && tech.id === techId && !tech.skipped && !tech.offScript);
    });
  }

  async function writeReviewLevel(kidId, techId, level) {
    if (level) {
      await window.BJJ_API.send("PUT", "/api/levels", { studentId: kidId, techId, level });
      setLevel(kidId, techId, level);
      return;
    }
    await window.BJJ_API.send("DELETE", "/api/levels", { studentId: kidId, techId });
    if (state.progress.levels[kidId]) {
      delete state.progress.levels[kidId][techId];
      if (!Object.keys(state.progress.levels[kidId]).length) delete state.progress.levels[kidId];
    }
    renderHome();
  }

  async function releaseSkippedProgress(techId, opts) {
    const plan = state.plan;
    if (!plan || !plan.settings || !techId) return;
    const date = plan.settings.date || "";
    const age = plan.settings.ageGroup;
    const base = (state.reviewBaseline && state.reviewBaseline.levels[techId]) || {};
    const revertIntroduced = !opts || opts.revertIntroduced !== false;
    let blocked = false;
    for (const kid of state.roster) {
      const had = base[kid.id] || "";
      const now = (state.progress.levels[kid.id] || {})[techId] || "";
      const elsewhere = revertIntroduced ? techniqueTaughtElsewhere(techId, kid.id, date, age) : true;
      const target = P.levelAfterSkip(now, had, elsewhere);
      if (target === (P.canonicalLevel(now) || "")) continue;
      if (isOwnRecord(kid)) {
        blocked = true;
        continue;
      }
      try {
        await writeReviewLevel(kid.id, techId, target);
      } catch (err) {
        const message = err && err.message ? err.message : "";
        if (/another staff member/i.test(message)) {
          blocked = true;
          continue;
        }
        throw err;
      }
    }
    if (blocked) toast("Ask another staff member to update your record.");
  }

  function techniquesForReviewSave(plan) {
    const draft = state.reviewDraft || { skips: {}, offScript: [] };
    const planned = techniquesOf(plan).map((tech) => {
      const skip = draft.skips[tech.id];
      const row = { id: tech.id, name: tech.name, position: tech.position || "", theme: tech.theme || "" };
      if (skipIsActive(skip)) {
        row.skipped = true;
        row.skipReason = skip.reason;
        if (skip.reason === "other") row.skipNote = String(skip.note || "").trim().slice(0, 160);
      }
      return row;
    });
    const off = (draft.offScript || [])
      .map((item) => {
        const row = {
          id: item.id,
          name: String(item.name || "").trim().slice(0, 80),
          position: item.position || "",
          theme: item.theme || "",
          offScript: true,
        };
        const note = String(item.note || "").trim().slice(0, 160);
        if (note) row.note = note;
        return row;
      })
      .filter((item) => item.id && item.name);
    return planned.concat(off);
  }

  function incompleteOtherSkip(plan) {
    const draft = state.reviewDraft;
    if (!draft) return false;
    return techniquesOf(plan).some((tech) => {
      const skip = draft.skips[tech.id];
      return skip && skip.reason === "other" && !String(skip.note || "").trim();
    });
  }

  function classReviewLines(entry) {
    if (!entry) return [];
    const skipped = [];
    const off = [];
    (entry.techniques || []).forEach((tech) => {
      if (!tech || !tech.name) return;
      if (tech.offScript) off.push(tech);
      else if (tech.skipped) skipped.push(tech);
    });
    const lines = [];
    if (skipped.length) {
      const bits = skipped.map((tech) => {
        const why = P.skipReasonLabel(tech.skipReason) || "Skipped";
        const note = tech.skipReason === "other" && tech.skipNote ? `: ${tech.skipNote}` : "";
        return `${tech.name} (${why}${note})`;
      });
      lines.push(`Skipped: ${bits.join("; ")}.`);
    }
    if (off.length) {
      const bits = off.map((tech) => (tech.note ? `${tech.name} — ${tech.note}` : tech.name));
      lines.push(`Off script: ${bits.join("; ")}.`);
    }
    return lines;
  }

  function classSummarySection(plan) {
    if (!plan || !plan.settings || plan.mode !== "grace") return "";
    const lines = classReviewLines(classFor(plan.settings.date, plan.settings.ageGroup));
    if (!lines.length) return "";
    return `<section class="block class-summary">
      <h2 class="block-title">Class summary</h2>
      ${lines.map((line) => `<p>${esc(line)}</p>`).join("")}
    </section>`;
  }

  function skippedFlagHtml(section, id) {
    if (section !== "lesson" || !id || !state.plan || !state.plan.settings || state.plan.mode !== "grace") return "";
    const ids = P.skippedLastClassIds(state.progress.classes, state.plan.settings.ageGroup, state.plan.settings.date || "");
    if (!ids.includes(String(id))) return "";
    return `<span class="skipped-flag">Skipped last class</span>`;
  }

  function restoreReviewFocus() {
    const focus = state.reviewFocus;
    state.reviewFocus = null;
    if (!focus) return;
    let el = null;
    if (focus.kind === "off-text") el = $("offScriptText");
    else if (focus.id) {
      const safe = String(focus.id).replace(/[^A-Za-z0-9_-]/g, "");
      if (focus.kind === "skip-note") el = document.querySelector(`#reviewView [data-skip-note="${safe}"]`);
      else if (focus.kind === "off-note") el = document.querySelector(`#reviewView [data-off-note="${safe}"]`);
      else if (focus.kind === "skip") el = document.querySelector(`#reviewView [data-skip-tech="${safe}"]`);
    }
    if (!el) return;
    el.focus();
    if (focus.kind === "skip-note" || focus.kind === "off-note") {
      const pos = Number(focus.pos);
      if (Number.isFinite(pos)) {
        try { el.setSelectionRange(pos, pos); } catch (err) { /* a replaced input can reject a range */ }
      }
    }
  }

  /* Who counts as here: a tap made this review, else the saved check-ins, else the whole class. */
  function reviewPresentSet(entry, classKids, attendOverride) {
    if (attendOverride) return attendOverride;
    const draft = state.reviewDraft;
    if (draft && Array.isArray(draft.present)) return new Set(draft.present);
    const ids = entry && Array.isArray(entry.attended) ? entry.attended : [];
    return new Set(ids.length ? ids : classKids.map((kid) => kid.id));
  }

  /* A kid who is not here must not keep marks from this review. Put back what the level was when the
     review opened. If the saved class already had them, also undo the Introduced that save gave them. */
  async function dropReviewMarks(kidId) {
    const plan = state.plan;
    const kid = state.roster.find((item) => item.id === kidId);
    const draft = state.reviewDraft;
    if (!plan || !plan.settings || !kid || !draft || isOwnRecord(kid)) return 0;
    const date = plan.settings.date || "";
    const age = plan.settings.ageGroup;
    const wasSaved = draft.startTaught && draft.startAttended.includes(kidId);
    const offIds = new Set((draft.offScript || []).map((item) => item.id));
    const ids = techniquesOf(plan)
      .filter((tech) => !skipIsActive(draft.skips[tech.id]))
      .map((tech) => tech.id)
      .concat([...offIds]);
    let changed = 0;
    for (const techId of ids) {
      const base = state.reviewBaseline && state.reviewBaseline.levels[techId];
      if (!base) continue;
      const had = base[kidId] || "";
      const now = (state.progress.levels[kidId] || {})[techId] || "";
      const elsewhere = wasSaved && !offIds.has(techId) ? techniqueTaughtElsewhere(techId, kidId, date, age) : true;
      const target = P.levelAfterSkip(now, had, elsewhere);
      if (target === (P.canonicalLevel(now) || "")) continue;
      await writeReviewLevel(kidId, techId, target);
      changed += 1;
    }
    return changed;
  }

  async function toggleReviewAttend(kidId) {
    const plan = state.plan;
    if (!kidId || !plan || plan.mode !== "grace" || !state.reviewDraft) return;
    const present = new Set([...document.querySelectorAll("#reviewView .chip.on")].map((btn) => btn.dataset.attend));
    const nowHere = !present.has(kidId);
    if (nowHere) present.add(kidId);
    else present.delete(kidId);
    state.reviewDraft.present = [...present];
    renderReview(present);
    if (nowHere) return;
    try {
      const changed = await dropReviewMarks(kidId);
      if (changed) {
        const kid = state.roster.find((item) => item.id === kidId);
        toast(`Cleared the marks from this class for ${kid ? kid.name : "that student"}.`);
        renderReview();
      }
    } catch (err) {
      toast(err.message || "Could not clear that student's marks.");
      resync().catch(() => {});
    }
  }

  /* Edit class: the plan is the class. Send staff to the plan view with a bar that brings them back. */
  function startEditClass() {
    const plan = state.plan;
    if (!plan || plan.mode !== "grace" || !plan.settings) {
      toast("Build a class plan first.");
      return;
    }
    if (state.reviewDraft) {
      state.reviewDraft.present = [...document.querySelectorAll("#reviewView .chip.on")].map((btn) => btn.dataset.attend);
    }
    state.editFromReview = true;
    setView("plan");
    const bar = $("editReturnBar");
    const tools = document.querySelector(".toolbar");
    if (bar && tools) {
      const lift = bar.getBoundingClientRect().height + 70;
      window.scrollTo(0, Math.max(0, tools.getBoundingClientRect().top + window.scrollY - lift));
    }
  }

  /* Coming back with a new date or age group is a different class. Carry what was typed into it
     unless that class already has a saved record. */
  function carryReviewDraft() {
    state.editFromReview = false;
    const plan = state.plan;
    const draft = state.reviewDraft;
    if (!plan || !plan.settings || !draft) return;
    const key = reviewKey(plan.settings.date || "", plan.settings.ageGroup);
    if (key === draft.key || classFor(plan.settings.date || "", plan.settings.ageGroup)) return;
    draft.key = key;
    draft.startAttended = [];
    draft.startTaught = false;
    state.reviewBaseline = null;
  }

  function reviewKidRows(techId, classKids) {
    return classKids
      .map((kid) => {
        const level = (state.progress.levels[kid.id] || {})[techId] || "";
        const own = isOwnRecord(kid);
        const buttons = P.LEVELS.map((id) => {
          const locked = own ? " disabled" : "";
          const title = own ? ` title="Ask another staff member to update your record."` : "";
          return `<button type="button" class="${level === id ? "on" : ""}"${locked}${title} data-level="${id}" data-kid="${esc(
            kid.id
          )}" data-tech="${esc(techId)}">${esc(LEVEL_LABEL[id])}</button>`;
        }).join("");
        return `<div class="kid-block"><strong>${esc(kid.name)}</strong><div class="level-row">${buttons}</div></div>`;
      })
      .join("");
  }

  function markAllHtml(tech) {
    return `<div class="mark-all btn-row" role="group" aria-label="Mark every student who was here for ${esc(tech.name)}">${P.LEVELS.map(
      (id) =>
        `<button type="button" class="ghost" data-mark-all="${esc(id)}" data-tech="${esc(tech.id)}">Mark all ${esc(LEVEL_LABEL[id])}</button>`
    ).join("")}</div>`;
  }

  function skipControlsHtml(tech, skip) {
    const reason = skip && skip.reason ? skip.reason : "";
    const active = skipIsActive(skip);
    const options = [["", "Taught"]]
      .concat(P.SKIP_REASONS.map((id) => [id, P.skipReasonLabel(id)]))
      .map(([id, label]) => `<option value="${esc(id)}"${id === reason ? " selected" : ""}>${esc(label)}</option>`)
      .join("");
    const note =
      reason === "other"
        ? `<input type="text" maxlength="160" data-skip-note="${esc(tech.id)}" value="${esc(
            (skip && skip.note) || ""
          )}" placeholder="Note" aria-label="Note for ${esc(tech.name)}" />`
        : "";
    const undo = active
      ? `<button type="button" class="ghost" data-undo-skip="${esc(tech.id)}">Undo skip</button>`
      : "";
    const why = active ? P.skipReasonLabel(reason) : "";
    const noteBit = active && reason === "other" && skip && skip.note ? `: ${skip.note}` : "";
    return `<div class="review-controls">
        <label>Status
          <select data-skip-tech="${esc(tech.id)}" aria-label="Skip ${esc(tech.name)}">${options}</select>
        </label>
        ${note}
        ${undo}
      </div>
      ${active ? `<p class="hint">Skipped · ${esc(why)}${esc(noteBit)}. This does not move anyone's progress.</p>` : ""}`;
  }

  function offScriptSectionHtml(classKids, age, plannedIds) {
    const items = (state.reviewDraft && state.reviewDraft.offScript) || [];
    const used = new Set(items.map((item) => item.id));
    const library = pool("lesson", age).filter((item) => item && !plannedIds.has(item.id) && !used.has(item.id));
    const options =
      `<option value="">Library</option>` +
      library.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
    const cards = items
      .map(
        (item) => `<article class="off-card">
          <div class="off-head">
            <strong>${esc(item.name)}${item.position ? ` · ${esc(item.position)}` : ""}</strong>
            <button type="button" class="ghost" data-off-remove="${esc(item.id)}">Remove</button>
          </div>
          <label class="off-note">Note
            <input type="text" maxlength="160" data-off-note="${esc(item.id)}" value="${esc(item.note || "")}" placeholder="Optional" aria-label="Note for ${esc(item.name)}" />
          </label>
          ${reviewKidRows(item.id, classKids)}
        </article>`
      )
      .join("");
    return `<section class="off-script">
        <h3>Off script</h3>
        <p class="hint">What you taught that was not on the plan. A level is optional.</p>
        ${cards}
        <div class="off-add">
          <input type="text" id="offScriptText" maxlength="80" placeholder="Technique name" aria-label="Off script technique" />
          <button type="button" class="ghost" id="offScriptAdd">Add</button>
          <select id="offScriptLibrary" aria-label="Technique from the library">${options}</select>
          <button type="button" class="ghost" id="offScriptLibraryAdd">Add from library</button>
        </div>
      </section>`;
  }

  function addOffScript(item) {
    const draft = state.reviewDraft;
    if (!draft || !item || !item.id || !item.name) return;
    if (draft.offScript.some((row) => row.id === item.id)) return;
    if (draft.offScript.length >= 8) {
      toast("Eight off-script techniques is the limit for one class.");
      return;
    }
    captureBaseline(item.id);
    draft.offScript.push(item);
    renderReview();
  }

  function addOffScriptText() {
    const input = $("offScriptText");
    const name = input ? input.value.trim() : "";
    if (!name) {
      toast("Type the technique you taught.");
      state.reviewFocus = { kind: "off-text" };
      renderReview();
      return;
    }
    addOffScript({
      id: `off-${Math.random().toString(36).slice(2, 10)}`,
      name: name.slice(0, 80),
      position: "",
      theme: "",
      note: "",
    });
  }

  function addOffScriptFromLibrary() {
    const select = $("offScriptLibrary");
    const id = select ? select.value : "";
    if (!id) {
      toast("Pick a technique from the library.");
      return;
    }
    const act = findActivity(id);
    if (!act) return;
    const planned = new Set(techniquesOf(state.plan).map((tech) => tech.id));
    if (planned.has(act.id)) {
      toast("That technique is already on the plan.");
      return;
    }
    addOffScript({
      id: act.id,
      name: act.name,
      position: act.position || "",
      theme: act.theme || "",
      note: "",
    });
  }

  async function setSkipReason(techId, reason) {
    const draft = state.reviewDraft;
    if (!draft) return;
    const prev = draft.skips[techId] || { reason: "", note: "" };
    const was = skipIsActive(prev);
    if (!reason) {
      delete draft.skips[techId];
    } else {
      prev.reason = reason;
      if (reason !== "other") prev.note = "";
      draft.skips[techId] = prev;
    }
    const now = skipIsActive(draft.skips[techId]);
    state.reviewFocus = { kind: reason === "other" ? "skip-note" : "skip", id: techId };
    if (!was && now) await releaseSkippedProgress(techId);
    renderReview();
  }

  async function setSkipNote(techId, note, pos) {
    const draft = state.reviewDraft;
    if (!draft) return;
    const prev = draft.skips[techId] || { reason: "", note: "" };
    const was = skipIsActive(prev);
    prev.note = note;
    draft.skips[techId] = prev;
    const now = skipIsActive(prev);
    if (was === now) return;
    state.reviewFocus = { kind: "skip-note", id: techId, pos };
    if (now) await releaseSkippedProgress(techId);
    renderReview();
  }

  function stripeHint(kid) {
    const levels = state.progress.levels[kid.id] || {};
    const top = P.LEVELS[P.LEVELS.length - 1];
    const own = Object.values(levels).filter((level) => level === top).length;
    const entries = attendanceEntries(kid);
    const attended = entries.filter((item) => item.taught).length;
    const needOwn = state.progress.stripe.own;
    const needAttend = state.progress.stripe.attend;
    return {
      own,
      attended,
      checkedIn: entries.length,
      needOwn,
      needAttend,
      ready: own >= needOwn && attended >= needAttend,
    };
  }

  const LEVEL_LABEL = P.LEVEL_LABELS;

  function setView(view) {
    if (state.program === "adult" && (view === "plan" || view === "review")) view = "progress";
    if (state.editFromReview && view === "review") carryReviewDraft();
    if (state.editFromReview && view !== "plan") state.editFromReview = false;
    const editing = Boolean(state.editFromReview && view === "plan");
    if ($("editReturnBar")) $("editReturnBar").classList.toggle("hidden", !editing);
    document.body.classList.toggle("editing-class", editing);
    if (view !== "checkin") stopCamera();
    if (view !== "cards" && $("cardView")) {
      state.cardLayout = "";
      $("cardView").innerHTML = "";
    }
    state.view = view;
    document.body.dataset.staffView = view;
    document.body.classList.remove("menu-open");
    if ($("menuToggle")) $("menuToggle").setAttribute("aria-expanded", "false");
    document.querySelectorAll("#viewSwitch button").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.view === view);
    });
    $("planWrap").classList.toggle("hidden", view !== "plan");
    if ($("homeSummary")) $("homeSummary").classList.toggle("hidden", view !== "plan");
    const toolbar = document.querySelector(".toolbar");
    if (toolbar) toolbar.classList.toggle("hidden", view !== "plan");
    $("reviewView").classList.toggle("hidden", view !== "review");
    $("progressView").classList.toggle("hidden", view !== "progress");
    $("checkinView").classList.toggle("hidden", view !== "checkin");
    if ($("calendarView")) $("calendarView").classList.toggle("hidden", view !== "calendar");
    $("cardView").classList.toggle("hidden", view !== "cards");
    if ($("printTheseBtn")) $("printTheseBtn").classList.toggle("hidden", view !== "cards");
    if (view === "review") runPanel("Review", () => renderReview());
    if (view === "progress") runPanel("Progress", () => renderProgress());
    if (view === "checkin") {
      if (!$("checkinDate").value) $("checkinDate").value = $("date").value || nextMeetingIso(new Date());
      cameraHelp();
      renderCheckinList();
      renderCardRecords();
      refreshCards();
    }
    if (view === "calendar") renderClassCalendar();
  }

  function normalizeCard(raw) {
    const code = P.cleanId(raw && raw.code);
    if (!code) return null;
    const status = ["unclaimed", "claimed", "retired"].includes(raw.status) ? raw.status : "unclaimed";
    return { code, status, studentId: P.cleanId(raw.studentId) || "" };
  }

  function rememberCard(card) {
    const next = normalizeCard(card);
    if (!next) return;
    const idx = state.cards.findIndex((item) => item.code === next.code);
    if (idx >= 0) state.cards[idx] = next;
    else state.cards.push(next);
  }

  async function refreshCards() {
    try {
      const body = await window.BJJ_API.send("GET", "/api/cards");
      state.cards = (body.cards || []).map(normalizeCard).filter(Boolean);
      renderCardRecords();
    } catch (err) {
      /* keep the cards from the last load */
    }
  }

  function renderReview(attendOverride) {
    const root = $("reviewView");
    const plan = state.plan;
    if (!root) return;
    if (!plan || plan.mode !== "grace" || !plan.settings) {
      root.innerHTML = `<h2>Review class</h2><p>Generate a Grace class, then mark who was here and where each technique landed.</p>`;
      return;
    }
    const date = plan.settings.date || "";
    const techs = techniquesOf(plan);
    ensureReviewSession(date, plan.settings.ageGroup, techs);
    const entry = classFor(date, plan.settings.ageGroup);
    const attendedIds = entry && Array.isArray(entry.attended) ? entry.attended : [];
    const classKids = P.sortByRank(state.roster).filter(
      (kid) => attendedIds.includes(kid.id) || P.kidFitsClass(kid.age, plan.settings.ageGroup)
    );
    const attended = reviewPresentSet(entry, classKids, attendOverride);
    const presentKids = classKids.filter((kid) => attended.has(kid.id));
    const chips = classKids.length
      ? classKids
          .map((kid) => {
            const on = attended.has(kid.id) ? " on" : "";
            return `<button type="button" class="chip${on}" data-attend="${esc(kid.id)}">${esc(kid.name)}</button>`;
          })
          .join("")
      : `<p>Add the roster, then check them in or tap who was here.</p>`;
    const absent = classKids.length - presentKids.length;
    const hereNote = !classKids.length
      ? ""
      : !presentKids.length
        ? `<p class="hint here-note">Nobody is selected. Tap the kids who were here to mark their techniques.</p>`
        : absent
          ? `<p class="hint here-note">${absent} not selected. They are left off the technique lists and get no credit.</p>`
          : "";
    const blocks = techs
      .map((tech) => {
        const skip = state.reviewDraft.skips[tech.id];
        const active = skipIsActive(skip);
        const mark = active ? `<span class="skip-mark">Skipped</span>` : "";
        const body = active || !presentKids.length ? "" : `${markAllHtml(tech)}${reviewKidRows(tech.id, presentKids)}`;
        return `<article class="review-tech${active ? " is-skipped" : ""}">
          <h3>${esc(tech.name)}${tech.position ? ` · ${esc(tech.position)}` : ""}${mark}</h3>
          ${skipControlsHtml(tech, skip)}
          ${body}
        </article>`;
      })
      .join("");
    const age = curriculumAge(plan.settings.ageGroup, plan.mode);
    const summaryLines = classReviewLines({ techniques: techniquesForReviewSave(plan) });
    const summary = summaryLines.length
      ? `<h3>Class summary</h3>${summaryLines.map((line) => `<p>${esc(line)}</p>`).join("")}`
      : "";
    root.innerHTML = `
      <h2>Review class</h2>
      <p>Teacher ${esc(instructorName() || "the teacher")} · ${esc(classLabel(plan.settings.ageGroup))}${plan.theme ? ` · ${esc(plan.theme.reason)}` : ""}${date ? ` · ${esc(date)}` : ""}</p>
      <div class="btn-row review-actions">
        <button type="button" class="ghost" id="editClassBtn">Edit class</button>
      </div>
      <div class="who-here">
        <h3>Who was here</h3>
        <div class="chip-row">${chips}</div>
      </div>
      ${hereNote}
      ${blocks}
      ${offScriptSectionHtml(presentKids, age, new Set(techs.map((tech) => tech.id)))}
      ${summary}
      <div class="btn-row">
        <button class="primary tap" type="button" id="saveClassBtn">Save class</button>
      </div>
      <p class="hint">Save marks the class taught and sets Introduced for anyone still blank who was here. A higher level you already tapped stays. Skipped techniques do not move progress.</p>`;
    restoreReviewFocus();
  }

  async function saveReviewedClass() {
    const plan = state.plan;
    if (!plan || plan.mode !== "grace") return;
    const date = plan.settings.date || $("date").value;
    if (!date) {
      toast("Put a date on the class first.");
      return;
    }
    const techs = techniquesOf(plan);
    ensureReviewSession(date, plan.settings.ageGroup, techs);
    if (incompleteOtherSkip(plan)) {
      toast("Add a note for Other.");
      return;
    }
    const keep = new Set(
      [...document.querySelectorAll("#reviewView .chip.on")].map((btn) => btn.dataset.attend)
    );
    try {
      for (const tech of techs) {
        if (skipIsActive(state.reviewDraft.skips[tech.id])) await releaseSkippedProgress(tech.id);
      }
      const entry = ensureClass(date, plan.settings.ageGroup);
      entry.id = plan.sessionId || entry.id;
      entry.theme = plan.theme?.id || "";
      entry.themeLabel = plan.theme?.label || "";
      entry.techniques = techniquesForReviewSave(plan);
      entry.game = gameName(plan);
      entry.taught = true;
      entry.attended = [...keep];
      applyIntroduced(entry);
      await pushClass(entry, false);
      (entry.techniques || []).forEach((tech) => {
        if (!P.techniqueCountsForProgress(tech)) return;
        entry.attended.forEach((kidId) => {
          if (isOwnRecord(state.roster.find((kid) => kid.id === kidId))) return;
          const level = state.progress.levels[kidId] && state.progress.levels[kidId][tech.id];
          if (level === "introduced") {
            window.BJJ_API.send("PUT", "/api/levels", { studentId: kidId, techId: tech.id, level: "introduced" }).catch((err) => {
              toast(err.message || "Could not save that level.");
              resync().catch(() => {});
            });
          }
        });
      });
      toast("Class saved. Taught techniques are at least Introduced. Skipped ones stay off progress.");
      if (state.reviewDraft) {
        state.reviewDraft.present = null;
        state.reviewDraft.startAttended = [...keep];
        state.reviewDraft.startTaught = true;
      }
      if (state.plan) renderPlan();
      renderReview(keep);
    } catch (err) {
      toast(err.message || "Could not save that class.");
      resync().catch(() => {});
    }
  }

  const PAST_AGES = [
    ["mite", "Mighty Mites 3–6"],
    ["upper", "Pee Wees 7–10"],
    ["toddler", "Toddler 3–5"],
  ];

  function pastAgeLabel(id) {
    if (P.isCombo(id)) return P.comboLabel(id);
    const found = PAST_AGES.find((pair) => pair[0] === id);
    if (found) return found[1];
    const key = P.normalizeAgeKey(id);
    const mapped = PAST_AGES.find((pair) => pair[0] === key);
    return mapped ? mapped[1] : classLabel(id);
  }

  function selectedPastAgeKey() {
    const boxes = [...document.querySelectorAll('#pastAge input[name="pastAge"]:checked')].map((box) => box.value);
    if (boxes.length === 1 && boxes[0] === "toddler") return "toddler";
    const grace = boxes.filter((id) => id !== "toddler");
    if (!grace.length) return boxes.includes("toddler") ? "toddler" : P.normalizeAgeKey(state.ageGroup);
    return P.ageKey(grace);
  }

  function pastCurriculumAge() {
    const key = selectedPastAgeKey();
    return curriculumAge(key);
  }

  function refreshPastClassFields() {
    const box = document.activeElement;
    if (box && box.name === "pastAge") {
      if (box.value === "toddler" && box.checked) {
        document.querySelectorAll('#pastAge input[name="pastAge"]').forEach((input) => {
          if (input !== box) input.checked = false;
        });
      } else if (box.checked) {
        const toddler = document.querySelector('#pastAge input[value="toddler"]');
        if (toddler) toddler.checked = false;
      }
      const checked = [...document.querySelectorAll('#pastAge input[name="pastAge"]:checked')];
      if (!checked.length) box.checked = true;
    }
    const age = pastCurriculumAge();
    const themes = themesForAge(age);
    const current = $("pastTheme") ? $("pastTheme").value : "";
    if ($("pastTheme")) {
      $("pastTheme").innerHTML =
        `<option value="">No theme</option>` +
        themes.map((theme) => `<option value="${esc(theme.id)}">${esc(theme.label)}</option>`).join("");
      if ([...$("pastTheme").options].some((option) => option.value === current)) $("pastTheme").value = current;
    }
    if ($("pastTechs")) $("pastTechs").innerHTML = pastTechMarkup(age, $("pastTheme") ? $("pastTheme").value : "");
    if ($("pastAttend")) {
      const on = [...document.querySelectorAll("#pastAttend .chip.on")]
        .map((btn) => btn.getAttribute("data-past-kid"))
        .filter(Boolean);
      $("pastAttend").innerHTML = attendanceChips(on, (kid) => `data-past-kid="${esc(kid.id)}"`, selectedPastAgeKey());
    }
  }

  function progressLevelButtons(kidId, techId, level) {
    return P.LEVELS.map(
      (id) =>
        `<button type="button" class="${level === id ? "on" : ""}" data-prog-level="${id}" data-prog-kid="${esc(
          kidId
        )}" data-prog-tech="${esc(techId)}">${esc(LEVEL_LABEL[id])}</button>`
    ).join("");
  }

  function pastTechMarkup(age, themeId) {
    if (!themeId) return `<p class="hint">Choose a theme to list techniques, or save the date and who was here.</p>`;
    const items = pool("lesson", age).filter((item) => lessonInTheme(item, themeId));
    if (!items.length) return `<p class="hint">No techniques for that theme in this class.</p>`;
    return `<div class="tech-checks">${items
      .map((item) => `<label class="check"><input type="checkbox" value="${esc(item.id)}" /> ${esc(item.name)}</label>`)
      .join("")}</div>`;
  }

  function attendanceChips(attended, attrFor, ageKey) {
    if (!state.roster.length) return `<p>Add the roster, then mark who was here.</p>`;
    const on = new Set(attended || []);
    const kids = P.sortByRank(state.roster).filter((kid) => on.has(kid.id) || P.kidFitsClass(kid.age, ageKey || ""));
    return `<div class="chip-row">${kids
      .map((kid) => {
        const selected = on.has(kid.id) ? " on" : "";
        const attrs = attrFor(kid);
        return `<button type="button" class="chip${selected}" ${attrs}>${esc(kid.name)}</button>`;
      })
      .join("")}</div>`;
  }

  function loggedClassesHtml() {
    const classes = state.progress.classes
      .filter((entry) => entry.date)
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.ageGroup.localeCompare(b.ageGroup)));
    if (!classes.length) return `<p>No classes logged yet.</p>`;
    return classes
      .map((entry) => {
        const taught = (entry.techniques || []).filter((tech) => tech && tech.name && !tech.skipped && !tech.offScript);
        const names = taught.map((tech) => tech.name);
        const lines = classReviewLines(entry);
        const count = entry.taught ? "Counts toward the stripe hint." : "Checked in, not marked taught yet.";
        return `<article class="past-log">
          <h3>${esc(entry.date)} · ${esc(pastAgeLabel(entry.ageGroup))}${entry.themeLabel ? ` · ${esc(entry.themeLabel)}` : ""}</h3>
          <p>${esc(count)}${names.length ? ` ${esc(names.join(", "))}.` : ""}${lines.length ? ` ${esc(lines.join(" "))}` : ""}</p>
          ${attendanceChips(entry.attended, (kid) => `data-class-kid="${esc(kid.id)}" data-class-id="${esc(entry.id)}"`, entry.ageGroup)}
          <div class="btn-row">
            <button class="primary" type="button" data-save-attend="${esc(entry.id)}">Save attendance</button>
            <button class="ghost" type="button" data-remove-class="${esc(entry.id)}">Remove class</button>
          </div>
        </article>`;
      })
      .join("");
  }

  function kidLevelEditor(kid) {
    const levels = state.progress.levels[kid.id] || {};
    const drafts = state.levelDrafts[kid.id] || [];
    const techIds = [...new Set(Object.keys(levels).concat(drafts))];
    const rows = techIds
      .map((techId) => {
        const info = techniqueInfo(techId);
        const name = info.name;
        const where = info.position;
        return `<div class="kid-block"><strong>${esc(name)}${where ? ` · ${esc(where)}` : ""}</strong><div class="level-row">${progressLevelButtons(
          kid.id,
          techId,
          levels[techId] || ""
        )}</div></div>`;
      })
      .join("");
    const grouped = groupForAge(kid.age);
    const age = grouped && grouped.id ? grouped.id : "mite";
    const known = new Set(techIds);
    const choices = pool("lesson", age).filter((item) => !known.has(item.id));
    const picker = choices.length
      ? `<div class="assistant-add"><select data-add-tech="${esc(kid.id)}" aria-label="Add a technique for ${esc(kid.name)}"><option value="">Add a technique</option>${choices
          .map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`)
          .join("")}</select><button class="ghost" type="button" data-add-tech-btn="${esc(kid.id)}">Add</button></div>`
      : "";
    return `${rows || "<p>No techniques logged yet.</p>"}${picker}<p class="hint">Tap a level to save it. Tap the highlighted level again to clear it.</p>`;
  }

  async function savePastClass() {
    const date = $("pastDate") && $("pastDate").value;
    const age = $("pastAge") ? selectedPastAgeKey() : state.ageGroup;
    if (!date) {
      setFormNote("pastNote", "Add the date of the class.");
      return;
    }
    const themeId = ($("pastTheme") && $("pastTheme").value) || "";
    const theme = (DATA.themes || []).find((item) => item.id === themeId);
    const techIds = [...document.querySelectorAll("#pastTechs input:checked")].map((input) => input.value);
    const techniques = techIds
      .map((id) => {
        const act = findActivity(id);
        if (!act) return null;
        return { id: act.id, name: act.name, position: act.position || "", theme: act.theme || themeId };
      })
      .filter(Boolean);
    const attended = [...document.querySelectorAll("#pastAttend .chip.on")].map((btn) => btn.getAttribute("data-past-kid"));
    const entry = ensureClass(date, age);
    const previous = Array.isArray(entry.techniques) ? entry.techniques : [];
    const skipById = {};
    previous.forEach((tech) => {
      if (tech && tech.skipped && !tech.offScript && tech.id) skipById[tech.id] = tech;
    });
    techniques.forEach((tech) => {
      const prev = skipById[tech.id];
      if (!prev) return;
      tech.skipped = true;
      tech.skipReason = prev.skipReason;
      if (prev.skipNote) tech.skipNote = prev.skipNote;
    });
    const seen = new Set(techniques.map((tech) => tech.id));
    const offScript = [];
    previous.forEach((tech) => {
      if (!tech || !tech.offScript || !tech.id || seen.has(tech.id)) return;
      seen.add(tech.id);
      offScript.push(tech);
    });
    entry.theme = themeId;
    entry.themeLabel = theme ? theme.label : "";
    entry.techniques = techniques.concat(offScript);
    entry.game = entry.game || "";
    entry.taught = true;
    entry.attended = attended.filter(Boolean);
    try {
      await pushClass(entry, false);
      setFormNote("pastNote", "Past class saved. It counts toward attendance.", true);
      toast("Past class saved.");
      renderProgress();
    } catch (err) {
      setFormNote("pastNote", err.message || "Could not save that class.");
      resync().catch(() => {});
    }
  }

  async function saveLoggedAttendance(classId) {
    const entry = state.progress.classes.find((item) => item.id === classId);
    if (!entry) return;
    entry.attended = [...document.querySelectorAll(`#progressView .chip.on[data-class-id="${classId}"]`)].map((btn) =>
      btn.getAttribute("data-class-kid")
    );
    try {
      await pushClass(entry, false);
      toast("Attendance updated.");
      renderProgress();
    } catch (err) {
      toast(err.message || "Could not update that class.");
      resync().catch(() => {});
    }
  }

  async function removeLoggedClass(classId) {
    const entry = state.progress.classes.find((item) => item.id === classId);
    if (!entry) return;
    if (!window.confirm(`Remove the class on ${entry.date}?`)) return;
    try {
      await window.BJJ_API.send("DELETE", `/api/classes/${classId}`);
      state.progress.classes = state.progress.classes.filter((item) => item.id !== classId);
      syncPlanCounts();
      toast("Class removed.");
      renderProgress();
    } catch (err) {
      toast(err.message || "Could not remove that class.");
      resync().catch(() => {});
    }
  }

  function stepBackStage(level) {
    const index = P.LEVELS.indexOf(level);
    if (index <= 0) return "";
    return P.LEVELS[index - 1];
  }

  async function setProgressLevel(kidId, techId, level) {
    const person = allStudents().find((item) => item.id === kidId);
    if (person && isOwnRecord(person)) {
      toast("Ask another staff member to update your record.");
      return;
    }
    const current = (state.progress.levels[kidId] || {})[techId] || "";
    const next = current === level ? stepBackStage(level) : level;
    try {
      if (!next) {
        if (state.progress.levels[kidId]) delete state.progress.levels[kidId][techId];
        await window.BJJ_API.send("DELETE", "/api/levels", { studentId: kidId, techId });
      } else {
        setLevel(kidId, techId, next);
        await window.BJJ_API.send("PUT", "/api/levels", { studentId: kidId, techId, level: next });
      }
      if (state.levelDrafts[kidId]) {
        state.levelDrafts[kidId] = state.levelDrafts[kidId].filter((id) => id !== techId);
      }
      renderProgress();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not save that level.");
      resync().catch(() => {});
    }
  }

  function sanitizeAdult(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = String(raw.name || "").trim().slice(0, 40);
    if (!name) return null;
    const belts = ["white", "blue", "purple", "brown", "black"];
    const belt = belts.includes(raw.belt) ? raw.belt : "white";
    const id = P.cleanId(raw.id);
    if (!id) return null;
    const waiver = raw.waiver && typeof raw.waiver === "object" ? raw.waiver : {};
    return {
      id,
      name,
      age: P.clampInt(raw.age, 11, 120, 18),
      belt,
      stripes: P.clampInt(raw.stripes, 0, 4, 0),
      program: "adult",
      parentToken: /^[A-Za-z0-9_-]{20,80}$/.test(String(raw.parentToken || "")) ? String(raw.parentToken) : "",
      pinSet: !!raw.pinSet,
      staffLink: staffLinkOf(raw),
      waiver: {
        signed: !!waiver.signed,
        signedOn: String(waiver.signedOn || "").slice(0, 10),
        signerName: String(waiver.signerName || "").slice(0, 120),
        waiverId: P.cleanId(waiver.waiverId) || "",
      },
    };
  }

  function staffLinkOf(raw) {
    const link = raw && raw.staffLink;
    if (!link || typeof link !== "object") return null;
    const userId = P.cleanId(link.userId);
    if (!userId) return null;
    return {
      userId,
      username: String(link.username || "").slice(0, 40),
      displayName: String(link.displayName || link.username || "").slice(0, 80),
    };
  }

  function isOwnRecord(person) {
    return !!(person && person.staffLink && state.session && person.staffLink.userId === state.session.id);
  }

  function rememberStudent(saved) {
    if (!saved || !saved.id) return null;
    if (saved.program === "adult") {
      const fresh = sanitizeAdult(saved);
      if (!fresh) return null;
      const index = state.rosterAdults.findIndex((item) => item.id === fresh.id);
      if (index >= 0) state.rosterAdults[index] = fresh;
      else state.rosterAdults.push(fresh);
      return fresh;
    }
    const kid = P.sanitizeRosterKid(saved);
    const index = state.roster.findIndex((item) => item.id === saved.id);
    if (kid && index >= 0) state.roster[index] = Object.assign({}, state.roster[index], kid);
    return kid;
  }

  async function saveRank(person, belt, stripes) {
    if (!person) return;
    if (isOwnRecord(person)) {
      toast("Ask another staff member to update your record.");
      renderRoster();
      renderAdultRoster();
      if (state.view === "progress") renderProgress();
      return;
    }
    try {
      const saved = await window.BJJ_API.send("POST", `/api/students/${person.id}/rank`, {
        belt,
        stripes: P.clampInt(stripes, 0, 4, person.stripes),
      });
      rememberStudent(saved);
      renderRoster();
      renderAdultRoster();
      if (state.view === "progress") renderProgress();
      if (state.view === "checkin") renderCheckinList();
      if (state.view === "cards" && state.openCardId === person.id) {
        const current = allStudents().find((item) => item.id === person.id);
        if (current) openCheckinCard(current);
      }
      if (state.plan) retimePlan();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not save that belt.");
      resync().catch(() => {});
    }
  }

  function attendanceDates(person) {
    if (!person) return [];
    if (person.program === "adult") {
      return (state.adultAttendance || [])
        .filter((entry) => Array.isArray(entry.attended) && entry.attended.includes(person.id) && entry.date)
        .map((entry) => entry.date)
        .filter((date, index, list) => list.indexOf(date) === index)
        .sort()
        .reverse();
    }
    return (state.progress.classes || [])
      .filter((entry) => Array.isArray(entry.attended) && entry.attended.includes(person.id) && entry.date)
      .map((entry) => entry.date)
      .filter((date, index, list) => list.indexOf(date) === index)
      .sort()
      .reverse();
  }

  /* One row per class date this kid was checked in to, newest first. taught is true when
     a class saved on that date counts toward the stripe hint. */
  function attendanceEntries(person) {
    if (!person) return [];
    const byDate = new Map();
    (state.progress.classes || []).forEach((entry) => {
      if (!entry || !entry.date || !Array.isArray(entry.attended) || !entry.attended.includes(person.id)) return;
      byDate.set(entry.date, Boolean(byDate.get(entry.date) || entry.taught));
    });
    return [...byDate.entries()]
      .map(([date, taught]) => ({ date, taught }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  async function saveAttendance(person, date, present) {
    if (!person || !date) {
      toast("Choose a class date.");
      return;
    }
    if (isOwnRecord(person)) {
      toast("Ask another staff member to update your record.");
      return;
    }
    try {
      const saved = await window.BJJ_API.send("POST", `/api/students/${person.id}/attendance`, { date, present });
      if (person.program === "adult") state.adultAttendance = saved.adultAttendance || state.adultAttendance;
      else if (Array.isArray(saved.classes)) saved.classes.forEach((entry) => replaceClass(entry));
      renderRoster();
      renderAdultRoster();
      if (state.view === "progress") renderProgress();
      if (state.view === "checkin") renderCheckinList();
      renderHome();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not update that check-in.");
      resync().catch(() => {});
    }
  }

  function allStudents() {
    return state.roster.concat(state.rosterAdults || []);
  }

  function adultLevel() {
    const levels = state.adultCurriculum && Array.isArray(state.adultCurriculum.levels) ? state.adultCurriculum.levels : [];
    return levels[0] || null;
  }

  function progressTopStage() {
    return P.LEVELS[P.LEVELS.length - 1];
  }

  function adultStageMap(studentId, levelId, classNumber) {
    const student = state.adultChecks[studentId] || {};
    const level = student[levelId] || {};
    const raw = level[String(classNumber)] || level[classNumber] || {};
    const top = progressTopStage();
    const map = {};
    if (Array.isArray(raw)) {
      raw.forEach((index) => {
        map[String(index)] = top;
      });
      return map;
    }
    Object.entries(raw).forEach(([index, stage]) => {
      const canonical = P.canonicalLevel(stage);
      if (canonical) map[String(index)] = canonical;
    });
    return map;
  }

  function adultStage(studentId, levelId, classNumber, index) {
    return adultStageMap(studentId, levelId, classNumber)[String(index)] || "";
  }

  function adultClassDone(studentId, level, item) {
    const map = adultStageMap(studentId, level.id, item.number);
    const names = Array.isArray(item.techniques) ? item.techniques : [];
    const top = progressTopStage();
    return names.length > 0 && names.every((_name, index) => map[String(index)] === top);
  }

  function adultProgressLine(student) {
    const level = adultLevel();
    if (!level) return "No adult curriculum is loaded.";
    // This list is white-to-blue only. Blue and higher must not read as "toward blue belt."
    if (adultBelts().indexOf(student && student.belt) >= 1) return "";
    const classes = Array.isArray(level.classes) ? level.classes : [];
    if (!classes.length) return "";
    const done = classes.filter((item) => adultClassDone(student.id, level, item)).length;
    return `${done} of ${classes.length} curriculum classes mastered toward blue belt.`;
  }

  function renderAdultRoster() {
    const list = $("adultRosterList");
    if (!list) return;
    const people = state.rosterAdults.slice().sort((a, b) => a.name.localeCompare(b.name));
    list.innerHTML = people.length
      ? people
          .map((person) => {
            const waiver = person.waiver && person.waiver.signed
              ? `Waiver signed ${esc(person.waiver.signedOn)} by ${esc(person.waiver.signerName)}.`
              : "No signed waiver.";
            const staffLine = person.staffLink && person.staffLink.displayName
              ? `<p class="staff-member-line">Staff · ${esc(person.staffLink.displayName)}</p>`
              : "";
            const own = isOwnRecord(person)
              ? `<p class="own-record-note">Ask another staff member to update your record.</p>`
              : rankEditorHtml(person);
            const curriculum = adultProgressLine(person);
            const curriculumHtml = curriculum ? `<p class="adult-count">${esc(curriculum)}</p>` : "";
            const waiverBtn = person.waiver && person.waiver.signed && person.waiver.waiverId
              ? `<button type="button" data-roster="waiver">View / print waiver</button>`
              : "";
            return `<article class="kid-block" data-id="${esc(person.id)}">
              <h3>${esc(person.name)}</h3>
              ${staffLine}
              ${own}
              ${curriculumHtml}
              <p>${waiver}</p>
              ${waiverBtn}
            </article>`;
          })
          .join("")
      : "<p>No adult students yet.</p>";
  }

  function lessonAgeForKid(kid) {
    const grouped = groupForAge(kid.age);
    if (grouped && grouped.id) return grouped.id;
    return Number(kid.age) >= 7 ? "upper" : "mite";
  }

  function kidMoves(kid) {
    const age = lessonAgeForKid(kid);
    const levels = state.progress.levels[kid.id] || {};
    const seen = new Set();
    const moves = [];
    pool("lesson", age).forEach((item) => {
      seen.add(item.id);
      moves.push({
        id: item.id,
        name: item.name,
        group: item.position || "Other",
        stage: P.canonicalLevel(levels[item.id]) || "",
      });
    });
    Object.keys(levels).forEach((id) => {
      if (seen.has(id)) return;
      const info = techniqueInfo(id);
      moves.push({
        id,
        name: info.name,
        group: info.position || "Logged",
        stage: P.canonicalLevel(levels[id]) || "",
      });
    });
    return moves;
  }

  function kidTechniqueStats(kid) {
    const moves = kidMoves(kid);
    const top = progressTopStage();
    return { mastered: moves.filter((move) => move.stage === top).length, total: moves.length };
  }

  function adultGroups(person) {
    const level = adultLevel();
    if (!level) return [];
    return (level.classes || []).map((item) => ({
      title: `Class ${item.number}`,
      classNumber: item.number,
      rows: (item.techniques || []).map((name, index) => ({
        id: String(index),
        name,
        group: `Class ${item.number}`,
        classNumber: item.number,
        index,
        stage: adultStage(person.id, level.id, item.number, index),
      })),
    }));
  }

  function groupMoves(moves) {
    const groups = [];
    const index = new Map();
    moves.forEach((move) => {
      const title = move.group || "Other";
      if (!index.has(title)) {
        const group = { title, rows: [] };
        index.set(title, group);
        groups.push(group);
      }
      index.get(title).rows.push(move);
    });
    return groups;
  }

  function studentGroups(person) {
    return state.program === "adult" ? adultGroups(person) : groupMoves(kidMoves(person));
  }

  function tallyStages(stages) {
    const counts = {};
    P.LEVELS.forEach((id) => {
      counts[id] = 0;
    });
    let none = 0;
    stages.forEach((stage) => {
      if (Object.prototype.hasOwnProperty.call(counts, stage)) counts[stage] += 1;
      else none += 1;
    });
    return { counts, none };
  }

  function tallyText(tally) {
    const parts = P.LEVELS.filter((id) => tally.counts[id]).map((id) => `${tally.counts[id]} ${LEVEL_LABEL[id]}`);
    if (tally.none) parts.push(`${tally.none} not started`);
    return parts.join(" · ") || "No moves yet";
  }

  function progressFraction(person) {
    if (state.program === "adult") {
      const level = adultLevel();
      const total = level && Array.isArray(level.classes) ? level.classes.length : 0;
      if (!total) return 0;
      const done = (level.classes || []).filter((item) => adultClassDone(person.id, level, item)).length;
      return done / total;
    }
    const stats = kidTechniqueStats(person);
    return stats.total ? stats.mastered / stats.total : 0;
  }

  function progressPeople() {
    const adults = state.program === "adult";
    let people = (adults ? state.rosterAdults : state.roster).slice();
    const filter = state.progressFilter;
    if (!adults && filter === "mite") people = people.filter((kid) => kid.age >= 3 && kid.age <= 6);
    if (!adults && filter === "upper") people = people.filter((kid) => kid.age >= 7 && kid.age <= 10);
    if (adults && filter === "youth") people = people.filter((person) => person.age >= 11 && person.age <= 17);
    if (adults && filter === "grown") people = people.filter((person) => person.age >= 18);
    people.sort((a, b) => {
      if (state.progressSort === "progress") {
        const diff = progressFraction(b) - progressFraction(a);
        if (diff) return diff;
      }
      return a.name.localeCompare(b.name);
    });
    return people;
  }

  function progressToolsHtml() {
    const filters = state.program === "adult"
      ? [["all", "All"], ["youth", "11–17"], ["grown", "18+"]]
      : [["all", "All"], ["mite", "3–6 Mighty Mites"], ["upper", "7–10 Pee Wees"]];
    const chip = (attr, id, label, on) =>
      `<button type="button" class="chip${on ? " on" : ""}" ${attr}="${esc(id)}">${esc(label)}</button>`;
    return `<div class="progress-tools">
      <div class="chip-row" role="group" aria-label="Layout">
        ${chip("data-progress-mode", "overview", "Overview", state.progressMode === "overview")}
        ${chip("data-progress-mode", "matrix", "Matrix", state.progressMode === "matrix")}
      </div>
      <div class="chip-row" role="group" aria-label="Filter">
        ${filters.map(([id, label]) => chip("data-progress-filter", id, label, state.progressFilter === id)).join("")}
      </div>
      <div class="chip-row" role="group" aria-label="Sort">
        ${chip("data-progress-sort", "name", "Name", state.progressSort === "name")}
        ${chip("data-progress-sort", "progress", "Progress", state.progressSort === "progress")}
      </div>
    </div>`;
  }

  function rosterRowHtml(person) {
    const pct = Math.round(progressFraction(person) * 100);
    const belt = `${P.beltLabel(person.belt)} · ${stripeText(person)}`;
    let count = "";
    let sub = "";
    if (state.program === "adult") {
      const mastered = adultProgressLine(person).replace(/\.$/, "");
      const attended = attendanceDates(person).length;
      const attendedLabel = `${attended} ${attended === 1 ? "class" : "classes"} attended`;
      if (mastered) {
        count = mastered;
        sub = attendedLabel;
      } else {
        count = attendedLabel;
      }
    } else {
      const stats = kidTechniqueStats(person);
      const hint = stripeHint(person);
      count = `${stats.mastered}/${stats.total} techniques`;
      sub = `${hint.attended} of ${hint.needAttend} taught classes`;
    }
    return `<button type="button" class="roster-row" data-open-student="${esc(person.id)}">
      <span class="roster-main"><span class="roster-name">${esc(person.name)}</span><span class="roster-meta">${esc(belt)}</span></span>
      <span class="roster-meter" aria-hidden="true"><span style="width:${pct}%"></span></span>
      <span class="roster-count">${esc(count)}${sub ? `<span class="roster-sub">${esc(sub)}</span>` : ""}</span>
    </button>`;
  }

  function matrixCell(personId, label, kind) {
    return `<td><button type="button" class="matrix-hit ${kind}" data-open-student="${esc(personId)}" aria-label="${esc(label)}"><span class="matrix-mark"></span></button></td>`;
  }

  function kidMatrixHtml(people) {
    const columns = [];
    const seen = new Set();
    people.forEach((kid) => {
      kidMoves(kid).forEach((move) => {
        if (seen.has(move.id)) return;
        seen.add(move.id);
        columns.push(move);
      });
    });
    const top = progressTopStage();
    const head = columns
      .map((col) => `<th class="matrix-col" scope="col" title="${esc(col.name)}"><span class="stage-vert">${esc(col.name)}</span></th>`)
      .join("");
    const body = people
      .map((kid) => {
        const stages = {};
        kidMoves(kid).forEach((move) => {
          stages[move.id] = move.stage;
        });
        const cells = columns
          .map((col) => {
            const stage = stages[col.id] || "";
            const kind = !stage ? "empty" : stage === top ? "done" : "partial";
            const word = stage ? LEVEL_LABEL[stage] : "not started";
            return matrixCell(kid.id, `${kid.name}, ${col.name}, ${word}`, kind);
          })
          .join("");
        return `<tr><th class="matrix-name" scope="row"><button type="button" class="matrix-name-btn" data-open-student="${esc(kid.id)}">${esc(kid.name)}</button></th>${cells}</tr>`;
      })
      .join("");
    return matrixTable(head, body);
  }

  function adultMatrixHtml(people) {
    const level = adultLevel();
    const classes = level ? level.classes || [] : [];
    const top = progressTopStage();
    const head = classes.map((item) => `<th class="matrix-col" scope="col">${esc(item.number)}</th>`).join("");
    const body = people
      .map((person) => {
        const cells = classes
          .map((item) => {
            const names = item.techniques || [];
            const stages = names.map((_name, index) => adultStage(person.id, level.id, item.number, index));
            const done = names.length > 0 && stages.every((stage) => stage === top);
            const any = stages.some(Boolean);
            const kind = done ? "done" : any ? "partial" : "empty";
            const word = done ? "complete" : any ? "in progress" : "not started";
            return matrixCell(person.id, `${person.name}, class ${item.number}, ${word}`, kind);
          })
          .join("");
        return `<tr><th class="matrix-name" scope="row"><button type="button" class="matrix-name-btn" data-open-student="${esc(person.id)}">${esc(person.name)}</button></th>${cells}</tr>`;
      })
      .join("");
    return matrixTable(head, body);
  }

  function matrixTable(head, body) {
    return `<p class="matrix-legend"><span class="matrix-sample empty"><span class="matrix-mark"></span></span> not started <span class="matrix-sample partial"><span class="matrix-mark"></span></span> in progress <span class="matrix-sample done"><span class="matrix-mark"></span></span> complete</p>
      <div class="matrix-scroll"><table class="matrix"><thead><tr><th class="matrix-name" scope="col">Student</th>${head}</tr></thead><tbody>${body || ""}</tbody></table></div>`;
  }

  function stageCells(row, person) {
    const current = P.LEVELS.indexOf(row.stage);
    const level = adultLevel();
    return P.LEVELS.map((id, index) => {
      const filled = current >= index;
      const locked = isOwnRecord(person) ? " disabled" : "";
      const attrs = state.program === "adult"
        ? `data-adult-stage="${esc(id)}" data-student="${esc(person.id)}" data-level="${esc(level ? level.id : "")}" data-class-number="${esc(row.classNumber)}" data-tech="${esc(row.index)}"`
        : `data-prog-level="${esc(id)}" data-prog-kid="${esc(person.id)}" data-prog-tech="${esc(row.id)}"`;
      return `<td><button type="button" class="stage-hit${filled ? " filled" : ""}"${locked} ${attrs} aria-pressed="${filled ? "true" : "false"}" aria-label="${esc(row.name)}, ${esc(LEVEL_LABEL[id])}"><span class="stage-box"></span></button></td>`;
    }).join("");
  }

  function stageGridHtml(person, groups) {
    const top = progressTopStage();
    const rows = groups.flatMap((group) => group.rows);
    const next = rows.find((row) => row.stage !== top);
    const nextTitle = next ? next.group : "";
    const nextLine = next ? `Next up: ${next.group} · ${next.name}` : "Every move is at Mastered.";
    const head = P.LEVELS.map((id) => `<th class="stage-col" scope="col"><span class="stage-vert">${esc(LEVEL_LABEL[id])}</span></th>`).join("");
    const body = groups
      .map((group) => {
        const mark = group.title === nextTitle ? ' data-next-up="1"' : "";
        const summary = `<tr class="stage-group"${mark}><th class="stage-name-col" scope="rowgroup">${esc(group.title)} <span class="stage-tally">${esc(tallyText(tallyStages(group.rows.map((row) => row.stage))))}</span></th><td class="stage-group-rest" colspan="${P.LEVELS.length}"></td></tr>`;
        const lines = group.rows
          .map((row) => `<tr><th class="stage-name-col" scope="row">${esc(row.name)}</th>${stageCells(row, person)}</tr>`)
          .join("");
        return summary + lines;
      })
      .join("");
    return `<p class="progress-next">${esc(nextLine)}</p>
      <p class="stage-overall">Overall: ${esc(tallyText(tallyStages(rows.map((row) => row.stage))))}</p>
      <div class="stage-scroll">
        <table class="stage-grid">
          <thead><tr><th class="stage-name-col" scope="col">Move</th>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <p class="hint">Filled boxes run up to the current stage. Tap a box to set that stage. Tap the current stage again to step back one.</p>`;
  }

  function kidDetailExtras(kid) {
    const hint = stripeHint(kid);
    const topLabel = LEVEL_LABEL[progressTopStage()];
    const hintText = hint.ready
      ? `Stripe hint: meets ${hint.needOwn} ${topLabel} and ${hint.needAttend} taught classes. The teacher still decides.`
      : `Stripe hint: ${hint.own} of ${hint.needOwn} ${topLabel}, ${hint.attended} of ${hint.needAttend} taught classes. The teacher decides.`;
    const promo = typeof P.promotionHint === "function" ? P.promotionHint(kid) : null;
    return `${promo ? `<p class="belt-promo${promo.ready ? " ready" : ""}">${esc(promo.text)}</p>` : ""}
      <p>${esc(hintText)}</p>
      <label>Teacher notes</label>
      <textarea class="note" data-note="${esc(kid.id)}">${esc(state.progress.notes[kid.id] || "")}</textarea>
      <div class="btn-row"><button type="button" class="ghost" data-print-kid="${esc(kid.id)}">Print progress sheet</button></div>`;
  }

  function rankEditorHtml(person) {
    if (isOwnRecord(person)) {
      return `<p>Age ${esc(person.age)} · ${esc(P.beltLabel(person.belt))} · ${esc(stripeText(person))}</p>`;
    }
    const belts = person.program === "adult"
      ? adultBelts()
          .map((id) => `<option value="${esc(id)}"${id === person.belt ? " selected" : ""}>${esc(P.beltLabel(id))}</option>`)
          .join("")
      : DATA.belts
          .map(([id, label]) => `<option value="${esc(id)}"${id === person.belt ? " selected" : ""}>${esc(label)}</option>`)
          .join("");
    const stripes = P.clampInt(person.stripes, 0, 4, 0);
    const stripeLabel = `stripes-${person.id}`;
    return `<div class="rank-edit">
      <label class="rank-row"><span class="rank-name">Belt</span> <select data-rank-belt="${esc(person.id)}" aria-label="Belt for ${esc(person.name)}">${belts}</select></label>
      <div class="rank-row">
        <span class="rank-name" id="${esc(stripeLabel)}">Stripes</span>
        <div class="stripe-stepper" role="group" aria-labelledby="${esc(stripeLabel)}">
          <button type="button" data-stripe-delta="-1" data-rank-student="${esc(person.id)}" aria-label="Remove a stripe"${stripes <= 0 ? " disabled" : ""}>−</button>
          <span>${esc(String(stripes))}</span>
          <button type="button" data-stripe-delta="1" data-rank-student="${esc(person.id)}" aria-label="Add a stripe"${stripes >= 4 ? " disabled" : ""}>+</button>
        </div>
      </div>
    </div>`;
  }

  function attendanceEditorHtml(person) {
    const adult = person.program === "adult";
    const rows = adult
      ? attendanceDates(person).map((date) => ({ date, taught: null }))
      : attendanceEntries(person);
    const taughtCount = rows.filter((row) => row.taught).length;
    const own = isOwnRecord(person);
    const items = rows.length
      ? rows
          .map((row) => {
            const date = row.date;
            const remove = own
              ? ""
              : `<button type="button" class="ghost" data-attend-remove="${esc(date)}" data-attend-student="${esc(person.id)}">Remove</button>`;
            const tag =
              row.taught === null
                ? ""
                : row.taught
                  ? `<small class="attend-tag counts">Counts toward the stripe hint</small>`
                  : `<small class="attend-tag pending">Checked in, not marked taught</small>`;
            return `<li><span class="attend-main"><span class="attend-date">${esc(date)}</span>${tag}</span>${remove}</li>`;
          })
          .join("")
      : "<li>No check-ins yet.</li>";
    const summary = adult
      ? `${rows.length} ${rows.length === 1 ? "class" : "classes"} attended.`
      : `${rows.length} checked in, ${taughtCount} marked taught.`;
    const note = adult
      ? ""
      : `<p class="hint">Only taught classes count toward the stripe hint. A class becomes taught when it is saved in Review.</p>`;
    const form = own
      ? ""
      : `<div class="attendance-add btn-grid">
          <label>Class date <input type="date" data-attend-date="${esc(person.id)}" aria-label="Class date for ${esc(person.name)}" /></label>
          <button type="button" data-attend-add="${esc(person.id)}">Add check-in</button>
        </div>`;
    return `<section class="attendance-edit">
      <h3>Attendance</h3>
      <p class="hint">${esc(summary)}</p>
      ${note}
      <ul>${items}</ul>
      ${form}
    </section>`;
  }

  function detailHtml(person) {
    const backLabel = state.progressReturn === "matrix" ? "matrix" : "overview";
    const own = isOwnRecord(person)
      ? `<p class="own-record-note">Ask another staff member to update your record.</p>`
      : "";
    const staffLine = person.staffLink && person.staffLink.displayName
      ? `<p class="staff-member-line">Staff · ${esc(person.staffLink.displayName)}</p>`
      : "";
    const curriculum = state.program === "adult" ? adultProgressLine(person) : "";
    const waiver = state.program === "adult"
      ? `<p>${person.waiver && person.waiver.signed ? `Waiver signed ${esc(person.waiver.signedOn)}.` : "No signed waiver."}</p>${curriculum ? `<p class="adult-count">${esc(curriculum)}</p>` : ""}<button type="button" class="ghost" data-adult-card="${esc(person.id)}">Check-in card</button>`
      : kidDetailExtras(person);
    return `<h2>${esc(person.name)}</h2>
      ${own}
      ${staffLine}
      ${rankEditorHtml(person)}
      <button type="button" class="ghost" data-progress-back="1">Back to ${backLabel}</button>
      ${waiver}
      ${attendanceEditorHtml(person)}
      ${stageGridHtml(person, studentGroups(person))}`;
  }

  function kidsLogHtml() {
    const classKey = P.normalizeAgeKey(state.ageGroup);
    const age = curriculumAge(classKey);
    const pastIds = classKey === "toddler" ? ["toddler"] : P.parseAgeKey(classKey);
    const themes = themesForAge(age);
    const topLabel = LEVEL_LABEL[progressTopStage()];
    const coverage = themesForAge(age)
      .map((theme) => {
        const since = P.themeStaleness(theme.id, state.progress.classes, age);
        const hits = state.progress.classes.filter(
          (entry) => entry.taught && P.ageKeyIncludes(entry.ageGroup, age) && entry.theme === theme.id
        );
        const taughtIds = new Set();
        hits.forEach((entry) => (entry.techniques || []).forEach((tech) => tech && taughtIds.add(tech.id)));
        const missing = pool("lesson", age)
          .filter((item) => lessonInTheme(item, theme.id) && !taughtIds.has(item.id))
          .map((item) => item.name);
        const last = hits.length ? hits[hits.length - 1].date : "";
        return `<li><strong>${esc(P.themeReason(theme.label, since))}</strong>${last ? ` · last ${esc(last)}` : ""}${
          missing.length ? `<br>Not covered yet: ${esc(missing.join(", "))}` : `<br>Every technique in this theme has been in a class.`
        }</li>`;
      })
      .join("");
    const stripeSettings = isAdmin()
      ? `<div class="grid-2">
        <div class="field"><label for="stripeOwn">${esc(topLabel)} before a stripe hint</label><input id="stripeOwn" type="number" min="1" max="40" value="${esc(state.progress.stripe.own)}" /></div>
        <div class="field"><label for="stripeAttend">Classes before a stripe hint</label><input id="stripeAttend" type="number" min="1" max="40" value="${esc(state.progress.stripe.attend)}" /></div>
      </div>`
      : `<p class="stripe-hint-readonly">Stripe hint: ${esc(state.progress.stripe.own)} techniques at ${esc(topLabel)} + ${esc(state.progress.stripe.attend)} classes (set by admin)</p>`;
    return `<details class="progress-extra">
      <summary>Class log and stripe hint</summary>
      ${stripeSettings}
      <h3>Log a past class</h3>
      <div class="past-class">
        <div class="field"><label for="pastDate">Date</label><input id="pastDate" type="date" /></div>
        <div class="field"><span id="pastAgeLabel">Class</span><div class="age-checks" id="pastAge" role="group" aria-labelledby="pastAgeLabel">${PAST_AGES.map(
          ([id, label]) =>
            `<label class="check"><input type="checkbox" name="pastAge" value="${esc(id)}"${
              pastIds.includes(id) ? " checked" : ""
            } /> ${esc(label)}</label>`
        ).join("")}</div></div>
        <div class="field"><label for="pastTheme">Theme</label><select id="pastTheme"><option value="">No theme</option>${themes
          .map((theme) => `<option value="${esc(theme.id)}">${esc(theme.label)}</option>`)
          .join("")}</select></div>
        <div id="pastTechs">${pastTechMarkup(age, "")}</div>
        <div id="pastAttend">${attendanceChips([], (kid) => `data-past-kid="${esc(kid.id)}"`, classKey)}</div>
        <div class="btn-row"><button class="primary" type="button" id="pastSaveBtn">Save past class</button></div>
        <p class="form-note" id="pastNote" role="alert"></p>
        <p class="hint">Saving the same date and class updates that class. Taught classes count toward the stripe hint.</p>
      </div>
      <h3>Logged classes</h3>
      ${loggedClassesHtml()}
      <h3>Curriculum</h3>
      <ul>${coverage}</ul>
    </details>`;
  }

  function kidsHeading() {
    const classKey = P.normalizeAgeKey(state.ageGroup);
    const age = curriculumAge(classKey);
    const group = DATA.ageGroups[age];
    return P.isCombo(classKey) ? P.comboLabel(classKey) : group ? `${group.range} ${group.label}` : "";
  }

  function renderProgress() {
    const root = $("progressView");
    if (!root) return;
    if (state.progressFocus) {
      const poolPeople = state.program === "adult" ? state.rosterAdults : state.roster;
      const person = poolPeople.find((item) => item.id === state.progressFocus);
      if (person) {
        root.innerHTML = detailHtml(person);
        if (progressScrollNext) {
          progressScrollNext = false;
          const next = root.querySelector("[data-next-up]");
          if (next && next.scrollIntoView) next.scrollIntoView({ block: "nearest" });
        }
        return;
      }
      state.progressFocus = "";
    }
    const people = progressPeople();
    const empty = state.program === "adult" ? "<p>Add an adult to track progress.</p>" : "<p>Add the roster to track kids.</p>";
    const board = people.length
      ? state.progressMode === "matrix"
        ? state.program === "adult"
          ? adultMatrixHtml(people)
          : kidMatrixHtml(people)
        : `<div class="roster-list">${people.map(rosterRowHtml).join("")}</div>`
      : empty;
    if (state.program === "adult") {
      root.innerHTML = `<h2>Adults · white to blue</h2>
        <p>Tuesdays and Thursdays, 6:30–8:00 PM. Ages 11 and up. The check-in card is the only QR code.</p>
        ${progressToolsHtml()}
        ${board}`;
      return;
    }
    root.innerHTML = `<h2>Progress · ${esc(kidsHeading())}</h2>
      <p>Teacher ${esc(instructorName() || "the teacher")}</p>
      ${progressToolsHtml()}
      ${board}
      ${kidsLogHtml()}`;
  }

  function progressSheetHtml(kid) {
    const hint = stripeHint(kid);
    const group = groupForAge(kid.age);
    const levels = state.progress.levels[kid.id] || {};
    const groups = {};
    Object.entries(levels).forEach(([techId, level]) => {
      const info = techniqueInfo(techId);
      const position = info.position || "Other";
      groups[position] = groups[position] || [];
      groups[position].push(`<li>${esc(info.name)} — ${esc(LEVEL_LABEL[level] || level)}</li>`);
    });
    const body = Object.entries(groups)
      .map(([position, lines]) => `<h3>${esc(position)}</h3><ul>${lines.join("")}</ul>`)
      .join("");
    const dates = state.progress.classes
      .filter((entry) => Array.isArray(entry.attended) && entry.attended.includes(kid.id) && entry.date)
      .map((entry) => entry.date);
    return `<article class="progress-sheet card-page">
      <img class="sheet-logo" src="${esc(LOGO)}" alt="Grace Jiu-Jitsu" />
      <h2>${esc(kid.name)}</h2>
      <p>${esc(groupText(group, kid.age))} · ${esc(P.beltLabel(kid.belt))} · ${esc(stripeText(kid))}</p>
      <p>${dates.length} checked in, ${hint.attended} taught${dates.length ? `: ${esc(dates.join(", "))}` : ""}</p>
          <p>${esc(
        hint.ready
          ? "Stripe hint: the numbers you set are met. The teacher decides."
          : `Stripe hint: ${hint.own} of ${hint.needOwn} ${LEVEL_LABEL[P.LEVELS[P.LEVELS.length - 1]]}, ${hint.attended} of ${hint.needAttend} taught classes.`
      )}</p>
      ${body || "<p>No techniques logged yet.</p>"}
      ${state.progress.notes[kid.id] ? `<p><strong>Notes.</strong> ${esc(state.progress.notes[kid.id])}</p>` : ""}
    </article>`;
  }

  function qrDataUrl(text, pixels) {
    if (typeof qrcode !== "function" || !text) return "";
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const margin = 4;
    const scale = Math.max(2, Math.floor(pixels / (count + margin * 2)));
    const size = (count + margin * 2) * scale;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
      }
    }
    return canvas.toDataURL("image/png");
  }

  function cardRoster() {
    if (state.program === "adult") {
      return (state.rosterAdults || []).slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    }
    return P.sortByRank(state.roster);
  }

  function kidsForCards() {
    return cardRoster().filter((person) => state.cardPick[person.id] !== false);
  }

  function kidQrText(kid) {
    const path = P.parentQrText(kid && kid.parentToken);
    if (!path) return P.qrPayload(kid.id);
    const origin = window.location && window.location.origin ? window.location.origin : "";
    return origin + path;
  }

  function cardInner(person, qrSize) {
    const adult = state.program === "adult" || person.program === "adult";
    const src = qrDataUrl(kidQrText(person), qrSize);
    const group = adult ? "" : groupText(groupForAge(person.age), person.age);
    return `<img class="qr" alt="QR code for ${esc(person.name)}" src="${src}" />
      <div>
        <img class="mini-logo card-logo" src="${esc(LOGO)}" alt="" />
        <h2>${esc(person.name)}</h2>
        <p>${esc(adult ? "Adult class" : group)}</p>
        <p>${esc(P.beltLabel(person.belt))} · ${esc(stripeText(person))}</p>
      </div>`;
  }

  function renderCardSurface(layout) {
    state.cardLayout = layout;
    const root = $("cardView");
    const date = ($("checkinDate") && $("checkinDate").value) || $("date").value || "";
    if (layout === "progress") return;
    const adult = state.program === "adult";
    const roster = cardRoster();
    const className = adult ? "Adult class" : classLabel(state.ageGroup);
    const picks = roster
      .map((person) => {
        const on = state.cardPick[person.id] === false ? "" : "checked";
        return `<label class="check"><input type="checkbox" data-card-kid="${esc(person.id)}" ${on} /> ${esc(person.name)}</label>`;
      })
      .join("");
    let body = "";
    if (!roster.length) body = `<p>${adult ? "Add adults before printing cards." : "Add students before printing cards."}</p>`;
    else if (layout === "signin") {
      const rows = roster
        .map((person) => {
          const src = qrDataUrl(kidQrText(person), 180);
          const line = adult ? "Adult class" : groupText(groupForAge(person.age), person.age);
          return `<div class="signin-row"><span class="box"></span><div><strong>${esc(person.name)}</strong><br>${esc(
            line
          )} · ${esc(P.beltLabel(person.belt))} · ${esc(stripeText(person))}</div><img class="qr" alt="" src="${src}" /></div>`;
        })
        .join("");
      body = `<article class="signin-sheet"><img class="sheet-logo" src="${esc(LOGO)}" alt="Grace Jiu-Jitsu" /><h2>Sign-in · ${esc(
        className
      )} · ${esc(date || "class")}</h2><p>${esc(className)}. Check the box, or scan the code.</p>${rows}</article>`;
    } else if (layout === "full") {
      body = kidsForCards()
        .map((person) => `<article class="card-page">${cardInner(person, 480)}</article>`)
        .join("");
    } else {
      const cards = kidsForCards()
        .map((person) => `<article class="wallet-card">${cardInner(person, 220)}</article>`)
        .join("");
      body = `<div class="wallet-grid">${cards}</div>`;
    }
    const title = layout === "signin" ? "Sign-in sheet" : layout === "full" ? "Full-page cards" : "Wallet cards";
    root.innerHTML = `<div class="no-print card-preview-bar"><h2>${esc(title)} · ${esc(className)}</h2><button type="button" class="ghost" data-close-cards>Close</button><div class="pick-row">${layout === "signin" ? "" : picks}</div></div>${body}`;
  }

  function openCheckinCard(person) {
    state.openCardId = person.id;
    const src = qrDataUrl(kidQrText(person), 480);
    $("cardView").innerHTML = `<article class="card-page"><img class="qr" alt="Check-in card for ${esc(person.name)}" src="${src}" /><div><h2>${esc(person.name)}</h2><p>${esc(P.beltLabel(person.belt))} · ${esc(stripeText(person))}</p><p>This is the only check-in code.</p></div></article>`;
    setView("cards");
  }

  function showCards(layout) {
    renderCardSurface(layout);
    setView("cards");
  }

  function printCards() {
    document.body.dataset.print = state.cardLayout === "progress" ? "progress" : "cards";
    window.print();
  }

  function adultHere(date) {
    const entry = (state.adultAttendance || []).find((item) => item.date === date);
    return new Set(entry && Array.isArray(entry.attended) ? entry.attended : []);
  }

  function adultScanNote(people) {
    const lines = (people || [])
      .filter((person) => person && person.program === "adult")
      .map((person) => {
        const line = adultProgressLine(person);
        return line ? `${person.name} ${line}` : person.name;
      });
    return lines.length ? ` ${lines.join(" ")}` : "";
  }

  function applyProgram(program, keepView) {
    const next = program === "adult" ? "adult" : "kids";
    if (state.program !== next) {
      state.progressFocus = "";
      state.progressFilter = "all";
    }
    state.program = next;
    document.body.classList.toggle("program-adult", next === "adult");
    document.querySelectorAll("#programSwitch button").forEach((btn) => {
      const on = btn.dataset.program === next;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const label = next === "adult" ? "Adult class" : "Kids class";
    if ($("phoneClassLabel")) $("phoneClassLabel").textContent = label;
    if ($("brandTitle")) $("brandTitle").textContent = label;
    if (document.body.dataset.station !== "scan") {
      document.title = `${label} · Grace BJJ Staff`;
    }
    try {
      sessionStorage.setItem("bjj-staff-program", next);
    } catch (err) {
      /* the choice still applies for this visit */
    }
    renderAdultRoster();
    const cardsOpen = state.view === "cards";
    const kidsOnly = next === "adult" && (state.view === "plan" || state.view === "review");
    syncCalendarDefaults();
    if (cardsOpen) setView("checkin");
    else if (!keepView && kidsOnly) setView("progress");
    else if (state.view === "progress") renderProgress();
    else if (state.view === "checkin") renderCheckinList();
    else if (state.view === "calendar") renderClassCalendar();
  }

  function restoreProgram() {
    let saved = "kids";
    try {
      saved = sessionStorage.getItem("bjj-staff-program") || "kids";
    } catch (err) {
      saved = "kids";
    }
    applyProgram(saved);
  }

  async function addAdult() {
    const name = ($("adultName") && $("adultName").value.trim().slice(0, 40)) || "";
    if (!name) {
      toast("Add the student's name.");
      return;
    }
    if (!isAdmin()) {
      toast("An admin adds students.");
      return;
    }
    try {
      const saved = await window.BJJ_API.send("POST", "/api/students", {
        program: "adult",
        name,
        age: Number($("adultAge").value),
        belt: $("adultBelt").value,
        stripes: Number($("adultStripes").value),
      });
      const person = sanitizeAdult(saved);
      if (person) state.rosterAdults.push(person);
      if (saved.kidsEnrollment) state.kidsEnrollment = saved.kidsEnrollment;
      $("adultName").value = "";
      renderAdultRoster();
      paintEnrollment();
      if (state.view === "progress") renderProgress();
      if (state.view === "checkin") renderCheckinList();
      toast(`${saved.name} is on the adult roster.`);
    } catch (err) {
      toast(err.message || "Could not add that student.");
    }
  }

  function rememberAdultStage(studentId, levelId, classNumber, index, stage) {
    const student = state.adultChecks[studentId] || {};
    const level = student[levelId] || {};
    const map = adultStageMap(studentId, levelId, classNumber);
    if (stage) map[String(index)] = stage;
    else delete map[String(index)];
    level[String(classNumber)] = map;
    student[levelId] = level;
    state.adultChecks[studentId] = student;
  }

  async function saveAdultStage(button) {
    const studentId = button.dataset.student;
    const owner = (state.rosterAdults || []).find((item) => item.id === studentId);
    if (owner && isOwnRecord(owner)) {
      toast("Ask another staff member to update your record.");
      return;
    }
    const levelId = button.dataset.level;
    const classNumber = Number(button.dataset.classNumber);
    const techniqueIndex = Number(button.dataset.tech);
    const tapped = P.canonicalLevel(button.dataset.adultStage) || "";
    const current = adultStage(studentId, levelId, classNumber, techniqueIndex);
    const next = current === tapped ? stepBackStage(tapped) : tapped;
    rememberAdultStage(studentId, levelId, classNumber, techniqueIndex, next);
    renderAdultRoster();
    if (state.view === "progress") renderProgress();
    try {
      const body = await window.BJJ_API.send("POST", "/api/adult-progress", {
        studentId,
        levelId,
        classNumber,
        techniqueIndex,
        stage: next,
        checked: !!next,
      });
      state.adultChecks = body.adultChecks || state.adultChecks;
      renderAdultRoster();
      if (state.view === "progress" && state.program === "adult") renderProgress();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not save that technique.");
      resync().catch(() => {});
    }
  }

  async function markPresent(ids, date) {
    const when = date || ($("checkinDate") && $("checkinDate").value) || $("date").value;
    const known = [];
    const dup = [];
    const unknown = [];
    const outside = [];
    if (!when) return { known, dup, unknown, outside, date: "" };
    const age = P.normalizeAgeKey(state.ageGroup);
    const kidIds = [];
    ids.forEach((id) => {
      const person = allStudents().find((item) => item.id === id);
      if (person && person.program === "adult") {
        if (adultHere(when).has(id)) dup.push(person);
        else kidIds.push({ adult: person });
        return;
      }
      kidIds.push(id);
    });
    for (const item of kidIds) {
      if (!item || !item.adult) continue;
      const person = item.adult;
      try {
        const body = await window.BJJ_API.send("POST", "/api/adult-attendance", {
          date: when,
          studentId: person.id,
        });
        state.adultAttendance = body.adultAttendance || state.adultAttendance;
        known.push(person);
      } catch (err) {
        toast(err.message || "Could not check that student in.");
      }
    }
    kidIds.forEach((id) => {
      if (id && id.adult) return;
      const kid = state.roster.find((item) => item.id === id);
      if (!kid) {
        unknown.push(id);
        return;
      }
      if (!P.kidFitsClass(kid.age, age)) {
        outside.push(kid);
        return;
      }
      const entry = ensureClass(when, age);
      if (entry.attended.includes(id)) dup.push(kid);
      else {
        entry.attended.push(id);
        known.push(kid);
      }
    });
    const freshKids = known.filter((person) => person.program !== "adult");
    if (freshKids.length) {
      const entry = ensureClass(when, age);
      try {
        await pushClass(entry, true);
      } catch (err) {
        freshKids.forEach((kid) => {
          entry.attended = entry.attended.filter((id) => id !== kid.id);
        });
        for (let i = known.length - 1; i >= 0; i -= 1) {
          if (freshKids.includes(known[i])) known.splice(i, 1);
        }
        toast(err.message || "Could not check that student in.");
      }
    }
    if ($("checkinStatus") && (known.length || dup.length || outside.length)) {
      const parts = [];
      if (known.length) {
        parts.push(`${known.map((kid) => kid.name).join(", ")} ${known.length === 1 ? "is" : "are"} here.`);
      }
      if (dup.length) parts.push(`${dup.map((kid) => kid.name).join(", ")} already checked in.`);
      if (outside.length) parts.push(outsideSentence(outside));
      const detail = waiverWarning(known.concat(dup)) + adultScanNote(known.concat(dup));
      $("checkinStatus").textContent = parts.join(" ") + detail;
      $("checkinStatus").className = known.length ? "checkin-status ok" : "checkin-status dup";
    }
    return { known, dup, unknown, outside, date: when };
  }

  function resolveScan(id) {
    const text = String(id || "");
    if (text.startsWith("parent:")) {
      const token = text.slice("parent:".length);
      const linked = allStudents().find((item) => item.parentToken === token);
      if (!linked) return { type: "unknown", message: "That code is not a Grace card." };
      return { type: "student", id: linked.id };
    }
    const kid = allStudents().find((item) => item.id === id);
    if (kid) return { type: "student", id: kid.id };
    const card = state.cards.find((item) => item.code === id);
    if (!card) return { type: "unknown", message: "That code is not a Grace card." };
    if (card.status === "retired") return { type: "retired", message: "That card was retired." };
    if (card.status === "claimed") {
      const linked = allStudents().find((item) => item.id === card.studentId);
      if (!linked) return { type: "missing", message: "That card's student is no longer on the roster." };
      return { type: "student", id: linked.id };
    }
    return { type: "unclaimed", code: card.code };
  }

  async function handleScans(ids) {
    const studentIds = [];
    const messages = [];
    const unclaimed = [];
    ids.forEach((id) => {
      const found = resolveScan(id);
      if (found.type === "student") {
        if (!studentIds.includes(found.id)) studentIds.push(found.id);
        return;
      }
      if (found.type === "unclaimed") {
        if (!unclaimed.includes(found.code)) unclaimed.push(found.code);
        return;
      }
      if (found.message && !messages.includes(found.message)) messages.push(found.message);
    });
    const result = studentIds.length ? await markPresent(studentIds) : null;
    if (unclaimed.length && !claimOpen) {
      openClaim(unclaimed[0]);
      stationNotice({ kind: "blank" });
      if (unclaimed.length > 1 && $("checkinStatus")) {
        $("checkinStatus").textContent = "More than one new card. Add this student, then scan the next card.";
        $("checkinStatus").className = "checkin-status";
      }
      return;
    }
    if (result && (result.known.length || result.dup.length)) {
      showScanResult(result);
      return;
    }
    if (messages.length) {
      if ($("checkinStatus")) {
        $("checkinStatus").textContent = messages[0];
        $("checkinStatus").className = "checkin-status dup";
      }
      beep(false);
      stationNotice({ kind: "message", message: messages[0] });
      return;
    }
    if (result) showScanResult(result);
  }

  function openClaim(code) {
    claimOpen = true;
    state.pendingCard = code;
    const form = $("claimForm");
    if (!form) return;
    form.classList.remove("hidden");
    $("claimName").value = "";
    $("claimAge").value = "";
    $("claimGroup").value = "";
    syncClaimPotty();
    $("claimBelt").value = "white";
    $("claimStripes").value = "0";
    setFormNote("claimNote", "");
    $("checkinStatus").textContent = "New card. Add this student.";
    $("checkinStatus").className = "checkin-status ok";
    form.scrollIntoView({ block: "nearest" });
    $("claimName").focus();
  }

  function closeClaim() {
    claimOpen = false;
    state.pendingCard = "";
    const form = $("claimForm");
    if (form) form.classList.add("hidden");
    setFormNote("claimNote", "");
  }

  async function submitClaim(event) {
    event.preventDefault();
    const code = state.pendingCard;
    const name = $("claimName").value.trim().slice(0, 40);
    const ageText = $("claimAge").value.trim();
    const ageGroup = $("claimGroup").value;
    if (!code) {
      setFormNote("claimNote", "Scan a blank card first.");
      return;
    }
    if (!name) {
      setFormNote("claimNote", "Add the student's name.");
      toast("Add the student's name.");
      return;
    }
    if (!ageText && !ageGroup) {
      setFormNote("claimNote", "Add an age or a class.");
      toast("Add an age or a class.");
      return;
    }
    if (ageText) {
      const age = Number(ageText);
      if (!Number.isInteger(age) || age < 3 || age > 17) {
        setFormNote("claimNote", "Age needs to be from 3 to 17.");
        toast("Age needs to be from 3 to 17.");
        return;
      }
    }
    const body = {
      name,
      belt: $("claimBelt").value,
      stripes: Number($("claimStripes").value),
    };
    if (ageText) body.age = Number(ageText);
    if (ageGroup) body.ageGroup = ageGroup;
    try {
      const saved = await window.BJJ_API.send("POST", `/api/cards/${code}/claim`, body);
      const kid = P.sanitizeRosterKid(saved.student);
      if (!kid) throw new Error("Could not add that student.");
      if (!state.roster.some((item) => item.id === kid.id)) state.roster.push(kid);
      if (saved.card) rememberCard(saved.card);
      closeClaim();
      renderRoster();
      renderCardRecords();
      const result = await markPresent([kid.id]);
      showScanResult(result);
      if (result.known.length) {
        $("checkinStatus").textContent = `${kid.name} is on the roster and checked in.`;
      }
      toast(`${kid.name} is on the roster.`);
      if (state.plan) renderPlan();
    } catch (err) {
      const message = err.message || "Could not add that student.";
      setFormNote("claimNote", message);
      toast(message);
    }
  }

  function renderCardRecords() {
    const list = $("cardRecordList");
    if (!list) return;
    if (!state.cards.length) {
      list.innerHTML = `<p class="hint">No blank cards printed yet.</p>`;
      return;
    }
    const options = [`<option value="">Link to a student</option>`]
      .concat(P.sortByRank(state.roster).map((kid) => `<option value="${esc(kid.id)}">${esc(kid.name)}</option>`))
      .join("");
    list.innerHTML = state.cards
      .map((card) => {
        const kid = state.roster.find((item) => item.id === card.studentId);
        const who = kid ? kid.name : card.status === "claimed" ? "Missing student" : "Not linked";
        return `<div class="card-record">
          <strong>${esc(who)}</strong>
          <span>${esc(card.status)} · ${esc(card.code.slice(0, 8))}…</span>
          <select data-relink="${esc(card.code)}" aria-label="Student for ${esc(who)}">${options}</select>
          <div class="btn-row">
            <button type="button" class="ghost" data-link-card="${esc(card.code)}">Re-link</button>
            <button type="button" class="danger" data-retire-card="${esc(card.code)}">Retire</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function blankCardInner(card, qrSize) {
    const src = qrDataUrl(P.qrPayload(card.code), qrSize);
    return `<img class="qr" alt="Blank check-in card" src="${src}" />
      <div class="blank-fields">
        <img class="mini-logo card-logo" src="${esc(LOGO)}" alt="" />
        <p class="write"><span>Name</span><span class="line"></span></p>
        <p class="write"><span>Class</span><span class="line"></span></p>
        <p class="write"><span>Belt</span><span class="line"></span></p>
      </div>`;
  }

  function renderBlankCards(cards, layout) {
    state.cardLayout = layout;
    const root = $("cardView");
    const title = layout === "blank-full" ? "Blank full-page cards" : "Blank wallet cards";
    const body =
      layout === "blank-full"
        ? cards.map((card) => `<article class="card-page blank-card" data-code="${esc(card.code)}">${blankCardInner(card, 480)}</article>`).join("")
        : `<div class="wallet-grid">${cards
            .map((card) => `<article class="wallet-card blank-card" data-code="${esc(card.code)}">${blankCardInner(card, 220)}</article>`)
            .join("")}</div>`;
    root.innerHTML = `<div class="no-print"><h2>${title}</h2><p>Write the name and class on a card, then scan it to add the student.</p></div>${body}`;
  }

  function shortCardCode(code) {
    const text = String(code || "");
    return text.length > 10 ? `${text.slice(0, 10)}…` : text;
  }

  async function showReprintBlanks() {
    if (!isAdmin()) {
      toast("An admin reprints blank cards.");
      return;
    }
    const box = $("blankReprint");
    if (!box) return;
    try {
      const body = await window.BJJ_API.send("GET", "/api/cards");
      const cards = (body.cards || [])
        .map(normalizeCard)
        .filter((card) => card && card.status === "unclaimed");
      box.classList.remove("hidden");
      if (!cards.length) {
        box.innerHTML = `<p class="hint">No unused blank cards to reprint.</p>`;
        return;
      }
      box.innerHTML = `
        <p class="hint">${cards.length} unused blank ${cards.length === 1 ? "card" : "cards"}. Claimed and retired cards stay off this list. Reprinting does not create new codes.</p>
        ${cards
          .map(
            (card) =>
              `<label class="check"><input type="checkbox" data-reprint="${esc(card.code)}" checked /> Short code ${esc(shortCardCode(card.code))}</label>`
          )
          .join("")}
        <div class="btn-row">
          <button type="button" class="ghost" data-reprint-layout="blank-wallet">Wallet layout</button>
          <button type="button" class="ghost" data-reprint-layout="blank-full">Full-page layout</button>
        </div>`;
    } catch (err) {
      toast(err.message || "Could not load blank cards.");
    }
  }

  function reprintSelected(layout) {
    const box = $("blankReprint");
    if (!box) return;
    const cards = [...box.querySelectorAll("input[data-reprint]:checked")].map((input) => ({
      code: input.dataset.reprint,
      status: "unclaimed",
    }));
    if (!cards.length) {
      toast("Choose at least one unused card.");
      return;
    }
    cards.forEach(rememberCard);
    renderBlankCards(cards, layout);
    setView("cards");
    toast(cards.length === 1 ? "Unused card is ready to print." : `${cards.length} unused cards are ready to print.`);
  }

  function isSavableClassDate(iso) {
    const date = P.parseISODate(iso);
    if (!date || !P.isClassTuesday(date)) return false;
    return String(iso) >= P.FIRST_CLASS_ISO;
  }

  function renderEditingNote() {
    const note = $("editingPlan");
    const button = $("newPlanBtn");
    const current = (state.savedPlans || []).find((item) => item.id === state.editingPlanId);
    if (!note) return;
    if (!current) {
      note.classList.add("hidden");
      note.textContent = "";
      if (button) button.classList.add("hidden");
      return;
    }
    note.classList.remove("hidden");
    note.textContent = `Editing the saved plan for ${prettyDate(current.classDate)} · ${classLabel(current.ageGroup)}.`;
    if (button) button.classList.remove("hidden");
  }

  function renderSavedPlans() {
    const root = $("savedPlans");
    if (!root) return;
    const plans = Array.isArray(state.savedPlans) ? state.savedPlans : [];
    if (!plans.length) {
      root.innerHTML = `<p class="hint">No saved plans yet.</p>`;
      renderEditingNote();
      return;
    }
    root.innerHTML = plans
      .map((plan) => {
        const editing = plan.id === state.editingPlanId;
        const skip = exceptionOn(plan.classDate);
        const skipped = skip && skip.kind === "skip"
          ? `<br><span class="warn-text">No class this day${skip.reason ? `: ${esc(skip.reason)}` : ""}. This saved plan stays.</span>`
          : "";
        const remove = isAdmin()
          ? `<button class="danger" type="button" data-plan-delete="${esc(plan.id)}">Delete</button>`
          : "";
        return `<article class="saved-plan${editing ? " is-editing" : ""}">
          <p>${esc(prettyDate(plan.classDate))} · ${esc(classLabel(plan.ageGroup))}${editing ? " · Editing" : ""}${skipped}<br>${esc(plan.savedBy || "A teacher")} · ${esc(prettyStamp(plan.updatedAt))}</p>
          <div class="btn-grid">
            <button class="ghost" type="button" data-plan-edit="${esc(plan.id)}">Edit</button>
            <button class="ghost" type="button" data-plan-print="${esc(plan.id)}">Print</button>
            <button class="ghost" type="button" data-plan-share="${esc(plan.id)}">Share</button>
            ${remove}
          </div>
        </article>`;
      })
      .join("");
    renderEditingNote();
  }

  function prettyStamp(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso || "");
    return date.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  async function refreshSavedPlans() {
    const body = await window.BJJ_API.send("GET", "/api/plans");
    state.savedPlans = Array.isArray(body.plans) ? body.plans : [];
    state.plansLoaded = true;
    if (state.editingPlanId && !state.savedPlans.some((item) => item.id === state.editingPlanId)) {
      state.editingPlanId = "";
    }
    renderSavedPlans();
  }

  async function saveCurrentPlan() {
    if (!state.plan) {
      toast("Generate a class before saving it.");
      return;
    }
    const date = $("date") ? $("date").value : "";
    if (!isSavableClassDate(date)) {
      toast("Save a plan for a class Tuesday, the 2nd or 4th Tuesday from October 27, 2026.");
      return;
    }
    let ageGroup = state.preset === "toddler" ? "toddler" : P.normalizeAgeKey(state.ageGroup);
    if (
      state.editingPlanId &&
      state.loadedPlanAge &&
      state.loadedPlanAge !== ageGroup &&
      P.normalizeAgeKey(state.loadedPlanAge) === ageGroup
    ) {
      ageGroup = state.loadedPlanAge;
    }
    try {
      await refreshSavedPlans();
    } catch (err) {
      toast(err.message || "Could not check saved plans.");
      return;
    }
    const existing = state.savedPlans.find((item) => item.classDate === date && item.ageGroup === ageGroup);
    if (existing && !window.confirm(`Replace the saved plan for ${prettyDate(date)} · ${classLabel(ageGroup)}?`)) return;
    try {
      const settings = readSettings();
      settings.ageGroup = ageGroup;
      if (ageGroup === "toddler") settings.preset = "toddler";
      const plan = exportedPlan();
      plan.settings = { ...(plan.settings || {}), ...settings };
      if (ageGroup === "toddler") plan.mode = "toddler";
      const saved = await window.BJJ_API.send("PUT", "/api/plans", {
        date,
        ageGroup,
        plan,
      });
      state.editingPlanId = saved.id || "";
      state.loadedPlanAge = saved.ageGroup || ageGroup;
      await refreshSavedPlans();
      toast(existing ? "Saved plan replaced." : "Plan saved.");
    } catch (err) {
      toast(err.message || "Could not save that plan.");
    }
  }

  async function loadSavedPlan(id, opts = {}) {
    const body = await window.BJJ_API.send("GET", `/api/plans/${id}`);
    const plan = sanitizePlan(body.plan);
    if (!plan) {
      toast("That saved plan could not be opened.");
      return false;
    }
    if (plan.settings) applySettings(plan.settings);
    if (body.ageGroup === "toddler" || plan.mode === "toddler") {
      state.preset = "toddler";
      state.ageGroup = "toddler";
      state.loadedPlanAge = "";
    } else if (body.ageGroup) {
      state.loadedPlanAge = body.ageGroup;
      state.ageGroup = P.normalizeAgeKey(body.ageGroup);
      syncAgeButtons();
    }
    if ($("date") && body.classDate) $("date").value = body.classDate;
    state.plan = plan;
    state.preset = plan.mode === "toddler" ? "toddler" : "grace";
    state.editingPlanId = body.id || id;
    retimePlan();
    await refreshSavedPlans();
    setView("plan");
    if (!opts.quiet) toast(`Editing the plan for ${prettyDate(body.classDate)} · ${classLabel(body.ageGroup)}.`);
    return true;
  }

  function startNewPlan() {
    state.editingPlanId = "";
    state.loadedPlanAge = "";
    renderSavedPlans();
    toast("This is a new plan. Save it when you want a copy for this date.");
  }

  function planPrintLines() {
    const lines = [];
    const collect = (root) => {
      const found = [];
      if (!root) return found;
      const clone = root.cloneNode(true);
      clone.querySelectorAll(".no-print, .reps-ctrl, .reroll, .name-live").forEach((el) => el.remove());
      clone
        .querySelectorAll(
          ".plan-kicker, .plan-running-header .right, h1, h2, h3, p, li, tr, figcaption, .sheet-name, .plan-running-footer, img"
        )
        .forEach((el) => {
          if (el.tagName === "IMG" && (el.classList.contains("plan-logo") || el.classList.contains("sheet-logo"))) return;
          const raw = el.tagName === "IMG" ? el.getAttribute("alt") || "" : el.textContent || "";
          const text = String(raw).replace(/\s+/g, " ").trim();
          if (!text) return;
          const tag = el.tagName;
          const kind = tag === "H1" ? "title" : tag === "H2" ? "section" : tag === "H3" ? "item" : "body";
          found.push({ kind, text });
        });
      return found;
    };
    lines.push(...collect($("plan")));
    const sheet = collect($("sheet"));
    if (sheet.length) {
      lines.push({ kind: "break", text: "" });
      lines.push(...sheet);
    }
    return lines;
  }

  function downloadPlanFile(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = (file && file.name) || "grace-bjj-plan.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function sharePlanPdf() {
    if (!state.plan) {
      toast("Generate a class before sharing it.");
      return;
    }
    setView("plan");
    const settings = state.plan.settings || {};
    const ageGroup =
      state.preset === "toddler" || settings.ageGroup === "toddler" ? "toddler" : P.normalizeAgeKey(settings.ageGroup);
    const name = P.planPdfFilename(settings.date, ageGroup);
    const bytes = P.buildPlanPdf(planPrintLines());
    const file = new File([bytes], name, { type: "application/pdf" });
    const title = settings.title || "Grace BJJ Kids plan";
    const result = await P.deliverPlanPdf(file, {
      title,
      text: `${title} · ${classLabel(ageGroup)}`,
      canShare: (payload) => (typeof navigator.canShare === "function" ? navigator.canShare(payload) : false),
      share: (payload) => navigator.share(payload),
      download: downloadPlanFile,
    });
    if (result && result.note) toast(result.note);
  }

  async function printBlankCards(layout) {
    if (!isAdmin()) {
      toast("An admin prints blank cards.");
      return;
    }
    const raw = Number($("blankCount").value);
    const count = Math.max(1, Math.min(24, Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 8));
    $("blankCount").value = String(count);
    try {
      const body = await window.BJJ_API.send("POST", "/api/cards", { count });
      (body.cards || []).forEach(rememberCard);
      renderBlankCards(body.cards || [], layout);
      renderCardRecords();
      setView("cards");
      toast(count === 1 ? "Blank card is ready to print." : `${count} blank cards are ready to print.`);
    } catch (err) {
      toast(err.message || "Could not make blank cards.");
    }
  }

  function outsideSentence(kids) {
    if (!kids || !kids.length) return "";
    const names = kids.map((kid) => kid.name).join(", ");
    return `${names} ${kids.length === 1 ? "is" : "are"} not in this combo class.`;
  }

  function waiverWarning(kids) {
    const missing = (kids || []).filter((kid) => !kid.waiver || !kid.waiver.signed);
    if (!missing.length) return "";
    const names = missing.map((kid) => kid.name).join(", ");
    return ` ${names} ${missing.length === 1 ? "does" : "do"} not have a signed waiver. Check-in is still saved.`;
  }

  function showScanResult(result) {
    const el = $("checkinStatus");
    if (!el) return;
    const leftOut = outsideSentence(result.outside);
    const seen = [].concat(result.known || [], result.dup || []);
    const warned = waiverWarning(seen) + adultScanNote(seen);
    if (result.known.length) {
      const names = result.known.map((kid) => kid.name).join(", ");
      const extra = result.dup.length ? ` ${result.dup.map((kid) => kid.name).join(", ")} already checked in.` : "";
      el.textContent = `${names} ${result.known.length === 1 ? "is" : "are"} here.${extra}${leftOut ? ` ${leftOut}` : ""}${warned}`;
      el.className = "checkin-status ok";
      beep(true);
    } else if (result.dup.length) {
      el.textContent = `${result.dup.map((kid) => kid.name).join(", ")} already checked in.${leftOut ? ` ${leftOut}` : ""}${warned}`;
      el.className = "checkin-status dup";
      beep(false);
    } else if (leftOut) {
      el.textContent = leftOut;
      el.className = "checkin-status dup";
      beep(false);
    } else if (result.unknown.length) {
      el.textContent = "That code is not on this roster.";
      el.className = "checkin-status dup";
      beep(false);
    } else {
      el.textContent = "No Grace card in that photo.";
      el.className = "checkin-status";
    }
    renderCheckinList();
    stationNotice({ kind: "result", result });
  }

  function renderCheckinList() {
    const list = $("checkinList");
    if (!list) return;
    const date = $("checkinDate").value;
    if (state.program === "adult") {
      const note = $("checkinClass");
      if (note) note.textContent = "Adult class, Tuesdays and Thursdays, 6:30–8:00 PM. The same check-in card opens the class card.";
      const ids = adultHere(date);
      if (!state.rosterAdults.length) {
        list.innerHTML = `<li>No adult students on the roster yet.</li>`;
        return;
      }
      list.innerHTML = state.rosterAdults
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((person) => {
          const here = ids.has(person.id);
          const waiver = person.waiver && person.waiver.signed ? "waiver signed" : "no signed waiver";
          const rank = `${P.beltLabel(person.belt)} · ${stripeText(person)}`;
          const line = adultProgressLine(person);
          const progress = line ? ` · ${esc(line)}` : "";
          return `<li class="${here ? "here" : ""}">${esc(person.name)} — ${here ? "here" : "not yet"} · ${esc(rank)} · ${esc(waiver)}${progress}</li>`;
        })
        .join("");
      return;
    }
    const key = P.normalizeAgeKey(state.ageGroup);
    const note = $("checkinClass");
    if (note) {
      note.textContent = P.isCombo(key) ? `${P.comboLabel(key)}. Check-in accepts kids from any of these groups.` : "";
    }
    const entry = classFor(date, key);
    const ids = new Set(entry ? entry.attended : []);
    if (!state.roster.length) {
      list.innerHTML = `<li>No students on the roster yet.</li>`;
      return;
    }
    const kids = P.sortByRank(state.roster).filter((kid) => ids.has(kid.id) || P.kidFitsClass(kid.age, key));
    list.innerHTML = kids
      .map((kid) => `<li class="${ids.has(kid.id) ? "here" : ""}">${esc(kid.name)} — ${ids.has(kid.id) ? "here" : "not yet"}</li>`)
      .join("");
  }

  function beep(ok) {
    try {
      const ctx = beep.ctx || (beep.ctx = new AudioContext());
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = ok ? 880 : 220;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch (err) {
      /* sound is a bonus */
    }
    try {
      if (navigator.vibrate) navigator.vibrate(ok ? 40 : [28, 40, 28]);
    } catch (err) {
      /* haptic is a bonus */
    }
  }

  function cameraProblem() {
    if (!window.isSecureContext) return "insecure";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return "missing";
    return "";
  }

  function cameraCopy(problem) {
    const station = document.body.dataset.station === "scan";
    if (problem === "insecure") {
      return station
        ? "The camera is unavailable. This page needs https before the browser will open the camera."
        : "The camera needs https or localhost. Use a photo instead.";
    }
    if (problem === "missing") {
      return station
        ? "The camera is unavailable in this browser. Pick the class date to see who is checked in."
        : "This browser has no camera access. Upload a photo of the cards instead.";
    }
    if (problem === "denied") {
      return station
        ? "The camera is unavailable. Allow the camera for this site, then press Start camera. You can still pick the class date and see who is checked in."
        : "The camera is not available. Upload a photo of the cards instead.";
    }
    return station
      ? "Point the camera at one card."
      : "Point the camera at one card. A photo of a printed page can check in every card it finds.";
  }

  function cameraHelp(problem) {
    const el = $("cameraNote");
    const issue = problem || cameraProblem();
    const text = cameraCopy(issue);
    if (el) {
      el.textContent = text;
      el.classList.toggle("is-unavailable", !!issue);
    }
    if (document.body.dataset.station === "scan" && issue) paintScanBanner(null, null, "The camera is unavailable.");
    return text;
  }

  function payloadsFromCanvas(canvas) {
    const found = [];
    if (typeof jsQR !== "function") return found;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const scan = (x, y, w, h) => {
      if (w < 48 || h < 48) return;
      const image = ctx.getImageData(x, y, w, h);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
      if (!code || !code.data) return;
      const id = P.parseQr(code.data);
      if (id && !found.includes(id)) found.push(id);
    };
    scan(0, 0, canvas.width, canvas.height);
    [2, 3, 4].forEach((n) => {
      const tileW = Math.round((canvas.width / n) * 1.4);
      const tileH = Math.round((canvas.height / n) * 1.4);
      for (let row = 0; row < n; row += 1) {
        for (let col = 0; col < n; col += 1) {
          const x = Math.max(0, Math.min(canvas.width - 24, Math.round((col * canvas.width) / n - tileW * 0.12)));
          const y = Math.max(0, Math.min(canvas.height - 24, Math.round((row * canvas.height) / n - tileH * 0.12)));
          scan(x, y, Math.min(tileW, canvas.width - x), Math.min(tileH, canvas.height - y));
        }
      }
    });
    return found;
  }

  function canvasFromSource(source) {
    const width = source.videoWidth || source.naturalWidth || source.width;
    const height = source.videoHeight || source.naturalHeight || source.height;
    const canvas = document.createElement("canvas");
    if (!width || !height) return canvas;
    const scale = Math.min(1, 1400 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function rotateCanvas(source, degrees) {
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(source.width * cos + source.height * sin);
    canvas.height = Math.round(source.width * sin + source.height * cos);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    return canvas;
  }

  async function decodeSource(source) {
    const ids = [];
    const add = (raw) => {
      const id = P.parseQr(raw);
      if (id && !ids.includes(id)) ids.push(id);
    };
    if (window.BarcodeDetector) {
      try {
        const detector = new BarcodeDetector({ formats: ["qr_code"] });
        const codes = await detector.detect(source);
        codes.forEach((code) => add(code.rawValue));
        if (ids.length) return ids;
      } catch (err) {
        /* fall through to jsQR */
      }
    }
    const take = (parsed) => {
      if (!parsed || ids.includes(parsed)) return;
      if (String(parsed).startsWith("parent:")) {
        ids.push(parsed);
        return;
      }
      add(`GBJJ1|${parsed}|${P.qrChecksum(parsed)}`);
    };
    const canvas = canvasFromSource(source);
    payloadsFromCanvas(canvas).forEach(take);
    if (ids.length) return ids;
    [-8, 8, -16, 16].some((degrees) => {
      payloadsFromCanvas(rotateCanvas(canvas, degrees)).forEach(take);
      return ids.length > 0;
    });
    return ids;
  }

  async function scanVideoFrame() {
    if (document.body.dataset.station === "scan") {
      stationTicks += 1;
      document.body.dataset.scanTicks = String(stationTicks);
    }
    const video = $("checkinVideo");
    if (!video || video.readyState < 2) return;
    const ids = await decodeSource(video);
    if (!ids.length) return;
    if (document.body.dataset.station === "scan") {
      const key = ids.slice().sort().join("|");
      const now = Date.now();
      if (scanVideoFrame.lastKey === key && now - (scanVideoFrame.lastAt || 0) < 2500) return;
      scanVideoFrame.lastKey = key;
      scanVideoFrame.lastAt = now;
      for (const id of ids) {
        const found = resolveScan(id);
        if (found.type === "student") {
          const person = allStudents().find((item) => item.id === found.id);
          if (person && person.program !== "adult" && typeof P.kidGroupId === "function") {
            const group = P.kidGroupId(person.age);
            if (group) state.ageGroup = group;
          }
        }
        await handleScans([id]);
      }
      return;
    }
    await handleScans(ids);
  }

  async function startCamera() {
    const problem = cameraProblem();
    const blocked = cameraHelp(problem);
    if (problem) {
      if ($("checkinStatus")) {
        $("checkinStatus").textContent = blocked;
        $("checkinStatus").className = document.body.dataset.station === "scan" ? "scan-sr" : "checkin-status dup";
      }
      return;
    }
    try {
      stopCamera();
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      const video = $("checkinVideo");
      video.srcObject = cameraStream;
      await video.play();
      cameraTimer = window.setInterval(() => {
        scanVideoFrame();
      }, 700);
      if ($("checkinStatus")) {
        $("checkinStatus").textContent = "Looking for a card…";
        $("checkinStatus").className = document.body.dataset.station === "scan" ? "scan-sr" : "checkin-status";
      }
      if ($("cameraNote")) $("cameraNote").classList.remove("is-unavailable");
      if (document.body.dataset.station === "scan") paintScanBanner(null, null, "Looking for a card…");
    } catch (err) {
      const text = cameraHelp("denied");
      if ($("checkinStatus")) {
        $("checkinStatus").textContent = text;
        $("checkinStatus").className = document.body.dataset.station === "scan" ? "scan-sr" : "checkin-status dup";
      }
    }
  }

  function stopCamera() {
    if (cameraTimer) window.clearInterval(cameraTimer);
    cameraTimer = 0;
    if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
    const video = $("checkinVideo");
    if (video) video.srcObject = null;
  }

  async function decodePhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ids = await decodeSource(image);
      if (!ids.length) {
        $("checkinStatus").textContent = "No Grace card in that photo.";
        $("checkinStatus").className = "checkin-status";
        return;
      }
      await handleScans(ids);
    } catch (err) {
      toast("Could not read that photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function bind() {
    syncAgeButtons();
    bindResetPassword();
    document.querySelectorAll("[data-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = $(btn.dataset.for);
        if (!input) return;
        const min = Number(input.min || 0);
        const max = Number(input.max || 12);
        input.value = String(Math.max(min, Math.min(max, Number(input.value) + Number(btn.dataset.step))));
        onClassField(input.id);
      });
    });

    [
      "title",
      "ages",
      "date",
      "startTime",
      "totalMin",
      "openingMin",
      "waterMin",
      "finishMin",
      "warmupCount",
      "lessonCount",
      "gameCount",
      "kidCount",
      "adultCount",
      "firstClass",
      "warmupMin",
      "baseMin",
      "lessonMin",
      "sparringMin",
      "gameMin",
      "themeLock",
    ].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", () => onClassField(id));
      el.addEventListener("change", () => onClassField(id));
    });

    listen("ageGroup", "click", (event) => {
      const btn = event.target.closest("button[data-group]");
      if (!btn) return;
      toggleAgeGroup(btn.dataset.group);
    });

    listen("instructorPick", "change", () => {
      const value = $("instructorPick").value;
      state.hadInstructor = true;
      if (value === "__saved__") state.instructorId = "";
      else {
        state.instructorId = value;
        const person = staffById(value);
        state.instructorName = person ? person.name : "";
      }
      state.assistantIds = assistantIdList().filter((id) => id !== state.instructorId);
      renderStaffPickers();
      syncPlanCounts();
    });
    listen("addAssistantBtn", "click", () => {
      const pick = $("assistantPick");
      if (!pick) return;
      const id = pick.value;
      const person = staffById(id);
      if (!person || !canAssist(person) || id === state.instructorId || assistantIdList().includes(id)) return;
      state.assistantIds.push(id);
      state.helpersApplied = true;
      state.freeHelperNames = [];
      renderStaffPickers();
      syncPlanCounts();
    });
    listen("assistantList", "click", (event) => {
      const btn = event.target.closest("[data-remove-assistant]");
      if (!btn) return;
      state.assistantIds = assistantIdList().filter((id) => id !== btn.dataset.removeAssistant);
      state.helpersApplied = true;
      state.freeHelperNames = [];
      renderStaffPickers();
      syncPlanCounts();
    });

    $("suggestDateBtn").addEventListener("click", () => {
      $("date").value = nextMeetingIso(new Date());
      onClassField("date");
      toast("Date set to the next class.");
    });
    $("rosterCountBtn").addEventListener("click", () => {
      $("kidCount").value = String(state.roster.length);
      onClassField("kidCount");
    });
    $("addKidBtn").addEventListener("click", addKid);
    if ($("saveKidsCap")) $("saveKidsCap").addEventListener("click", saveKidsCap);
    $("rosterName").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addKid();
      }
    });
    $("rosterList").addEventListener("change", async (event) => {
      if (event.target.dataset.cardKid) {
        state.cardPick[event.target.dataset.cardKid] = event.target.checked;
        return;
      }
      const card = event.target.closest(".roster-card");
      if (!card) return;
      const kid = state.roster.find((item) => item.id === card.dataset.id);
      if (!kid) return;
      let belt = kid.belt;
      let stripes = kid.stripes;
      if (event.target.dataset.roster === "belt" && P.BELT_ORDER.includes(event.target.value)) belt = event.target.value;
      if (event.target.dataset.roster === "stripes") stripes = P.clampInt(event.target.value, 0, 4, 0);
      await saveRank(kid, belt, stripes);
    });
    function signatureSrc(value) {
      const src = String(value || "").trim();
      return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(src) ? src : "";
    }

    function waiverField(label, value) {
      const text = String(value == null ? "" : value).trim();
      if (!text) return "";
      return `<div class="waiver-field"><dt>${esc(label)}</dt><dd>${esc(text)}</dd></div>`;
    }

    function openWaiverSheet(detail) {
      const view = $("waiverView");
      const sheet = $("waiverPrintSheet");
      if (!view || !sheet || !detail) return;
      const payload = detail.payload && typeof detail.payload === "object" ? detail.payload : {};
      const goals = Array.isArray(payload.goals)
        ? payload.goals.filter((item) => typeof item === "string" && item.trim()).join(", ")
        : "";
      const kind = detail.kind === "adult" ? "Adult class" : "Kids class";
      const emergency = [payload.emergencyName, payload.emergencyPhone].filter(Boolean).join(" · ");
      const signature = signatureSrc(detail.signature);
      const parentSignature = signatureSrc(detail.parentSignature);
      sheet.innerHTML =
        `<header class="waiver-print-head">` +
        `<p class="waiver-kicker">Grace BJJ · signed enrollment</p>` +
        `<h1>${esc(detail.participantName || "")}</h1>` +
        `<p>${esc(kind)}</p>` +
        `</header>` +
        `<dl class="waiver-fields">` +
        waiverField("Signed", detail.signedOn) +
        waiverField("Signed by", detail.signerName) +
        waiverField("Printed name", payload.printName) +
        waiverField("Typed name", payload.typedName) +
        waiverField("Date of birth", detail.dob) +
        waiverField("Email", detail.email) +
        waiverField("Phone", detail.phone) +
        waiverField("Address", payload.address) +
        waiverField("Parent or guardian", payload.parentName) +
        waiverField("Emergency contact", emergency) +
        waiverField("Goals", goals) +
        waiverField("Injuries or medical notes", payload.injuries) +
        waiverField("Parent or guardian printed name", payload.parentPrintName) +
        `</dl>` +
        (signature
          ? `<figure class="waiver-sign"><figcaption>Signature</figcaption><img alt="Signature" src="${signature}" /></figure>`
          : "") +
        (parentSignature
          ? `<figure class="waiver-sign"><figcaption>Parent or guardian signature</figcaption><img alt="Parent or guardian signature" src="${parentSignature}" /></figure>`
          : "");
      view.hidden = false;
      const close = $("waiverPrintClose");
      if (close) close.focus();
    }

    function closeWaiverSheet() {
      const view = $("waiverView");
      if (view) view.hidden = true;
      if (document.body.dataset.print === "waiver") delete document.body.dataset.print;
    }

    function printWaiverSheet() {
      if (!$("waiverView") || $("waiverView").hidden) return;
      document.body.dataset.print = "waiver";
      const finish = () => {
        window.removeEventListener("afterprint", finish);
      };
      window.addEventListener("afterprint", finish);
      window.print();
    }

    async function printStaffWaiver(waiverId) {
      const detail = await window.BJJ_API.send("GET", `/api/waivers/${waiverId}`);
      openWaiverSheet(detail);
    }

    if ($("waiverPrintBtn")) $("waiverPrintBtn").addEventListener("click", printWaiverSheet);
    if ($("waiverPrintClose")) $("waiverPrintClose").addEventListener("click", closeWaiverSheet);

    async function saveKidName(kid, rawName) {
      const name = String(rawName || "").trim().slice(0, 40);
      if (!name) {
        toast("Add the student's name.");
        return;
      }
      const saved = await window.BJJ_API.send("POST", `/api/students/${kid.id}/name`, { name });
      state.renamingId = "";
      rememberStudent(saved);
      renderRoster();
      renderAdultRoster();
      if (state.view === "progress") renderProgress();
      if (state.view === "checkin") renderCheckinList();
      if (state.view === "calendar") renderClassCalendar();
      if (state.view === "cards" && state.openCardId === kid.id) {
        const current = allStudents().find((item) => item.id === kid.id);
        if (current) openCheckinCard(current);
      }
      if (state.plan) retimePlan();
      refreshChangeLog().catch(() => {});
      toast("Name saved.");
    }

    $("rosterList").addEventListener("submit", async (event) => {
      const form = event.target.closest("form[data-roster='rename-form']");
      if (!form) return;
      event.preventDefault();
      const card = form.closest(".roster-card");
      const kid = card && state.roster.find((item) => item.id === card.dataset.id);
      if (!kid) return;
      const input = form.querySelector("[data-roster='rename-input']");
      try {
        await saveKidName(kid, input ? input.value : "");
      } catch (err) {
        toast(err.message || "Could not save that name.");
      }
    });

    $("rosterList").addEventListener("click", async (event) => {
      const card = event.target.closest(".roster-card");
      const kid = card && state.roster.find((item) => item.id === card.dataset.id);
      if (event.target.closest("button[data-roster='rename']") && kid) {
        state.renamingId = kid.id;
        renderRoster();
        const input = $("rosterList").querySelector(`[data-id="${kid.id}"] [data-roster="rename-input"]`);
        if (input) {
          input.focus();
          input.select();
        }
        return;
      }
      if (event.target.closest("button[data-roster='rename-cancel']")) {
        state.renamingId = "";
        renderRoster();
        return;
      }
      if (event.target.closest("button[data-roster='waiver']") && kid && kid.waiver && kid.waiver.waiverId) {
        try {
          await printStaffWaiver(kid.waiver.waiverId);
        } catch (err) {
          toast(err.message || "Could not open that form.");
        }
        return;
      }
      if (event.target.closest("button[data-roster='token']") && kid) {
        try {
          const saved = await window.BJJ_API.send("POST", `/api/students/${kid.id}/parent-token`, {});
          kid.parentToken = saved.parentToken || "";
          toast("New parent code saved. Print the card again.");
          renderRoster();
        } catch (err) {
          toast(err.message || "Could not replace the parent code.");
        }
        return;
      }
      if (event.target.closest("button[data-roster='revoke']") && kid) {
        try {
          await window.BJJ_API.send("POST", `/api/students/${kid.id}/parent-token`, { revoke: true });
          kid.parentToken = "";
          toast("Parent code turned off.");
          renderRoster();
        } catch (err) {
          toast(err.message || "Could not turn off the parent code.");
        }
        return;
      }
      const btn = event.target.closest("button[data-roster='delete']");
      if (!btn || !card) return;
      if (!isAdmin()) {
        toast("An admin removes students.");
        return;
      }
      const id = card.dataset.id;
      try {
        const removed = await window.BJJ_API.send("DELETE", `/api/students/${id}`);
        if (removed && removed.kidsEnrollment) state.kidsEnrollment = removed.kidsEnrollment;
      } catch (err) {
        toast(err.message || "Could not remove that student.");
        return;
      }
      state.roster = state.roster.filter((kid) => kid.id !== id);
      renderRoster();
      syncPlanCounts();
    });

    $("generateBtn").addEventListener("click", () => {
      state.preset = "grace";
      state.themeOffset = 0;
      state.themeSkip = 0;
      buildPlan({ mode: "grace" });
      pickSheetForClass();
      toast("New Grace class generated.");
    });
    $("firstPlanBtn").addEventListener("click", () => loadFirstClass(false));
    $("rerollWarmBtn").addEventListener("click", () => {
      buildPlan({
        mode: state.plan?.mode || state.preset,
        keep: { lesson: idsOf("lesson"), game: idsOf("game"), base: idsOf("base") },
        prefer: { warmup: [] },
      });
      toast("Warm-ups shuffled.");
    });
    $("rerollLessonBtn").addEventListener("click", () => {
      const mode = state.plan?.mode || state.preset;
      if (mode === "grace" && $("themeLock").value) state.themeOffset += 1;
      else if (mode === "grace") state.themeSkip += 1;
      buildPlan({
        mode,
        keep: { warmup: idsOf("warmup"), game: idsOf("game"), base: idsOf("base") },
        prefer: { lesson: [], warmup: idsOf("warmup"), game: idsOf("game") },
        keepSession: true,
      });
      toast("Technique shuffled.");
    });
    $("rerollGameBtn").addEventListener("click", () => {
      buildPlan({
        mode: state.plan?.mode || state.preset,
        keep: { warmup: idsOf("warmup"), lesson: idsOf("lesson"), base: idsOf("base") },
        prefer: { game: [] },
      });
      toast("Play shuffled.");
    });

    $("printBtn").addEventListener("click", () => {
      delete document.body.dataset.print;
      setView("plan");
      window.print();
    });
    if ($("sharePlanBtn")) {
      $("sharePlanBtn").addEventListener("click", () => {
        sharePlanPdf().catch((err) => toast((err && err.message) || "Could not share this plan."));
      });
    }
    $("printLessonBtn").addEventListener("click", () => {
      document.body.dataset.print = "lesson";
      setView("plan");
      const finish = () => {
        delete document.body.dataset.print;
        window.removeEventListener("afterprint", finish);
      };
      window.addEventListener("afterprint", finish);
      window.print();
    });
    if ($("editReturnBtn")) $("editReturnBtn").addEventListener("click", () => setView("review"));
    if ($("editReturnMenu")) {
      $("editReturnMenu").addEventListener("click", () => {
        document.body.classList.add("menu-open");
        if ($("menuToggle")) $("menuToggle").setAttribute("aria-expanded", "true");
        if ($("sidebar")) $("sidebar").focus();
      });
    }
    $("editToggle").addEventListener("click", () => {
      state.showItemShuffle = !state.showItemShuffle;
      $("editToggle").textContent = state.showItemShuffle ? "Hide shuffle on items" : "Show shuffle on items";
      renderPlan();
    });

    $("libTabs").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-cat]");
      if (!btn) return;
      state.libCat = btn.dataset.cat;
      [...$("libTabs").children].forEach((child) => child.classList.toggle("on", child === btn));
      renderLibrary();
    });

    $("addBtn").addEventListener("click", () => openModal(null));
    $("cancelModal").addEventListener("click", closeModal);
    $("modalBack").addEventListener("click", (event) => {
      if (event.target === $("modalBack")) closeModal();
    });
    $("activityForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const activity = formActivity();
      if (!activity.name) {
        toast("Give it a name.");
        return;
      }
      const cleaned = P.sanitizeActivity(activity, builtinIds());
      if (!cleaned.ok) {
        toast(cleaned.reason);
        return;
      }
      const idx = state.custom.findIndex((item) => item.id === cleaned.activity.id);
      if (idx >= 0) state.custom[idx] = cleaned.activity;
      else state.custom.push(cleaned.activity);
      state.reps[cleaned.activity.id] = cleaned.activity.reps;
      state.libCat = cleaned.activity.category;
      [...$("libTabs").children].forEach((child) => {
        child.classList.toggle("on", child.dataset.cat === cleaned.activity.category);
      });
      save();
      renderLibrary();
      updateMeta();
      closeModal();
      toast(`Saved “${cleaned.activity.name}”.`);
    });

    $("libraryList").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-act]");
      const card = event.target.closest(".card");
      if (!btn || !card) return;
      const id = card.dataset.id;
      const act = btn.dataset.act;
      const item = findActivity(id);
      if (act === "reps") {
        bumpReps(id, Number(btn.dataset.delta), state.libCat);
        return;
      }
      if (act === "pin") {
        state.pinned = state.pinned.includes(id)
          ? state.pinned.filter((value) => value !== id)
          : state.pinned.concat(id);
      }
      if (act === "toggle") {
        state.disabled = state.disabled.includes(id)
          ? state.disabled.filter((value) => value !== id)
          : state.disabled.concat(id);
      }
      if (act === "delete") {
        state.custom = state.custom.filter((activity) => activity.id !== id);
        state.pinned = state.pinned.filter((value) => value !== id);
        state.disabled = state.disabled.filter((value) => value !== id);
        delete state.reps[id];
        ["warmup", "base", "lesson", "games"].forEach((key) => {
          if (!state.plan?.[key]?.items) return;
          state.plan[key].items = state.plan[key].items.filter((entry) => entry.id !== id);
          if (!state.plan[key].items.length) delete state.plan[key];
        });
        toast("Removed from the library.");
        if (state.plan) retimePlan();
      }
      if (act === "edit") openModal(item);
      if (act === "copy") {
        openModal({ ...item, id: "", builtin: false, name: `${item.name} (yours)` });
        return;
      }
      save();
      renderLibrary();
      updateMeta();
    });

    $("plan").addEventListener("input", (event) => {
      const input = event.target.closest("[data-plan-search]");
      if (!input) return;
      state.planQuery[input.dataset.planSearch] = input.value;
      state.planFocus = { kind: "search", section: input.dataset.planSearch, pos: input.selectionStart };
      renderPlan();
    });

    const REORDER_SLOP = 8;
    let reorderDrag = null;
    let swallowPlanClick = false;

    function clearReorderMarks() {
      document.body.classList.remove("is-reordering");
      document.querySelectorAll("#plan .item.is-dragging, #plan .item.drop-before, #plan .item.drop-after").forEach((el) => {
        el.classList.remove("is-dragging", "drop-before", "drop-after");
      });
    }

    function sectionItems(section) {
      return [...document.querySelectorAll("#plan .item[data-plan-section]")].filter(
        (item) => item.dataset.planSection === section && !item.classList.contains("is-search-hidden") && item.dataset.id
      );
    }

    function markReorderDrop(clientY) {
      document.querySelectorAll("#plan .item.drop-before, #plan .item.drop-after").forEach((el) => {
        el.classList.remove("drop-before", "drop-after");
      });
      if (!reorderDrag) return;
      const items = sectionItems(reorderDrag.section).filter((item) => item.dataset.id !== reorderDrag.id);
      let choice = null;
      items.forEach((item) => {
        if (choice && choice.placement === "before") return;
        const rect = item.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (clientY < mid) choice = { id: item.dataset.id, placement: "before", el: item };
        else choice = { id: item.dataset.id, placement: "after", el: item };
      });
      reorderDrag.targetId = choice ? choice.id : "";
      reorderDrag.placement = choice ? choice.placement : "before";
      if (choice) choice.el.classList.add(choice.placement === "before" ? "drop-before" : "drop-after");
    }

    function scrollReorderEdge() {
      if (!reorderDrag || !reorderDrag.active) {
        if (reorderDrag) reorderDrag.frame = 0;
        return;
      }
      const edge = 72;
      const y = reorderDrag.clientY;
      let delta = 0;
      if (y < edge) delta = -Math.max(6, Math.ceil((edge - y) / 3));
      else if (y > window.innerHeight - edge) delta = Math.max(6, Math.ceil((y - (window.innerHeight - edge)) / 3));
      if (delta && document.scrollingElement) {
        document.scrollingElement.scrollTop += delta;
        markReorderDrop(y);
      }
      reorderDrag.frame = requestAnimationFrame(scrollReorderEdge);
    }

    function stopReorderDrag() {
      if (reorderDrag && reorderDrag.frame) cancelAnimationFrame(reorderDrag.frame);
      reorderDrag = null;
      clearReorderMarks();
    }

    $("plan").addEventListener("pointerdown", (event) => {
      const handle = event.target.closest(".reorder-handle");
      if (!handle || event.button > 0) return;
      if (!P.REORDER_SECTIONS.includes(handle.dataset.reorder)) return;
      handle.focus();
      reorderDrag = {
        pointerId: event.pointerId,
        section: handle.dataset.reorder,
        id: handle.dataset.id,
        startX: event.clientX,
        startY: event.clientY,
        clientY: event.clientY,
        active: false,
        targetId: "",
        placement: "before",
        frame: 0,
      };
      try { handle.setPointerCapture(event.pointerId); } catch (err) { /* the pointer can end before capture */ }
    });
    $("plan").addEventListener("pointermove", (event) => {
      if (!reorderDrag || event.pointerId !== reorderDrag.pointerId) return;
      const dx = event.clientX - reorderDrag.startX;
      const dy = event.clientY - reorderDrag.startY;
      if (!reorderDrag.active) {
        if (dx * dx + dy * dy < REORDER_SLOP * REORDER_SLOP) return;
        reorderDrag.active = true;
        swallowPlanClick = true;
        document.body.classList.add("is-reordering");
        const source = sectionItems(reorderDrag.section).find((item) => item.dataset.id === reorderDrag.id);
        if (source) source.classList.add("is-dragging");
        reorderDrag.frame = requestAnimationFrame(scrollReorderEdge);
      }
      event.preventDefault();
      reorderDrag.clientY = event.clientY;
      markReorderDrop(event.clientY);
    }, { passive: false });
    $("plan").addEventListener("pointerup", (event) => {
      if (!reorderDrag || event.pointerId !== reorderDrag.pointerId) return;
      if (reorderDrag.active) markReorderDrop(event.clientY);
      const pending = reorderDrag.active
        ? {
            section: reorderDrag.section,
            id: reorderDrag.id,
            targetId: reorderDrag.targetId,
            placement: reorderDrag.placement,
          }
        : null;
      stopReorderDrag();
      if (!pending || !pending.targetId) return;
      applyReorder(pending.section, pending.id, pending.targetId, pending.placement);
    });
    $("plan").addEventListener("pointercancel", (event) => {
      if (!reorderDrag || event.pointerId !== reorderDrag.pointerId) return;
      stopReorderDrag();
    });
    $("plan").addEventListener("keydown", (event) => {
      const handle = event.target.closest(".reorder-handle");
      if (!handle) return;
      if (event.key === "Escape" && reorderDrag) {
        event.preventDefault();
        stopReorderDrag();
        return;
      }
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      applyReorderStep(handle.dataset.reorder, handle.dataset.id, event.key === "ArrowUp" ? -1 : 1);
    });
    document.addEventListener("keydown", (event) => {
      if (!reorderDrag || event.key !== "Escape") return;
      event.preventDefault();
      stopReorderDrag();
    });

    $("plan").addEventListener("click", (event) => {
      const sparringBtn = event.target.closest("[data-sparring-toggle]");
      if (sparringBtn && state.plan) {
        state.plan.sparringChoice = "manual";
        state.plan.sparringEnabled = !state.plan.sparringEnabled;
        state.plan.sparringReason = "";
        retimePlan();
        return;
      }
      if (swallowPlanClick) {
        swallowPlanClick = false;
        event.preventDefault();
        return;
      }
      const step = event.target.closest("[data-move]");
      if (step) {
        if (step.disabled) return;
        applyReorderStep(step.dataset.reorder, step.dataset.id, step.dataset.move === "up" ? -1 : 1);
        return;
      }
      const clear = event.target.closest("[data-plan-clear]");
      if (clear) {
        if (clear.disabled) return;
        const section = clear.dataset.planClear;
        state.planQuery[section] = "";
        state.planFocus = { kind: "search", section, pos: 0 };
        renderPlan();
        return;
      }
      const override = event.target.closest("[data-plan-override]");
      if (override) {
        const section = override.dataset.planOverride;
        const id = override.dataset.id;
        const key = blockKey(section);
        const ids = (state.plan?.[key]?.items || []).map((item) => item.id);
        if (!ids.includes(id)) ids.unshift(id);
        state.planFocus = { kind: "toggle", section, id };
        setSectionItems(section, ids, { overrideId: id });
        return;
      }
      const toggle = event.target.closest("[data-plan-toggle]");
      if (toggle) {
        const section = toggle.dataset.planToggle;
        const id = toggle.dataset.id;
        const key = blockKey(section);
        const ids = (state.plan?.[key]?.items || []).map((item) => item.id);
        state.planFocus = { kind: "toggle", section, id };
        setSectionItems(section, P.togglePlanIds(ids, id));
        return;
      }
      const repsBtn = event.target.closest("[data-reps]");
      if (repsBtn) {
        bumpReps(repsBtn.dataset.id, Number(repsBtn.dataset.reps), repsBtn.dataset.section, true);
        return;
      }
      const btn = event.target.closest("[data-swap]");
      if (!btn) return;
      swapOne(btn.dataset.swap, btn.dataset.id);
    });

    $("exportBtn").addEventListener("click", () => exportBackup());
    $("importBtn").addEventListener("click", () => $("importFile").click());
    $("importFile").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        stashImport(data);
        const result = importLibrary(data, { replace: false, skipAttendance: true });
        if (!result.ok) {
          toast(result.reason);
          return;
        }
        const sheets = await importUploads(data.uploads);
        save();
        renderLibrary();
        renderRoster();
        updateMeta();
        if (state.plan) renderPlan();
        renderSheet();
        renderSheetList();
        const skip = result.skipped ? ` Skipped ${result.skipped}.` : "";
        const remap = result.remapped ? ` Remapped ${result.remapped} id${result.remapped === 1 ? "" : "s"}.` : "";
        toast(`Imported ${result.kept} activities${sheets ? ` and ${sheets} sheets` : ""}.${skip}${remap}`);
        const banner = $("importBanner");
        if (banner) banner.classList.toggle("hidden", !localStorage.getItem(IMPORT_KEY));
      } catch {
        toast("Could not read that file.");
      }
    });

    $("firstSheetBtn").addEventListener("click", () => setSheet("first-gi"));
    $("randomSheetBtn").addEventListener("click", () => setSheet(randomSheetId(state.sheetId)));
    $("uploadSheetBtn").addEventListener("click", () => $("sheetFile").click());
    $("sheetFile").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (file) await handleSheetUpload(file);
    });
    $("sheetList").addEventListener("click", async (event) => {
      const btn = event.target.closest("button[data-act]");
      const card = event.target.closest("[data-sheet]");
      if (!btn || !card) return;
      const id = card.dataset.sheet;
      if (btn.dataset.act === "use") setSheet(id);
      if (btn.dataset.act === "edit-sheet") openSheetEditor(id);
      if (btn.dataset.act === "clear-sheet") {
        await writeSheetPrompts(id, state.uploads.find((sheet) => sheet.id === id)?.title, []);
        toast("Cleared prompts and arrows.");
      }
      if (btn.dataset.act === "delete-sheet") {
        await deleteUpload(id);
        if (state.sheetId === id) setSheet(randomSheetId(id), true);
        else {
          renderSheetList();
          save();
        }
        toast("Removed that coloring sheet.");
      }
      if (btn.dataset.act === "publish-sheet") {
        const sheet = state.uploads.find((item) => item.id === id);
        if (!sheet || !isAdmin()) return;
        try {
          const saved = await window.BJJ_API.send("POST", "/api/sheets", {
            clientId: sheet.id,
            title: sheet.title || sheet.name,
            theme: "custom",
            caption: "",
            image: sheet.src,
            published: true,
          });
          const idx = state.serverSheets.findIndex((row) => row.id === saved.id || row.clientId === sheet.id);
          if (idx >= 0) state.serverSheets[idx] = saved;
          else state.serverSheets.push(saved);
          renderSheetList();
          toast("Parents can open that sheet from the coloring page.");
        } catch (err) {
          toast(err.message || "Could not publish that sheet.");
        }
      }
    });
    $("sheetForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const id = $("sheetEditId").value;
      const lines = $("sheetEditPrompts").value.split("\n").map((line) => line.trim()).filter(Boolean);
      await writeSheetPrompts(id, $("sheetEditTitle").value, lines);
      closeSheetEditor();
      toast("Saved coloring prompts.");
    });
    $("clearSheetPrompts").addEventListener("click", async () => {
      const id = $("sheetEditId").value;
      await writeSheetPrompts(id, $("sheetEditTitle").value, []);
      closeSheetEditor();
      toast("Cleared prompts and arrows.");
    });
    $("cancelSheetModal").addEventListener("click", closeSheetEditor);
    $("sheetModal").addEventListener("click", (event) => {
      if (event.target === $("sheetModal")) closeSheetEditor();
    });

      document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeModal();
        closeSheetEditor();
        closeWaiverSheet();
        if (state.renamingId) {
          state.renamingId = "";
          renderRoster();
        }
        document.body.classList.remove("menu-open");
        if ($("menuToggle")) $("menuToggle").setAttribute("aria-expanded", "false");
      }
    });

    $("viewSwitch").addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-view]");
      if (btn) setView(btn.dataset.view);
    });
    if ($("programSwitch")) {
      $("programSwitch").addEventListener("click", (event) => {
        const btn = event.target.closest("button[data-program]");
        if (btn) applyProgram(btn.dataset.program);
      });
    }
    if ($("adultRosterList")) {
      $("adultRosterList").addEventListener("change", async (event) => {
        const beltPick = event.target.dataset.rankBelt;
        const stripePick = event.target.dataset.rankStripes;
        if (!beltPick && !stripePick) return;
        const id = beltPick || stripePick;
        const person = (state.rosterAdults || []).find((item) => item.id === id);
        if (!person) return;
        const root = event.target.closest("[data-id]");
        const beltEl = root && root.querySelector("[data-rank-belt]");
        const stripeEl = root && root.querySelector("[data-rank-stripes]");
        await saveRank(person, beltEl ? beltEl.value : person.belt, stripeEl ? Number(stripeEl.value) : person.stripes);
      });
      $("adultRosterList").addEventListener("click", async (event) => {
        const waiverBtn = event.target.closest("button[data-roster='waiver']");
        if (waiverBtn) {
          const block = waiverBtn.closest("[data-id]");
          const person = block && (state.rosterAdults || []).find((item) => item.id === block.dataset.id);
          if (person && person.waiver && person.waiver.waiverId) {
            try {
              await printStaffWaiver(person.waiver.waiverId);
            } catch (err) {
              toast(err.message || "Could not open that form.");
            }
          }
          return;
        }
        const delta = event.target.closest("[data-stripe-delta]");
        if (!delta || delta.disabled) return;
        const person = (state.rosterAdults || []).find((item) => item.id === delta.dataset.rankStudent);
        if (!person) return;
        const current = P.clampInt(person.stripes, 0, 4, 0);
        const next = current + Number(delta.dataset.stripeDelta || 0);
        if (next < 0 || next > 4) return;
        await saveRank(person, person.belt, next);
      });
    }
    if ($("addAdultBtn")) $("addAdultBtn").addEventListener("click", () => addAdult());
    if ($("adultName")) {
      $("adultName").addEventListener("keydown", (event) => {
        if (event.key === "Enter") addAdult();
      });
    }
    $("reviewView").addEventListener("click", (event) => {
      const attend = event.target.closest("[data-attend]");
      if (attend) {
        toggleReviewAttend(attend.dataset.attend);
        return;
      }
      if (event.target.closest("#editClassBtn")) {
        startEditClass();
        return;
      }
      const undo = event.target.closest("[data-undo-skip]");
      if (undo) {
        setSkipReason(undo.dataset.undoSkip, "");
        return;
      }
      const removeOff = event.target.closest("[data-off-remove]");
      if (removeOff) {
        const id = removeOff.dataset.offRemove;
        if (state.reviewDraft) state.reviewDraft.offScript = state.reviewDraft.offScript.filter((item) => item.id !== id);
        releaseSkippedProgress(id, { revertIntroduced: false })
          .catch((err) => {
            toast(err.message || "Could not update progress.");
            resync().catch(() => {});
          })
          .then(() => renderReview());
        return;
      }
      if (event.target.closest("#offScriptAdd")) {
        addOffScriptText();
        return;
      }
      if (event.target.closest("#offScriptLibraryAdd")) {
        addOffScriptFromLibrary();
        return;
      }
      const markAll = event.target.closest("[data-mark-all]");
      if (markAll) {
        const ids = [...document.querySelectorAll("#reviewView .chip.on")].map((btn) => btn.dataset.attend).filter(Boolean);
        if (!ids.length) {
          toast("Mark who was here first.");
          return;
        }
        const techId = markAll.dataset.tech;
        if (skipIsActive(state.reviewDraft && state.reviewDraft.skips[techId])) return;
        const levelId = markAll.dataset.markAll;
        const own = ids.filter((kidId) => isOwnRecord(state.roster.find((kid) => kid.id === kidId)));
        const allowed = ids.filter((kidId) => !own.includes(kidId));
        if (!allowed.length) {
          toast("Ask another staff member to update your record.");
          return;
        }
        if (own.length) toast("Ask another staff member to update your record.");
        const keep = new Set(ids);
        allowed.forEach((kidId) => setLevel(kidId, techId, levelId));
        renderReview(keep);
        Promise.all(
          allowed.map((kidId) =>
            window.BJJ_API.send("PUT", "/api/levels", { studentId: kidId, techId, level: levelId })
          )
        ).catch((err) => {
          toast(err.message || "Could not save that level.");
          resync().catch(() => {});
        });
        return;
      }
      const level = event.target.closest("[data-level]");
      if (level) {
        const kid = state.roster.find((item) => item.id === level.dataset.kid);
        if (isOwnRecord(kid)) {
          toast("Ask another staff member to update your record.");
          return;
        }
        if (skipIsActive(state.reviewDraft && state.reviewDraft.skips[level.dataset.tech])) return;
        const keep = new Set(
          [...document.querySelectorAll("#reviewView .chip.on")].map((btn) => btn.dataset.attend)
        );
        setLevel(level.dataset.kid, level.dataset.tech, level.dataset.level);
        window.BJJ_API.send("PUT", "/api/levels", {
          studentId: level.dataset.kid,
          techId: level.dataset.tech,
          level: level.dataset.level,
        }).catch((err) => {
          toast(err.message || "Could not save that level.");
          resync().catch(() => {});
        });
        renderReview(keep);
        return;
      }
      if (event.target.closest("#saveClassBtn")) saveReviewedClass();
    });
    $("reviewView").addEventListener("change", (event) => {
      const select = event.target.closest("[data-skip-tech]");
      if (!select) return;
      setSkipReason(select.dataset.skipTech, select.value).catch((err) => {
        toast(err.message || "Could not update that skip.");
        resync().catch(() => {});
      });
    });
    $("reviewView").addEventListener("input", (event) => {
      const skipNote = event.target.closest("[data-skip-note]");
      if (skipNote) {
        setSkipNote(skipNote.dataset.skipNote, skipNote.value, skipNote.selectionStart).catch((err) => {
          toast(err.message || "Could not update that skip.");
          resync().catch(() => {});
        });
        return;
      }
      const offNote = event.target.closest("[data-off-note]");
      if (!offNote || !state.reviewDraft) return;
      const item = state.reviewDraft.offScript.find((row) => row.id === offNote.dataset.offNote);
      if (item) item.note = offNote.value;
    });
    $("reviewView").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.id === "offScriptText") {
        event.preventDefault();
        addOffScriptText();
      }
    });
    $("progressView").addEventListener("change", async (event) => {
      const beltPick = event.target.dataset.rankBelt;
      const stripePick = event.target.dataset.rankStripes;
      if (beltPick || stripePick) {
        const id = beltPick || stripePick;
        const person = allStudents().find((item) => item.id === id);
        if (!person) return;
        const beltEl = event.target.closest("#progressView, #adultRosterList").querySelector(`[data-rank-belt="${id}"]`);
        const stripeEl = event.target.closest("#progressView, #adultRosterList").querySelector(`[data-rank-stripes="${id}"]`);
        const belt = beltEl ? beltEl.value : person.belt;
        const stripes = stripeEl ? Number(stripeEl.value) : person.stripes;
        await saveRank(person, belt, stripes);
        return;
      }
      if (event.target.name === "pastAge") {
        refreshPastClassFields();
        return;
      }
      if (event.target.id === "pastTheme") {
        $("pastTechs").innerHTML = pastTechMarkup(pastCurriculumAge(), event.target.value);
        return;
      }
      if (event.target.id !== "stripeOwn" && event.target.id !== "stripeAttend") return;
      state.progress.stripe.own = P.clampInt($("stripeOwn").value, 1, 40, 6);
      state.progress.stripe.attend = P.clampInt($("stripeAttend").value, 1, 40, 8);
      window.BJJ_API.send("PUT", "/api/stripe", state.progress.stripe).catch((err) => {
        toast(err.message || "Could not save the stripe hint.");
      });
      renderProgress();
    });
    $("progressView").addEventListener("input", (event) => {
      if (!event.target.dataset.note) return;
      state.progress.notes[event.target.dataset.note] = event.target.value.slice(0, 800);
      const studentId = event.target.dataset.note;
      const note = state.progress.notes[studentId];
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => {
        window.BJJ_API.send("PUT", "/api/notes", { studentId, note }).catch((err) => {
          toast(err.message || "Could not save that note.");
        });
      }, 400);
    });
    $("progressView").addEventListener("click", async (event) => {
      const delta = event.target.closest("[data-stripe-delta]");
      if (delta) {
        if (delta.disabled) return;
        const person = allStudents().find((item) => item.id === delta.dataset.rankStudent);
        if (!person) return;
        const current = P.clampInt(person.stripes, 0, 4, 0);
        const next = current + Number(delta.dataset.stripeDelta || 0);
        if (next < 0 || next > 4) return;
        await saveRank(person, person.belt, next);
        return;
      }
      const addAttend = event.target.closest("[data-attend-add]");
      if (addAttend) {
        const person = allStudents().find((item) => item.id === addAttend.dataset.attendAdd);
        const input = document.querySelector(`[data-attend-date="${addAttend.dataset.attendAdd}"]`);
        if (person) await saveAttendance(person, input && input.value, true);
        return;
      }
      const removeAttend = event.target.closest("[data-attend-remove]");
      if (removeAttend) {
        const person = allStudents().find((item) => item.id === removeAttend.dataset.attendStudent);
        if (!person) return;
        if (!window.confirm(`Remove the ${removeAttend.dataset.attendRemove} check-in for ${person.name}?`)) return;
        await saveAttendance(person, removeAttend.dataset.attendRemove, false);
        return;
      }
      const mode = event.target.closest("[data-progress-mode]");
      if (mode) {
        state.progressMode = mode.dataset.progressMode === "matrix" ? "matrix" : "overview";
        state.progressFocus = "";
        renderProgress();
        return;
      }
      const sortBtn = event.target.closest("[data-progress-sort]");
      if (sortBtn) {
        state.progressSort = sortBtn.dataset.progressSort === "progress" ? "progress" : "name";
        renderProgress();
        return;
      }
      const filterBtn = event.target.closest("[data-progress-filter]");
      if (filterBtn) {
        state.progressFilter = filterBtn.dataset.progressFilter || "all";
        renderProgress();
        return;
      }
      if (event.target.closest("[data-progress-back]")) {
        state.progressMode = state.progressReturn === "matrix" ? "matrix" : "overview";
        state.progressFocus = "";
        renderProgress();
        return;
      }
      const adultCard = event.target.closest("[data-adult-card]");
      if (adultCard) {
        const person = (state.rosterAdults || []).find((item) => item.id === adultCard.dataset.adultCard);
        if (person) openCheckinCard(person);
        return;
      }
      const adultStageBtn = event.target.closest("[data-adult-stage]");
      if (adultStageBtn) {
        saveAdultStage(adultStageBtn);
        return;
      }
      const openStudent = event.target.closest("[data-open-student]");
      if (openStudent && !event.target.closest("[data-prog-level]")) {
        state.progressReturn = state.progressMode === "matrix" ? "matrix" : "overview";
        state.progressFocus = openStudent.dataset.openStudent;
        progressScrollNext = true;
        renderProgress();
        return;
      }
      const pastKid = event.target.closest("[data-past-kid]");
      if (pastKid) {
        pastKid.classList.toggle("on");
        return;
      }
      const classKid = event.target.closest("[data-class-kid]");
      if (classKid) {
        classKid.classList.toggle("on");
        return;
      }
      if (event.target.closest("#pastSaveBtn")) {
        savePastClass();
        return;
      }
      const saveAttend = event.target.closest("[data-save-attend]");
      if (saveAttend) {
        saveLoggedAttendance(saveAttend.dataset.saveAttend);
        return;
      }
      const removeClass = event.target.closest("[data-remove-class]");
      if (removeClass) {
        removeLoggedClass(removeClass.dataset.removeClass);
        return;
      }
      const levelBtn = event.target.closest("[data-prog-level]");
      if (levelBtn) {
        setProgressLevel(levelBtn.dataset.progKid, levelBtn.dataset.progTech, levelBtn.dataset.progLevel);
        return;
      }
      const addTech = event.target.closest("[data-add-tech-btn]");
      if (addTech) {
        const kidId = addTech.dataset.addTechBtn;
        const select = document.querySelector(`#progressView [data-add-tech="${kidId}"]`);
        const techId = select && select.value;
        if (!techId) return;
        state.levelDrafts[kidId] = state.levelDrafts[kidId] || [];
        const have = (state.progress.levels[kidId] || {})[techId];
        if (!have && !state.levelDrafts[kidId].includes(techId)) state.levelDrafts[kidId].push(techId);
        renderProgress();
        return;
      }
      const btn = event.target.closest("[data-print-kid]");
      if (!btn) return;
      const kid = state.roster.find((item) => item.id === btn.dataset.printKid);
      if (!kid) return;
      state.cardLayout = "progress";
      $("cardView").innerHTML = progressSheetHtml(kid);
      setView("cards");
    });
    $("cardView").addEventListener("change", (event) => {
      if (!event.target.dataset.cardKid) return;
      state.cardPick[event.target.dataset.cardKid] = event.target.checked;
      renderCardSurface(state.cardLayout);
    });
    $("cardView").addEventListener("click", (event) => {
      if (!event.target.closest("[data-close-cards]")) return;
      state.cardLayout = "";
      setView("checkin");
    });
    $("cameraBtn").addEventListener("click", () => startCamera());
    $("cameraStop").addEventListener("click", () => {
      stopCamera();
      $("checkinStatus").textContent = "Camera stopped.";
      $("checkinStatus").className = "checkin-status";
    });
    $("photoBtn").addEventListener("click", () => $("photoFile").click());
    $("photoFile").addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (file) await decodePhoto(file);
    });
    $("checkinDate").addEventListener("change", () => renderCheckinList());
    $("printFullBtn").addEventListener("click", () => showCards("full"));
    $("printWalletBtn").addEventListener("click", () => showCards("wallet"));
    $("printSigninBtn").addEventListener("click", () => showCards("signin"));
    if ($("blankWalletBtn")) $("blankWalletBtn").addEventListener("click", () => printBlankCards("blank-wallet"));
    if ($("blankFullBtn")) $("blankFullBtn").addEventListener("click", () => printBlankCards("blank-full"));
    if ($("reprintBlankBtn")) $("reprintBlankBtn").addEventListener("click", () => showReprintBlanks());
    if ($("blankReprint")) {
      $("blankReprint").addEventListener("click", (event) => {
        const layoutBtn = event.target.closest("[data-reprint-layout]");
        if (!layoutBtn) return;
        reprintSelected(layoutBtn.dataset.reprintLayout);
      });
    }
    if ($("savePlanBtn")) $("savePlanBtn").addEventListener("click", () => saveCurrentPlan());
    if ($("newPlanBtn")) $("newPlanBtn").addEventListener("click", () => startNewPlan());
    if ($("savedPlans")) {
      $("savedPlans").addEventListener("click", async (event) => {
        const edit = event.target.closest("[data-plan-edit]");
        const print = event.target.closest("[data-plan-print]");
        const share = event.target.closest("[data-plan-share]");
        const remove = event.target.closest("[data-plan-delete]");
        try {
          if (edit) {
            await loadSavedPlan(edit.dataset.planEdit);
            return;
          }
          if (print) {
            const opened = await loadSavedPlan(print.dataset.planPrint, { quiet: true });
            if (!opened) return;
            delete document.body.dataset.print;
            setView("plan");
            window.print();
            return;
          }
          if (share) {
            const opened = await loadSavedPlan(share.dataset.planShare, { quiet: true });
            if (!opened) return;
            await sharePlanPdf();
            return;
          }
          if (remove) {
            const row = state.savedPlans.find((item) => item.id === remove.dataset.planDelete);
            const label = row ? `${prettyDate(row.classDate)} · ${classLabel(row.ageGroup)}` : "this plan";
            if (!window.confirm(`Remove the saved plan for ${label}?`)) return;
            await window.BJJ_API.send("DELETE", `/api/plans/${remove.dataset.planDelete}`);
            if (state.editingPlanId === remove.dataset.planDelete) state.editingPlanId = "";
            await refreshSavedPlans();
            toast("Saved plan removed.");
          }
        } catch (err) {
          toast(err.message || "Could not update saved plans.");
        }
      });
    }
    if ($("claimForm")) $("claimForm").addEventListener("submit", (event) => submitClaim(event));
    if ($("claimCancel")) $("claimCancel").addEventListener("click", () => {
      closeClaim();
      $("checkinStatus").textContent = "Card not linked.";
      $("checkinStatus").className = "checkin-status";
    });
    if ($("claimAge")) $("claimAge").addEventListener("input", syncClaimPotty);
    if ($("claimGroup")) $("claimGroup").addEventListener("change", syncClaimPotty);
    if ($("extraClassForm")) {
      $("extraClassForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!canEditCalendar()) return;
        try {
          await window.BJJ_API.send("POST", "/api/class-exceptions", {
            program: calendarProgram(),
            date: $("extraDate").value,
            kind: "extra",
            reason: $("extraReason").value,
            start: $("extraStart").value,
            end: $("extraEnd").value,
          });
          $("extraDate").value = "";
          $("extraReason").value = "";
          setFormNote("extraNote", "Make-up class added.", true);
          await refreshClassExceptions();
          refreshChangeLog().catch(() => {});
        } catch (err) {
          setFormNote("extraNote", err.message || "Could not add that class.");
        }
      });
    }
    if ($("calendarList")) {
      $("calendarList").addEventListener("click", async (event) => {
        const skip = event.target.closest("[data-cal-skip]");
        const undo = event.target.closest("[data-cal-undo]");
        if (!skip && !undo) return;
        if (!canEditCalendar()) return;
        try {
          if (undo) {
            await window.BJJ_API.send("DELETE", `/api/class-exceptions/${undo.dataset.calUndo}?program=${calendarProgram()}`);
          } else {
            const reasonInput = document.querySelector(`[data-skip-reason="${skip.dataset.calSkip}"]`);
            const when = prettyDate(skip.dataset.calSkip);
            if (!window.confirm(`Skip class on ${when}? The calendar will show no class that day.`)) return;
            await window.BJJ_API.send("POST", "/api/class-exceptions", {
              program: calendarProgram(),
              date: skip.dataset.calSkip,
              kind: "skip",
              reason: reasonInput ? reasonInput.value : "",
            });
          }
          await refreshClassExceptions();
          refreshChangeLog().catch(() => {});
        } catch (err) {
          toast(err.message || "Could not update the calendar.");
        }
      });
    }
    if ($("cardRecordList")) {
      $("cardRecordList").addEventListener("click", async (event) => {
        const retire = event.target.closest("[data-retire-card]");
        const link = event.target.closest("[data-link-card]");
        if (!retire && !link) return;
        const code = (retire || link).dataset.retireCard || (retire || link).dataset.linkCard;
        try {
          if (retire) {
            const saved = await window.BJJ_API.send("POST", `/api/cards/${code}/retire`);
            rememberCard(saved.card);
            toast("Card retired.");
          } else {
            const select = $("cardRecordList").querySelector(`[data-relink="${CSS.escape(code)}"]`);
            const studentId = select ? select.value : "";
            if (!studentId) {
              toast("Choose a student on the roster.");
              return;
            }
            const saved = await window.BJJ_API.send("PATCH", `/api/cards/${code}`, { studentId });
            rememberCard(saved.card);
            toast("Card linked.");
          }
          renderCardRecords();
        } catch (err) {
          toast(err.message || "Could not update that card.");
        }
      });
    }
    $("printTheseBtn").addEventListener("click", () => printCards());
    window.addEventListener("beforeprint", () => {
      if (state.view === "cards" && !document.body.dataset.print) {
        document.body.dataset.print = state.cardLayout === "progress" ? "progress" : "cards";
      }
    });
    window.addEventListener("afterprint", () => {
      delete document.body.dataset.print;
    });

    const menuToggle = $("menuToggle");
    const menuScrim = $("menuScrim");
    if (menuToggle) {
      menuToggle.addEventListener("click", () => {
        const open = !document.body.classList.contains("menu-open");
        document.body.classList.toggle("menu-open", open);
        menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (open && $("sidebar")) $("sidebar").focus();
      });
    }
    if (menuScrim) menuScrim.addEventListener("click", () => {
      document.body.classList.remove("menu-open");
      if (menuToggle) menuToggle.setAttribute("aria-expanded", "false");
    });

    $("logoutBtn").addEventListener("click", async () => {
      try {
        await window.BJJ_API.send("POST", "/api/logout");
      } catch (err) {
        /* still leave the page */
      }
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "logout" });
      }
      if (window.caches) {
        const names = await caches.keys();
        await Promise.all(names.filter((name) => name.startsWith("grace-staff-")).map((name) => caches.delete(name)));
      }
      window.location.href = "/";
    });
    $("passwordForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const current = $("currentPassword").value;
      const next = $("nextPassword").value;
      const problem = passwordChangeError(current, next);
      if (problem) {
        setFormNote("passwordNote", problem);
        toast(problem);
        return;
      }
      try {
        await window.BJJ_API.send("POST", "/api/password", { current, next });
        $("currentPassword").value = "";
        $("nextPassword").value = "";
        setFormNote("passwordNote", "Password changed.", true);
        toast("Password changed.");
      } catch (err) {
        const message = err.message || "Could not change the password.";
        setFormNote("passwordNote", message);
        toast(message);
      }
    });
    $("featuredSave").addEventListener("click", async () => {
      try {
        state.featured = await window.BJJ_API.send("PUT", "/api/featured", {
          sheetId: $("featuredSheet").value,
          caption: $("featuredCaption").value,
        });
        toast("Parents will see that sheet on the coloring page.");
      } catch (err) {
        toast(err.message || "Could not update this week's sheet.");
      }
    });
    $("importLocalBtn").addEventListener("click", async () => {
      const raw = localStorage.getItem(IMPORT_KEY);
      if (!raw) return;
      try {
        const data = JSON.parse(raw);
        const progress = { ...(data.progress || {}) };
        delete progress.stripe;
        const payload = { roster: data.roster || [], progress };
        try {
          await window.BJJ_API.send("POST", "/api/import", payload);
        } catch (err) {
          if (!(err.status === 409 && err.needsConfirm) || !window.confirm(err.message)) throw err;
          await window.BJJ_API.send("POST", "/api/import", Object.assign({ confirmOverCap: true }, payload));
        }
        localStorage.removeItem(IMPORT_KEY);
        await resync();
        toast("Imported the saved roster and attendance.");
      } catch (err) {
        toast(err.message || "Could not import that roster.");
      }
    });
    $("userForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const username = $("newUsername").value.trim();
      const password = $("newUserPassword").value;
      if (username.length < 3) {
        setFormNote("userNote", "Usernames are 3–32 letters, numbers, dots, or dashes.");
        toast("Usernames are 3–32 letters, numbers, dots, or dashes.");
        return;
      }
      if (password.length < 10) {
        setFormNote("userNote", "Use at least 10 characters.");
        toast("Use at least 10 characters.");
        return;
      }
      try {
        await window.BJJ_API.send("POST", "/api/users", {
          username,
          password,
          role: $("newUserRole").value,
        });
        $("newUsername").value = "";
        $("newUserPassword").value = "";
        setFormNote("userNote", "Login added.", true);
        toast("Login added.");
        await refreshUsers();
        await refreshStaff();
      } catch (err) {
        const message = err.message || "Could not add that login.";
        setFormNote("userNote", message);
        toast(message);
      }
    });
    $("exportServerBtn").addEventListener("click", async () => {
      try {
        const data = await window.BJJ_API.send("GET", "/api/export");
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "grace-bjj-attendance.json";
        a.click();
        URL.revokeObjectURL(a.href);
      } catch (err) {
        toast(err.message || "Could not download the attendance backup.");
      }
    });
    $("userList").addEventListener("input", (event) => {
      const search = event.target.closest("[data-member-search]");
      if (!search) return;
      paintMemberResults(search.dataset.memberSearch, search.value);
    });
    if ($("changeLog")) {
      $("changeLog").addEventListener("change", (event) => {
        if (event.target.dataset.logStudent !== undefined && event.target.matches("[data-log-student]")) {
          state.logStudent = event.target.value;
          refreshChangeLog().catch(() => {});
        }
        if (event.target.matches("[data-log-actor]")) {
          state.logActor = event.target.value;
          refreshChangeLog().catch(() => {});
        }
      });
    }
    $("userList").addEventListener("click", async (event) => {
      const openMember = event.target.closest("[data-open-member]");
      if (openMember) {
        const picker = document.querySelector(`[data-member-picker="${openMember.dataset.openMember}"]`);
        if (picker) {
          picker.hidden = !picker.hidden;
          if (!picker.hidden) paintMemberResults(openMember.dataset.openMember, "");
        }
        return;
      }
      const pickMember = event.target.closest("[data-pick-member]");
      if (pickMember) {
        await linkMember(pickMember.dataset.forUser, pickMember.dataset.pickMember);
        return;
      }
      const unlink = event.target.closest("[data-unlink-member]");
      if (unlink) {
        await unlinkMember(unlink.dataset.unlinkMember);
        return;
      }
      const reset = event.target.closest("button[data-reset]");
      if (reset) {
        openResetPassword(reset.dataset.reset, reset.dataset.username || "");
        return;
      }
      const roleBtn = event.target.closest("button[data-role-user]");
      if (roleBtn && !roleBtn.disabled) {
        try {
          const saved = await window.BJJ_API.send("PATCH", `/api/users/${roleBtn.dataset.roleUser}`, {
            role: roleBtn.dataset.role,
          });
          if (state.session && saved.id === state.session.id) {
            state.session.role = saved.role;
            document.body.classList.toggle("role-admin", isAdmin());
            const who = $("whoami");
            if (who) who.textContent = `${sessionDisplayName()} · ${state.session.role}`;
            renderStaffAdmin();
            renderSavedPlans();
          }
          const name = saved.displayName || saved.username;
          toast(`${name} is ${saved.role === "admin" ? "an admin" : "a teacher"}.`);
          await refreshUsers();
        } catch (err) {
          toast(err.message || "Could not change that role.");
        }
        return;
      }
      const btn = event.target.closest("button[data-user]");
      if (!btn) return;
      try {
        await window.BJJ_API.send("DELETE", `/api/users/${btn.dataset.user}`);
        toast("Login removed.");
        await refreshUsers();
        await refreshStaff();
      } catch (err) {
        toast(err.message || "Could not remove that login.");
      }
    });
    listen("helperForm", "submit", async (event) => {
      event.preventDefault();
      const name = $("helperName").value.trim();
      if (!name) {
        setFormNote("helperNote", "Add the person's name.");
        return;
      }
      try {
        await window.BJJ_API.send("POST", "/api/staff", {
          name,
          belt: $("helperBelt").value,
          stripes: Number($("helperStripes").value),
        });
        $("helperName").value = "";
        setFormNote("helperNote", "Helper added.", true);
        await refreshStaff();
      } catch (err) {
        setFormNote("helperNote", err.message || "Could not add that helper.");
      }
    });
    listen("staffList", "change", async (event) => {
      const row = event.target.closest("[data-staff-id]");
      if (!row) return;
      const id = row.dataset.staffId;
      const name = row.querySelector("[data-staff-name]").value.trim();
      const belt = row.querySelector("[data-staff-belt]").value;
      const stripes = Number(row.querySelector("[data-staff-stripes]").value);
      if (!name) {
        toast("Add the person's name.");
        renderStaffAdmin();
        return;
      }
      try {
        const saved = normalizeStaff(
          await window.BJJ_API.send("PATCH", `/api/staff/${id}`, { name, belt, stripes })
        );
        const idx = state.staff.findIndex((item) => item.id === id);
        if (saved && idx >= 0) state.staff[idx] = saved;
        renderStaffPickers();
        syncPlanCounts();
      } catch (err) {
        toast(err.message || "Could not update that person.");
        renderStaffAdmin();
      }
    });
    listen("staffList", "click", async (event) => {
      const btn = event.target.closest("[data-staff-remove]");
      if (!btn) return;
      try {
        await window.BJJ_API.send("DELETE", `/api/staff/${btn.dataset.staffRemove}`);
        state.staff = state.staff.filter((person) => person.id !== btn.dataset.staffRemove);
        state.assistantIds = state.assistantIds.filter((id) => id !== btn.dataset.staffRemove);
        if (state.instructorId === btn.dataset.staffRemove) {
          state.instructorId = "";
          state.instructorName = "";
        }
        renderStaffAdmin();
        renderStaffPickers();
        syncPlanCounts();
        toast("Helper removed.");
      } catch (err) {
        toast(err.message || "Could not remove that helper.");
      }
    });
  }

  function openResetPassword(userId, username) {
    const dialog = $("resetPasswordDialog");
    if (!dialog || !userId) return;
    dialog.dataset.userId = userId;
    const shown = username ? staffLabel("", username) : "";
    $("resetPasswordWho").textContent = username
      ? `Set a temporary password for ${shown} (login ${username}).`
      : "Set a temporary password.";
    $("resetPasswordInput").value = "";
    $("resetPasswordReveal").hidden = true;
    $("resetPasswordValue").textContent = "";
    $("resetPasswordSubmit").hidden = false;
    setFormNote("resetPasswordNote", "");
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  function closeResetPassword() {
    const dialog = $("resetPasswordDialog");
    if ($("resetPasswordInput")) $("resetPasswordInput").value = "";
    if ($("resetPasswordValue")) $("resetPasswordValue").textContent = "";
    if ($("resetPasswordReveal")) $("resetPasswordReveal").hidden = true;
    if (dialog && dialog.open) dialog.close();
    if (dialog) delete dialog.dataset.userId;
  }

  function paintMemberResults(userId, query) {
    const root = document.querySelector(`[data-member-results="${userId}"]`);
    if (!root) return;
    const wanted = String(query || "").trim().toLowerCase();
    const people = (state.rosterAdults || [])
      .filter((person) => !wanted || person.name.toLowerCase().includes(wanted))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 8);
    root.innerHTML = people.length
      ? people
          .map(
            (person) =>
              `<button type="button" class="ghost" data-pick-member="${esc(person.id)}" data-for-user="${esc(userId)}">${esc(person.name)} · ${esc(P.beltLabel(person.belt))}</button>`
          )
          .join("")
      : `<p class="hint">No adult matches.</p>`;
  }

  async function linkMember(userId, studentId) {
    try {
      await window.BJJ_API.send("PUT", `/api/users/${userId}/member`, { studentId });
      toast("Staff login linked.");
      await refreshUsers();
      await resync();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not link that member.");
    }
  }

  async function unlinkMember(userId) {
    if (!window.confirm("Unlink this staff login from the member record?")) return;
    try {
      await window.BJJ_API.send("DELETE", `/api/users/${userId}/member`);
      toast("Staff login unlinked.");
      await refreshUsers();
      await resync();
      refreshChangeLog().catch(() => {});
    } catch (err) {
      toast(err.message || "Could not unlink that member.");
    }
  }

  function changeValue(value) {
    if (!value || typeof value !== "object") return "";
    if (Array.isArray(value.skipped) || Array.isArray(value.offScript)) {
      const skipped = (value.skipped || []).map((item) => {
        const note = item.note ? `: ${item.note}` : "";
        return `${item.name || "Technique"} (${item.reason || "Skipped"}${note})`;
      });
      const off = (value.offScript || []).map((item) =>
        item.note ? `${item.name} — ${item.note}` : item.name || "Technique"
      );
      const parts = [];
      if (skipped.length) parts.push(`Skipped ${skipped.join(", ")}`);
      if (off.length) parts.push(`Off script ${off.join(", ")}`);
      return parts.join(". ") || "No skips or off script";
    }
    if (value.kind === "skip" || value.kind === "extra") {
      const label = value.kind === "skip" ? "No class" : "Make-up";
      const why = value.reason ? `: ${value.reason}` : "";
      const clock = value.start && value.end ? `, ${value.start}–${value.end}` : "";
      return `${value.date || ""} ${label}${why}${clock}`.trim();
    }
    if (Object.prototype.hasOwnProperty.call(value, "belt")) return P.beltLabel(value.belt);
    if (Object.prototype.hasOwnProperty.call(value, "stripes")) return `${value.stripes} stripes`;
    if (Object.prototype.hasOwnProperty.call(value, "present")) {
      return `${value.date || ""} ${value.present ? "checked in" : "not checked in"}`.trim();
    }
    if (Object.prototype.hasOwnProperty.call(value, "stage")) {
      const stage = value.stage ? LEVEL_LABEL[value.stage] || value.stage : "cleared";
      const tech = value.technique || value.techId || "";
      return tech ? `${tech}: ${stage}` : stage;
    }
    if (Object.prototype.hasOwnProperty.call(value, "username") || Object.prototype.hasOwnProperty.call(value, "studentId")) {
      if (!value.userId && !value.studentId) return "not linked";
      return value.studentName || value.username || "linked";
    }
    if (Object.prototype.hasOwnProperty.call(value, "name")) return String(value.name || "");
    return "";
  }

  async function refreshChangeLog() {
    const root = $("changeLog");
    if (!root || !isAdmin()) {
      if (root) root.innerHTML = "";
      return;
    }
    const params = new URLSearchParams();
    if (state.logStudent) params.set("studentId", state.logStudent);
    if (state.logActor) params.set("actorId", state.logActor);
    const path = params.toString() ? `/api/change-log?${params}` : "/api/change-log";
    const body = await window.BJJ_API.send("GET", path);
    const students = allStudents()
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    const actors = state.users || [];
    const studentOptions = [`<option value="">All students</option>`]
      .concat(students.map((person) => `<option value="${esc(person.id)}"${person.id === state.logStudent ? " selected" : ""}>${esc(person.name)}</option>`))
      .join("");
    const actorOptions = [`<option value="">All staff</option>`]
      .concat(
        actors.map(
          (user) =>
            `<option value="${esc(user.id)}"${user.id === state.logActor ? " selected" : ""}>${esc(user.displayName || user.username)}</option>`
        )
      )
      .join("");
    const rows = (body.entries || [])
      .map((entry) => {
        const before = changeValue(entry.before);
        const after = changeValue(entry.after);
        const change = before || after ? `${before || "—"} → ${after || "—"}` : entry.action;
        return `<article class="change-log-row">
          <p><strong>${esc(entry.atPt || entry.at)}</strong> · ${esc(entry.actorName || "Staff")}</p>
          <p>${esc(entry.studentName || "Staff link")} · ${esc(String(entry.action || "").replace(/_/g, " "))}</p>
          <p>${esc(change)}</p>
        </article>`;
      })
      .join("");
    root.innerHTML = `<h3>Change log</h3>
      <p class="hint">Manual edits, newest first. Adult calendar changes are included. Times are Pacific. Scanning a card at class is not listed here.</p>
      <div class="change-filters">
        <label>Student <select data-log-student>${studentOptions}</select></label>
        <label>Staff <select data-log-actor>${actorOptions}</select></label>
      </div>
      <div class="change-log-list">${rows || "<p class=\"hint\">No manual edits yet.</p>"}</div>`;
  }

  async function refreshUsers() {
    if (!isAdmin() || !$("userList")) return;
    const body = await window.BJJ_API.send("GET", "/api/users");
    state.users = body.users || [];
    state.soleAdmin = !!body.soleAdmin;
    const mine = state.session && state.session.id;
    $("userList").innerHTML = state.users
      .map((user) => {
        const pending = user.mustChangePassword ? " · temporary password" : "";
        const shown = user.displayName || staffLabel("", user.username);
        const reset = user.id === mine
          ? ""
          : `<button class="ghost" type="button" data-reset="${esc(user.id)}" data-username="${esc(user.username)}">Reset password</button>`;
        const makeAdmin = user.role === "admin"
          ? ""
          : `<button class="ghost" type="button" data-role-user="${esc(user.id)}" data-role="admin">Make admin</button>`;
        const makeTeacher = user.role === "teacher"
          ? ""
          : `<button class="ghost" type="button" data-role-user="${esc(user.id)}" data-role="teacher">Make teacher</button>`;
        const linked = user.memberName
          ? `Linked member: ${user.memberName}`
          : "Not linked to a member";
        const ownLocked = user.id === mine && !state.soleAdmin;
        let memberControls = "";
        if (ownLocked) {
          memberControls = `<span class="hint">Another admin links this login.</span>`;
        } else if (user.memberStudentId) {
          memberControls = `<button class="ghost admin-only" type="button" data-unlink-member="${esc(user.id)}">Unlink</button>`;
        } else {
          memberControls = `<button class="ghost admin-only" type="button" data-open-member="${esc(user.id)}">Link member</button>
            <div class="member-picker admin-only" data-member-picker="${esc(user.id)}" hidden>
              <label>Search the adult roster
                <input type="search" data-member-search="${esc(user.id)}" autocomplete="off" placeholder="Name" />
              </label>
              <div class="member-results" data-member-results="${esc(user.id)}"></div>
            </div>`;
        }
        return `<div class="staff-row">
          <p><span>${esc(shown)} · ${esc(user.role)}${pending} · login ${esc(user.username)}</span></p>
          <div class="btn-grid">${makeAdmin}${makeTeacher}${reset}<button class="ghost" type="button" data-user="${esc(user.id)}">Remove</button></div>
          <p class="staff-member-line">${esc(linked)}</p>
          ${memberControls}
        </div>`;
      })
      .join("");
    refreshChangeLog().catch(() => {});
  }

  function onClassField(id) {
    if (id === "date") {
      writeClassCounts();
      if (state.plan) retimePlan();
      else {
        updateScheduleHint();
        save();
      }
      return;
    }
    if (id === "kidCount") state.ratioSource = "edited";
    if (id === "firstClass" && state.plan) {
      const toddler = state.plan.mode === "toddler";
      $("openingMin").value = $("firstClass").checked ? (toddler ? "13" : "8") : toddler ? "8" : "2";
      const title = $("title");
      if ($("firstClass").checked && /GRACE BJJ KIDS|KIDS BJJ CLASS/.test(title.value)) {
        title.value = toddler ? "FIRST BJJ CLASS" : "FIRST GRACE CLASS";
      }
      if (!$("firstClass").checked && title.value.startsWith("FIRST ")) {
        title.value = toddler ? "KIDS BJJ CLASS" : "GRACE BJJ KIDS";
      }
      const settings = readSettings();
      settings.preset = toddler ? "toddler" : "grace";
      state.plan.opening = { items: openingItems(settings) };
    }
    if (id === "warmupCount" || id === "lessonCount" || id === "gameCount") {
      const section = id === "warmupCount" ? "warmup" : id === "lessonCount" ? "lesson" : "game";
      resizeSection(section, Math.round(Number($(id).value) || 0));
      return;
    }
    if (id === "themeLock") {
      state.themeOffset = 0;
      state.preset = "grace";
      buildPlan({ mode: "grace" });
      return;
    }
    if (["totalMin", "openingMin", "warmupMin", "baseMin", "lessonMin", "waterMin", "sparringMin", "gameMin", "finishMin", "startTime", "kidCount", "adultCount", "firstClass"].includes(id)) {
      if (state.plan) retimePlan();
      else {
        updateTimeSum();
        updateScheduleHint();
        save();
      }
      return;
    }
    if (state.plan) {
      const settings = readSettings();
      settings.preset = state.plan.mode === "toddler" ? "toddler" : "grace";
      state.plan.settings = settings;
      renderPlan();
    }
    updateScheduleHint();
    updateTimeSum();
    save();
  }

  async function startApp() {
    load();
    runPanel("Belt list", fillBeltSelect);
    runPanel("Theme list", fillThemeLock);
    runPanel("Controls", bind);
    runPanel("Camera help", cameraHelp);
    window.BJJ_APP = {
      decodeSource,
      markPresent,
      qrDataUrl,
      showCards,
      snapshot: () => ({
        roster: state.roster,
        progress: state.progress,
        plan: state.plan,
        view: state.view,
      }),
    };
    if ($("date") && !$("date").value) $("date").value = nextMeetingIso(new Date());
    runPanel("Staff", () => {
      renderStaffPickers();
      renderStaffAdmin();
      writeClassCounts();
    });
    try {
      await loadUploads();
    } catch (err) {
      reportPanel("Uploads", err);
    }
    runPanel("Library", renderLibrary);
    runPanel("Roster", renderRoster);
    runPanel("Class clock", updateMeta);
    runPanel("Plan", () => {
      if (state.plan) retimePlan();
      else buildPlan({ mode: "grace" });
    });
    runPanel("Coloring", () => {
      if (!allSheets().some((sheet) => sheet.id === state.sheetId)) state.sheetId = "first-gi";
      renderSheet();
      renderSheetList();
      fillFeatured();
    });
    runPanel("Schedule", updateScheduleHint);
    if (isAdmin()) refreshUsers().catch((err) => reportPanel("Logins", err));
    refreshSavedPlans().catch((err) => reportPanel("Saved plans", err));
    refreshClassExceptions().catch((err) => reportPanel("Calendar", err));
    restoreProgram();
    await openStaffCardFromHash();
    document.body.classList.add("authed");
    const gate = $("gate");
    if (gate) gate.hidden = true;
  }

  async function openStaffCardFromHash() {
    const token = String(location.hash || "").replace(/^#/, "");
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return;
    const person = allStudents().find((item) => item.parentToken === token);
    if (!person) return;
    applyProgram(person.program === "adult" ? "adult" : "kids", true);
    if ($("checkinDate") && !$("checkinDate").value) {
      $("checkinDate").value = ($("date") && $("date").value) || "";
    }
    setView("checkin");
    const result = await markPresent([person.id]);
    showScanResult(result);
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (err) {
      /* the check-in already happened */
    }
  }

  let mustChangeBound = false;

  function showMustChange(username) {
    document.body.classList.add("must-change");
    document.body.classList.remove("authed");
    const panel = $("mustChange");
    const gate = $("gate");
    if (gate) gate.hidden = true;
    if (panel) panel.hidden = false;
    const who = $("mustChangeWho");
    if (who) {
      const shown = username ? staffLabel("", username) : "";
      who.textContent = shown
        ? `${shown} has a temporary password. Choose a new one before using the staff page.`
        : "This login has a temporary password. Choose a new one before using the staff page.";
    }
    if (mustChangeBound) return;
    mustChangeBound = true;
    $("mustChangeForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const current = $("mustCurrent").value;
      const next = $("mustNext").value;
      const problem = passwordChangeError(current, next);
      if (problem) {
        setFormNote("mustChangeNote", problem);
        return;
      }
      try {
        await window.BJJ_API.send("POST", "/api/password", { current, next });
        $("mustCurrent").value = "";
        $("mustNext").value = "";
        if (panel) panel.hidden = true;
        document.body.classList.remove("must-change");
        await boot();
      } catch (err) {
        setFormNote("mustChangeNote", err.message || "Could not change the password.");
      }
    });
    $("mustChangeLogout").addEventListener("click", async () => {
      try {
        await window.BJJ_API.send("POST", "/api/logout");
      } catch (err) {
        /* still leave the page */
      }
      window.location.href = "/";
    });
  }

  function bindResetPassword() {
    const form = $("resetPasswordForm");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    $("generatePasswordBtn").addEventListener("click", () => {
      $("resetPasswordInput").value = generateTemporaryPassword();
      $("resetPasswordInput").focus();
      $("resetPasswordInput").select();
    });
    $("resetPasswordClose").addEventListener("click", closeResetPassword);
    $("resetPasswordDialog").addEventListener("close", () => {
      if ($("resetPasswordInput")) $("resetPasswordInput").value = "";
      if ($("resetPasswordValue")) $("resetPasswordValue").textContent = "";
      if ($("resetPasswordReveal")) $("resetPasswordReveal").hidden = true;
      if ($("resetPasswordSubmit")) $("resetPasswordSubmit").hidden = false;
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const dialog = $("resetPasswordDialog");
      const password = $("resetPasswordInput").value;
      if (password.length < 10) {
        setFormNote("resetPasswordNote", "Use at least 10 characters.");
        return;
      }
      try {
        await window.BJJ_API.send("POST", `/api/users/${dialog.dataset.userId}/password`, { password });
        $("resetPasswordValue").textContent = password;
        $("resetPasswordInput").value = "";
        $("resetPasswordReveal").hidden = false;
        $("resetPasswordSubmit").hidden = true;
        setFormNote("resetPasswordNote", "Password reset.", true);
        await refreshUsers();
      } catch (err) {
        setFormNote("resetPasswordNote", err.message || "Could not reset that password.");
      }
    });
  }

  function pacificTodayIso() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }

  function pacificClock(date) {
    const clock = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
    return `${clock} PT`;
  }

  function stationClassLabel(person) {
    if (!person) return "";
    if (person.program === "adult") return "Adult class";
    const group = typeof P.kidGroupId === "function" ? P.kidGroupId(person.age) : "";
    if (group === "mite") return "Kids · 3–6 Mighty Mites";
    if (group === "upper") return "Kids · 7–10 Pee Wees";
    return "Kids class";
  }

  function stationRank(person) {
    if (!person) return "";
    return `${P.beltLabel(person.belt)} · ${stripeText(person)}`;
  }

  function stationWaiverText(person) {
    if (!person) return "";
    return person.waiver && person.waiver.signed ? "Waiver signed" : "No signed waiver";
  }

  function stationStatusWord(status) {
    if (status === "dup") return "Already checked in";
    if (status === "waiver") return "Needs waiver";
    if (status === "unknown") return "Unknown card";
    if (status === "outside") return "Not in this class";
    if (status === "blank") return "New card";
    if (status === "camera") return "No camera";
    return "OK";
  }

  function personHere(person, date) {
    if (!person || !date) return false;
    if (person.program === "adult") return adultHere(date).has(person.id);
    return state.progress.classes.some(
      (entry) => entry.date === date && Array.isArray(entry.attended) && entry.attended.includes(person.id)
    );
  }

  function pushStationRow(row) {
    stationLog = stationLog.filter((item) => !(item.key === row.key && item.date === row.date));
    stationLog.unshift(row);
    stationLastKey = row.key;
  }

  function paintScanBanner(person, result, message) {
    const banner = $("scanBanner");
    if (!banner) return;
    let status = "ok";
    let title = message || "Looking for a card…";
    let meta = "";
    let waiver = "";
    if (person) {
      const known = result && (result.known || []).some((item) => item.id === person.id);
      const missing = !(person.waiver && person.waiver.signed);
      status = known ? (missing ? "waiver" : "ok") : "dup";
      title = person.name;
      meta = `${stationClassLabel(person)} · ${stationRank(person)}`;
      waiver = stationWaiverText(person);
      if (!known) waiver = `${waiver}. Already checked in today.`;
    } else if (result && result.unknown && result.unknown.length) {
      status = "unknown";
      title = "Unknown card";
      meta = "That code is not a Grace card.";
    } else if (message && /camera is unavailable/i.test(message)) {
      status = "camera";
      title = "Camera unavailable";
      meta = "Allow the camera for this site, or use a device with a camera. Pick the class date to see who is here.";
    } else if (message) {
      status = /new card/i.test(message) ? "blank" : /looking|camera/i.test(message) ? "ok" : "unknown";
      title = message;
    }
    banner.className = `scan-banner is-${status}`;
    banner.innerHTML = `<p class="scan-kicker">Last scan</p><h2>${esc(title)}</h2>${
      meta ? `<p>${esc(meta)}</p>` : ""
    }${waiver ? `<p>${esc(waiver)}</p>` : ""}<p class="scan-chip is-${esc(status)}">${esc(stationStatusWord(status))}</p>`;
  }

  function stationNotice(info) {
    if (document.body.dataset.station !== "scan" || !info) return;
    const date = ($("checkinDate") && $("checkinDate").value) || pacificTodayIso();
    const at = pacificClock(new Date());
    const atMs = Date.now();
    if (info.kind === "result" && info.result) {
      const result = info.result;
      (result.known || []).forEach((person) => {
        const missing = !(person.waiver && person.waiver.signed);
        pushStationRow({
          key: person.id,
          person,
          status: missing ? "waiver" : "ok",
          at,
          atMs,
          date,
        });
      });
      (result.dup || []).forEach((person) => {
        pushStationRow({ key: person.id, person, status: "dup", at, atMs, date });
      });
      (result.outside || []).forEach((person) => {
        pushStationRow({ key: person.id, person, status: "outside", at, atMs, date });
      });
      (result.unknown || []).forEach((id) => {
        pushStationRow({ key: `u:${id}`, unknown: String(id), status: "unknown", at, atMs, date });
      });
      const person = (result.known && result.known[0]) || (result.dup && result.dup[0]) || null;
      paintScanBanner(person, result);
    } else if (info.kind === "message") {
      const text = info.message || "Unknown card";
      pushStationRow({ key: `m:${text}`, unknown: text, status: "unknown", at, atMs, date });
      paintScanBanner(null, null, text);
    } else if (info.kind === "blank") {
      paintScanBanner(null, null, "New card. Add this student.");
    }
    renderStationTable();
  }

  function checkedInPeople(date) {
    const people = [];
    const seen = new Set();
    state.progress.classes.forEach((entry) => {
      if (entry.date !== date || !Array.isArray(entry.attended)) return;
      entry.attended.forEach((id) => {
        if (seen.has(id)) return;
        const person = state.roster.find((kid) => kid.id === id);
        if (!person) return;
        seen.add(id);
        people.push(person);
      });
    });
    const adult = (state.adultAttendance || []).find((entry) => entry.date === date);
    ((adult && adult.attended) || []).forEach((id) => {
      if (seen.has(id)) return;
      const person = (state.rosterAdults || []).find((item) => item.id === id);
      if (!person) return;
      seen.add(id);
      people.push(person);
    });
    return people;
  }

  function stationRows(date) {
    const map = new Map();
    checkedInPeople(date).forEach((person) => {
      const missing = !(person.waiver && person.waiver.signed);
      map.set(person.id, {
        key: person.id,
        person,
        status: missing ? "waiver" : "ok",
        at: "",
        atMs: 0,
        date,
      });
    });
    stationLog
      .filter((row) => row.date === date)
      .slice()
      .reverse()
      .forEach((row) => {
        if (row.person && !personHere(row.person, date)) return;
        const prev = map.get(row.key) || {};
        map.set(row.key, {
          ...prev,
          ...row,
          person: row.person || prev.person,
          at: row.at || prev.at || "",
          atMs: row.atMs || prev.atMs || 0,
        });
      });
    return [...map.values()].sort((a, b) => (b.atMs || 0) - (a.atMs || 0) || String(a.person && a.person.name || a.unknown).localeCompare(String(b.person && b.person.name || b.unknown)));
  }

  function renderStationTable() {
    const body = $("scanRows");
    if (!body) return;
    const date = ($("checkinDate") && $("checkinDate").value) || pacificTodayIso();
    let rows = stationRows(date);
    if (stationFilter === "kids") rows = rows.filter((row) => row.person && row.person.program !== "adult");
    if (stationFilter === "adults") rows = rows.filter((row) => row.person && row.person.program === "adult");
    const counted = stationRows(date).filter((row) => row.person && personHere(row.person, date));
    const kids = counted.filter((row) => row.person.program !== "adult").length;
    const adults = counted.filter((row) => row.person.program === "adult").length;
    if ($("scanTotals")) $("scanTotals").textContent = `${kids} kids · ${adults} adults · ${kids + adults} total`;
    body.innerHTML = rows.length
      ? rows
          .map((row) => {
            const person = row.person;
            const name = person ? person.name : row.unknown || "Unknown card";
            const klass = person ? stationClassLabel(person) : "";
            const rank = person ? stationRank(person) : "";
            const waiver = person ? stationWaiverText(person) : "";
            const undo = person && personHere(person, date) && !isOwnRecord(person)
              ? `<button type="button" data-station-undo="${esc(person.id)}">Undo</button>`
              : person && isOwnRecord(person)
                ? `<span class="scan-own">Ask another staff member</span>`
                : "";
            return `<tr class="${row.key === stationLastKey ? "is-last" : ""}" data-scan-key="${esc(row.key)}">
              <td>${esc(row.at || "Earlier")}</td>
              <td>${esc(name)}</td>
              <td>${esc(klass)}</td>
              <td>${esc(rank)}</td>
              <td>${esc(waiver)}</td>
              <td><span class="scan-chip is-${esc(row.status)}">${esc(stationStatusWord(row.status))}</span></td>
              <td>${undo}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="7">Nobody is checked in for this date yet.</td></tr>`;
    paintDayNote();
  }

  function meetingLine(info, name) {
    if (!info || (!info.meets && !info.skipped)) return "";
    const when = info.start && info.end ? `, ${clockLabel(info.start)}–${clockLabel(info.end)}` : "";
    if (info.meets && info.extra) return `${name} make-up class${when}${info.reason ? ` (${info.reason})` : ""}`;
    if (info.meets) return `${name} meets${when}`;
    return `${name} is skipped${info.reason ? `: ${info.reason}` : ""}`;
  }

  function paintDayNote() {
    const note = $("scanDayNote");
    const input = $("checkinDate");
    if (!note || !input || !input.value) return;
    const pretty = prettyDate(input.value);
    const today = input.value === pacificTodayIso();
    const days = window.GRACE_CLASS_DAYS;
    const parts = input.value.split("-").map(Number);
    if (!days || typeof days.forProgram !== "function" || parts.length !== 3) {
      note.className = "scan-day";
      note.textContent = `Checking in for ${pretty}.`;
      return;
    }
    const kids = days.forProgram("kids").meeting(parts[0], parts[1], parts[2], state.classExceptions || []);
    const adult = days.forProgram("adult").meeting(parts[0], parts[1], parts[2], state.adultExceptions || []);
    const lines = [meetingLine(kids, "Kids class"), meetingLine(adult, "Adult class")].filter(Boolean);
    if (!lines.length) {
      note.className = "scan-day is-empty";
      note.textContent = today
        ? `No class today (${pretty}). Pick the class date to check in a different day.`
        : `No class on ${pretty}. Pick the class date to check in a different day.`;
      return;
    }
    note.className = "scan-day";
    note.textContent = `${today ? "Today" : "Checking in for"}, ${pretty}. ${lines.join(". ")}.`;
  }

  function clearWaiverFeedback() {
    const result = $("waiverResult");
    const err = $("waiverError");
    const host = $("waiverMount");
    if (result) result.hidden = true;
    if (err) {
      err.hidden = true;
      err.textContent = "";
    }
    if (host) host.hidden = false;
  }

  function showWaiverSuccess(name) {
    const who = String(name || "").trim();
    const title = $("waiverResultTitle");
    const text = $("waiverResultText");
    if (title) title.textContent = who ? `Waiver submitted. Thank you, ${who}.` : "Waiver submitted. Thank you.";
    if (text) text.textContent = "The church office has the form. The scanner is still on.";
    const host = $("waiverMount");
    if (host) host.hidden = true;
    const err = $("waiverError");
    if (err) err.hidden = true;
    const result = $("waiverResult");
    if (result) result.hidden = false;
    const panel = $("waiverPanel");
    if (panel) panel.scrollTop = 0;
    const back = $("waiverResultClose");
    if (back) back.focus();
  }

  function showWaiverError(message) {
    const err = $("waiverError");
    if (!err) return;
    const detail = String(message || "Enrollment could not be saved.").trim();
    err.textContent = `Could not submit the waiver. ${detail} Your answers are still in the form.`;
    err.hidden = false;
    const panel = $("waiverPanel");
    if (panel) panel.scrollTop = 0;
  }

  async function openStationWaiver(kind) {
    const panel = $("waiverPanel");
    const host = $("waiverMount");
    if (!panel || !host) return;
    clearWaiverFeedback();
    panel.hidden = false;
    panel.scrollTop = 0;
    document.body.classList.add("waiver-open");
    host.innerHTML = `<p class="scan-loading">Loading the ${kind === "kids" ? "kids" : "adult"} form…</p>`;
    const path = kind === "kids" ? "/kids/waiver/" : "/waiver/";
    const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) {
      host.innerHTML = `<p class="scan-loading">The form could not be loaded.</p>`;
      return;
    }
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const main = doc.querySelector("main");
    host.innerHTML = main ? main.innerHTML : "";
    document.body.dataset.kind = kind === "kids" ? "kids" : "adult";
    document.querySelectorAll("script[data-station-waiver]").forEach((node) => node.remove());
    const script = document.createElement("script");
    script.src = `/waiver/waiver.js?station=${Date.now()}`;
    script.dataset.stationWaiver = "1";
    document.body.appendChild(script);
    if (waiverWatch) waiverWatch.disconnect();
    let submitted = false;
    host.addEventListener(
      "submit",
      (event) => {
        if (event.target && event.target.id === "waiverForm") {
          submitted = true;
          const err = $("waiverError");
          if (err) err.hidden = true;
        }
      },
      true
    );
    waiverWatch = new MutationObserver(() => {
      const note = host.querySelector("#formNote");
      const form = host.querySelector("#waiverForm");
      if (!note) return;
      const message = note.textContent.trim();
      if (/Enrollment saved/i.test(message)) {
        const nameField = host.querySelector("#participantName");
        const name = nameField ? nameField.value : "";
        waiverWatch.disconnect();
        waiverWatch = null;
        showWaiverSuccess(name);
        return;
      }
      if (submitted && message && form && !form.hidden) showWaiverError(message);
    });
    waiverWatch.observe(host, { subtree: true, childList: true, characterData: true });
    const close = $("waiverClose");
    if (close) close.focus();
  }

  function closeStationWaiver() {
    const panel = $("waiverPanel");
    const host = $("waiverMount");
    if (waiverWatch) waiverWatch.disconnect();
    waiverWatch = null;
    clearWaiverFeedback();
    if (host) host.innerHTML = "";
    if (panel) panel.hidden = true;
    document.body.classList.remove("waiver-open");
    delete document.body.dataset.kind;
    document.querySelectorAll("script[data-station-waiver]").forEach((node) => node.remove());
  }

  async function stationInject(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) {
      const found = resolveScan(id);
      if (found.type === "student") {
        const person = allStudents().find((item) => item.id === found.id);
        if (person && person.program !== "adult" && typeof P.kidGroupId === "function") {
          const group = P.kidGroupId(person.age);
          if (group) state.ageGroup = group;
        }
      }
      await handleScans([id]);
    }
  }

  async function startScanStation() {
    if ($("checkinDate") && !$("checkinDate").value) $("checkinDate").value = pacificTodayIso();
    const who = $("whoami");
    if (who && state.session) who.textContent = `${sessionDisplayName()} · ${state.session.role}`;
    if ($("claimBelt") && DATA.belts) {
      $("claimBelt").innerHTML = DATA.belts
        .map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`)
        .join("");
    }
    if ($("claimForm")) $("claimForm").addEventListener("submit", (event) => submitClaim(event));
    if ($("claimCancel")) {
      $("claimCancel").addEventListener("click", () => {
        closeClaim();
        if ($("checkinStatus")) {
          $("checkinStatus").textContent = "Card not linked.";
          $("checkinStatus").className = "checkin-status";
        }
      });
    }
    if ($("claimAge")) $("claimAge").addEventListener("input", syncClaimPotty);
    if ($("claimGroup")) $("claimGroup").addEventListener("change", syncClaimPotty);
    if ($("checkinDate")) {
      $("checkinDate").addEventListener("change", () => renderStationTable());
    }
    document.querySelectorAll("[data-scan-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stationFilter = btn.dataset.scanFilter || "all";
        document.querySelectorAll("[data-scan-filter]").forEach((item) => {
          const on = item === btn;
          item.classList.toggle("on", on);
          item.setAttribute("aria-pressed", on ? "true" : "false");
        });
        renderStationTable();
      });
    });
    const table = $("scanTable");
    if (table) {
      table.addEventListener("click", async (event) => {
        const btn = event.target.closest("[data-station-undo]");
        if (!btn) return;
        const person = allStudents().find((item) => item.id === btn.dataset.stationUndo);
        const date = $("checkinDate") && $("checkinDate").value;
        if (!person || !date) return;
        if (!window.confirm(`Remove the check-in for ${person.name}?`)) return;
        await saveAttendance(person, date, false);
        renderStationTable();
      });
    }
    if ($("kidsWaiverBtn")) $("kidsWaiverBtn").addEventListener("click", () => openStationWaiver("kids"));
    if ($("adultWaiverBtn")) $("adultWaiverBtn").addEventListener("click", () => openStationWaiver("adult"));
    if ($("waiverClose")) $("waiverClose").addEventListener("click", closeStationWaiver);
    if ($("waiverResultClose")) $("waiverResultClose").addEventListener("click", closeStationWaiver);
    if ($("cameraBtn")) $("cameraBtn").addEventListener("click", () => startCamera());
    if ($("cameraStop")) {
      $("cameraStop").addEventListener("click", () => {
        stopCamera();
        if ($("checkinStatus")) {
          $("checkinStatus").textContent = "Camera stopped.";
          $("checkinStatus").className = "checkin-status";
        }
      });
    }
    if ($("logoutBtn")) {
      $("logoutBtn").addEventListener("click", async () => {
        stopCamera();
        try {
          await window.BJJ_API.send("POST", "/api/logout");
        } catch (err) {
          /* still leave */
        }
        window.location.href = "/login/";
      });
    }
    window.BJJ_SCAN = {
      inject: stationInject,
      ticks: () => stationTicks,
      streaming: () => !!(cameraStream && cameraTimer),
    };
    try {
      await refreshClassExceptions();
    } catch (err) {
      /* the date hint can wait */
    }
    renderStationTable();
    cameraHelp();
    document.body.classList.add("authed");
    const gate = $("gate");
    if (gate) gate.hidden = true;
    startCamera();
  }

  async function boot() {
    try {
      const body = await window.BJJ_API.bootstrap();
      applyBootstrap(body);
      if (document.body.dataset.station === "scan") {
        await startScanStation();
        return;
      }
      await startApp();
    } catch (err) {
      console.error(err);
      if (err && err.status === 401) {
        window.location.replace("/login/");
        return;
      }
      if (err && err.status === 403 && err.mustChangePassword) {
        showMustChange(err.username || "");
        return;
      }
      const gate = $("gate");
      if (!gate) return;
      const detail = err && err.message ? String(err.message) : "Unknown error";
      gate.textContent =
        err && err.status
          ? `The attendance server could not load this page (${err.status}). ${detail}`
          : `The staff page could not finish loading. ${detail}`;
    }
  }

  boot();
})();
