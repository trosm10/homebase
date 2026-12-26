import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* =====================================================================
   Homebase: shared notes, to-dos and reminders for two
   ===================================================================== */

// ---------- Small helpers --------------------------------------------
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const APP_LINK = location.origin + location.pathname;

const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
  notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M15 3l6 6-3 1-3.5 3.5L15 19l-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5.5.5L15 7z"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
};

function toast(msg, ms = 2600) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), ms);
}

function randomId(n = 18) {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => a[b % a.length]).join("");
}

// ---------- Dates ------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
function toLocalInput(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function sameDay(a, b) { return a.toDateString() === b.toDateString(); }
function fmtTime(d) { return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
function fmtWhen(iso) {
  const d = new Date(iso), now = new Date();
  const tmr = new Date(now); tmr.setDate(now.getDate() + 1);
  const yst = new Date(now); yst.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Today ${fmtTime(d)}`;
  if (sameDay(d, tmr)) return `Tomorrow ${fmtTime(d)}`;
  if (sameDay(d, yst)) return `Yesterday ${fmtTime(d)}`;
  const diffDays = (d - now) / 864e5;
  if (diffDays > 0 && diffDays < 6) return `${d.toLocaleDateString([], { weekday: "short" })} ${fmtTime(d)}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" })} ${fmtTime(d)}`;
}
function fmtAgo(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}
const QUICK_TIMES = [
  ["In 1 hour", () => { const d = new Date(); d.setMinutes(d.getMinutes() + 60, 0, 0); return d; }],
  ["Tonight 7 PM", () => { const d = new Date(); d.setHours(19, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return d; }],
  ["Tomorrow 9 AM", () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; }],
  ["Saturday 10 AM", () => { const d = new Date(); let add = (6 - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + add); d.setHours(10, 0, 0, 0); return d; }],
  ["Next week", () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); return d; }],
];

// ---------- Config (Supabase project) ----------------------------------
function readConfig() {
  const m = location.hash.match(/setup=([^&]+)/);
  if (m) {
    try {
      const o = JSON.parse(atob(decodeURIComponent(m[1])));
      if (o.url && o.key) localStorage.setItem("hb_config", JSON.stringify({ url: o.url, key: o.key }));
    } catch { /* ignore bad link */ }
    history.replaceState(null, "", location.pathname + location.search);
  }
  const file = window.APP_CONFIG || {};
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem("hb_config") || "{}"); } catch { }
  return { url: (file.SUPABASE_URL || stored.url || "").trim(), key: (file.SUPABASE_ANON_KEY || stored.key || "").trim() };
}

// ---------- State ------------------------------------------------------
let cfg = readConfig();
let sb = null;
let me = null;               // auth user
let profiles = [];           // [{id,name,ntfy_topic}]
let notes = [];
let reminders = [];
let view = "home";
let notesFilter = { q: "", tag: null, kind: "all" };
let showDone = false;
let channel = null;

const myProfile = () => profiles.find((p) => p.id === me?.id);
const partner = () => profiles.find((p) => p.id !== me?.id);
const nameOf = (id) => (id === me?.id ? "You" : profiles.find((p) => p.id === id)?.name || "Someone");
const initial = (id) => (profiles.find((p) => p.id === id)?.name || "?").trim().charAt(0).toUpperCase();
const avatar = (id, cls = "") => `<span class="avatar ${cls} ${id === me?.id ? "" : "them"}" title="${esc(nameOf(id))}">${esc(initial(id))}</span>`;

// ---------- Boot -------------------------------------------------------
async function boot() {
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => { });
  }
  if (!cfg.url || !cfg.key) return renderSetup();
  try {
    sb = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch (e) {
    return renderSetup("That project URL or key didn't work. Please check them.");
  }
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") { me = null; teardown(); renderLogin(); }
  });
  const { data } = await sb.auth.getSession();
  if (!data.session) return renderLogin();
  await start(data.session.user);
}

async function start(user) {
  me = user;
  const { data, error } = await sb.from("profiles").select("*");
  if (error) return renderFatal(error);
  profiles = data || [];
  if (!myProfile()) return renderOnboarding();
  await loadAll();
  subscribe();
  renderApp();
  const p = new URLSearchParams(location.search).get("new");
  if (p === "note") openEditor();
  if (p === "reminder") openReminderEditor();
  if (p) history.replaceState(null, "", location.pathname);
}

async function loadAll() {
  const [n, r, p] = await Promise.all([
    sb.from("notes").select("*").order("created_at", { ascending: false }),
    sb.from("reminders").select("*").order("remind_at", { ascending: true }),
    sb.from("profiles").select("*"),
  ]);
  if (n.error || r.error || p.error) { toast("Couldn't load. Check your connection."); return; }
  notes = n.data; reminders = r.data; profiles = p.data;
}

let refreshTimer;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => { await loadAll(); renderView(); }, 250);
}
function subscribe() {
  teardown();
  channel = sb.channel("homebase")
    .on("postgres_changes", { event: "*", schema: "public", table: "notes" }, scheduleRefresh)
    .on("postgres_changes", { event: "*", schema: "public", table: "reminders" }, scheduleRefresh)
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, scheduleRefresh)
    .subscribe();
}
function teardown() { if (channel && sb) { sb.removeChannel(channel); channel = null; } }

document.addEventListener("visibilitychange", () => { if (!document.hidden && me && sb) scheduleRefresh(); });
setInterval(() => { if (me && !document.hidden) renderView(); }, 60_000); // keep "in 5 min" labels fresh

// ---------- Screens: setup / login / onboarding ------------------------
const LOGO = '<img class="logo" src="icons/icon-192.png" alt="">';

function renderSetup(err = "") {
  $("#app").innerHTML = `
  <div class="auth">
    ${LOGO}
    <h1>Connect Homebase</h1>
    <p class="lead">Paste your Supabase project details. You only do this once per phone. Your wife can skip it by using the setup link from Settings.</p>
    <form id="setup">
      <label class="field">Project URL<input type="text" name="url" placeholder="https://xxxx.supabase.co" autocomplete="off" required></label>
      <label class="field">Anon public key<input type="text" name="key" placeholder="eyJhbGciOi…" autocomplete="off" required></label>
      ${err ? `<p style="color:var(--warn);margin:0">${esc(err)}</p>` : ""}
      <button class="btn" type="submit">Continue</button>
    </form>
    <p class="help">Find these in Supabase under <b>Project Settings → API</b>.</p>
  </div>`;
  $("#setup").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const url = String(f.get("url")).trim().replace(/\/+$/, "");
    const key = String(f.get("key")).trim();
    if (!/^https:\/\/.+/.test(url)) return renderSetup("The URL should start with https://");
    localStorage.setItem("hb_config", JSON.stringify({ url, key }));
    cfg = { url, key };
    boot();
  };
}

function renderLogin(err = "") {
  $("#app").innerHTML = `
  <div class="auth">
    ${LOGO}
    <h1>Homebase</h1>
    <p class="lead">Your shared notes, to-dos and reminders.</p>
    <form id="login">
      <label class="field">Email<input type="email" name="email" autocomplete="username" required></label>
      <label class="field">Password<input type="password" name="password" autocomplete="current-password" required></label>
      ${err ? `<p style="color:var(--warn);margin:0">${esc(err)}</p>` : ""}
      <button class="btn" type="submit">Sign in</button>
    </form>
    <p class="help">Accounts are created in your Supabase dashboard (see the setup guide). <a href="#" id="reset-cfg">Use a different project</a></p>
  </div>`;
  $("#login").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = $("button", e.target); btn.disabled = true; btn.textContent = "Signing in…";
    const { data, error } = await sb.auth.signInWithPassword({ email: f.get("email"), password: f.get("password") });
    if (error) return renderLogin(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
    start(data.user);
  };
  $("#reset-cfg").onclick = (e) => { e.preventDefault(); localStorage.removeItem("hb_config"); cfg = { url: "", key: "" }; renderSetup(); };
}

function renderOnboarding() {
  $("#app").innerHTML = `
  <div class="auth">
    ${LOGO}
    <h1>Welcome!</h1>
    <p class="lead">What should Homebase call you? This shows on your notes and on reminders you send.</p>
    <form id="onb">
      <label class="field">Your first name<input type="text" name="name" maxlength="30" required autofocus></label>
      <button class="btn" type="submit">Get started</button>
    </form>
  </div>`;
  $("#onb").onsubmit = async (e) => {
    e.preventDefault();
    const name = String(new FormData(e.target).get("name")).trim();
    if (!name) return;
    const { error } = await sb.from("profiles").insert({ id: me.id, name, ntfy_topic: "homebase-" + randomId() });
    if (error) return renderFatal(error);
    await start(me);
    openSettings(true);
  };
}

function renderFatal(error) {
  const hint = /relation .* does not exist|schema cache/i.test(error.message || "")
    ? "It looks like the database isn't set up yet. Run setup.sql in the Supabase SQL Editor, then reload."
    : "";
  $("#app").innerHTML = `<div class="auth"><h1>Something went wrong</h1><p class="lead">${esc(error.message || error)}</p><p>${esc(hint)}</p><button class="btn" onclick="location.reload()">Reload</button></div>`;
}

// ---------- Main app ---------------------------------------------------
function renderApp() {
  $("#app").innerHTML = `
  <div class="shell">
    <div class="topbar">
      <div><h1 id="title"></h1><div class="sub" id="subtitle"></div></div>
      <div class="spacer"></div>
      <button class="iconbtn" id="search-btn" aria-label="Search">${ICON.search}</button>
      <button class="avatar" id="me-btn" aria-label="Settings">${esc(initial(me.id))}</button>
    </div>
    <div id="view"></div>
  </div>
  <button class="fab" id="fab" aria-label="Add">${ICON.plus}</button>
  <nav class="tabs"><div class="inner">
    <button data-v="home">${ICON.home}<span>Home</span></button>
    <button data-v="notes">${ICON.notes}<span>Notes</span></button>
    <button data-v="reminders">${ICON.bell}<span>Reminders</span></button>
  </div></nav>`;
  $("#me-btn").onclick = () => openSettings();
  $("#search-btn").onclick = () => { view = "notes"; renderView(); window.scrollTo(0, 0); $("#q")?.focus(); };
  $("#fab").onclick = () => (view === "reminders" ? openReminderEditor() : openEditor());
  $$(".tabs button").forEach((b) => (b.onclick = () => { view = b.dataset.v; renderView(); window.scrollTo(0, 0); }));
  renderView();
}

function renderView() {
  if (!$("#view")) return;
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === view));
  const titles = { home: "Homebase", notes: "Notes", reminders: "Reminders" };
  $("#title").textContent = titles[view];
  const p = partner();
  $("#subtitle").textContent = view === "home"
    ? (p ? `${myProfile()?.name} & ${p.name}` : `Hi ${myProfile()?.name}, waiting for your partner to sign in`)
    : "";
  ({ home: renderHome, notes: renderNotes, reminders: renderReminders })[view]();
}

// Reminder helpers
const upcomingReminders = () => reminders.filter((r) => r.active).sort((a, b) => new Date(a.remind_at) - new Date(b.remind_at));
const pastReminders = () => reminders.filter((r) => !r.active).sort((a, b) => new Date(b.sent_at || b.remind_at) - new Date(a.sent_at || a.remind_at));
function recipientsLabel(ids) {
  const mine = ids.includes(me.id), other = ids.some((i) => i !== me.id);
  if (mine && other) return "Both of us";
  if (mine) return "Me";
  return profiles.find((p) => p.id === ids[0])?.name || "Partner";
}

function reminderRow(r) {
  const soon = new Date(r.remind_at) - Date.now() < 3 * 3600e3 && r.active;
  return `<div class="item tap" data-rem="${r.id}">
    <span class="bell">${ICON.bell}</span>
    <div class="main">
      <div class="t">${esc(r.message)}</div>
      <div class="meta">
        <span class="when ${soon ? "soon" : ""}">${r.active ? esc(fmtWhen(r.remind_at)) : "Sent " + esc(fmtWhen(r.sent_at || r.remind_at))}</span>
        <span>· for ${esc(recipientsLabel(r.recipients))}</span>
        ${r.repeat !== "none" ? `<span>· ${ICON.repeat} ${esc(r.repeat)}</span>` : ""}
        ${r.created_by !== me.id ? `<span>· from ${esc(nameOf(r.created_by))}</span>` : ""}
      </div>
    </div>
  </div>`;
}

function todoRow(n) {
  return `<div class="item ${n.done ? "done" : ""}">
    <button class="check ${n.done ? "on" : ""}" data-toggle="${n.id}" aria-label="Done">${n.done ? ICON.check : ""}</button>
    <div class="main tap" data-note="${n.id}" style="cursor:pointer">
      <div class="t">${esc(n.title || n.body)}</div>
      <div class="meta">${avatar(n.author, "tiny")} ${esc(fmtAgo(n.created_at))}${n.title && n.body ? " · " + esc(n.body.slice(0, 60)) : ""}${hasReminder(n.id) ? ` · ${ICON.bell.replace("<svg", '<svg width="13" height="13"')}` : ""}</div>
    </div>
  </div>`;
}
const hasReminder = (noteId) => reminders.some((r) => r.note_id === noteId && r.active);

function noteCard(n) {
  return `<button class="card" data-note="${n.id}">
    ${n.title ? `<div class="t">${esc(n.title)}</div>` : ""}
    ${n.body ? `<div class="b">${esc(n.body)}</div>` : ""}
    <div class="foot">
      ${avatar(n.author, "tiny")}<span>${esc(fmtAgo(n.updated_at || n.created_at))}</span>
      ${n.pinned ? `<span class="pin">${ICON.pin}</span>` : ""}
      ${hasReminder(n.id) ? ICON.bell.replace("<svg", '<svg width="13" height="13"') : ""}
      ${(n.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}
    </div>
  </button>`;
}

function wireCommon(root) {
  $$("[data-note]", root).forEach((el) => (el.onclick = () => openEditor(notes.find((n) => n.id === el.dataset.note))));
  $$("[data-rem]", root).forEach((el) => (el.onclick = () => openReminderEditor(reminders.find((r) => r.id === el.dataset.rem))));
  $$("[data-toggle]", root).forEach((el) => (el.onclick = async (e) => {
    e.stopPropagation();
    const n = notes.find((x) => x.id === el.dataset.toggle);
    n.done = !n.done; renderView();
    const { error } = await sb.from("notes").update({ done: n.done, updated_at: new Date().toISOString() }).eq("id", n.id);
    if (error) { n.done = !n.done; renderView(); toast("Couldn't save. Try again."); }
  }));
}

// ---------- Home dashboard ---------------------------------------------
let quickKind = "note";
function renderHome() {
  const up = upcomingReminders();
  const weekAhead = up.filter((r) => new Date(r.remind_at) - Date.now() < 7 * 864e5).slice(0, 5);
  const todos = notes.filter((n) => n.kind === "todo");
  const openTodos = todos.filter((n) => !n.done);
  const doneTodos = todos.filter((n) => n.done).slice(0, 10);
  const pinned = notes.filter((n) => n.pinned && n.kind === "note");
  const recent = notes.filter((n) => !n.pinned && n.kind === "note").slice(0, 6);

  $("#view").innerHTML = `
    <form class="quick" id="quick">
      <div class="row">
        <input type="text" id="quick-text" placeholder="${quickKind === "todo" ? "Add a to-do…" : "Jot something down…"}" autocomplete="off" enterkeyhint="send">
        <button type="button" class="iconbtn" id="quick-bell" aria-label="Add with reminder">${ICON.bell}</button>
        <button type="submit" class="iconbtn solid" aria-label="Save">${ICON.send}</button>
      </div>
      <div class="row">
        <div class="seg"><button type="button" data-k="note" class="${quickKind === "note" ? "on" : ""}">Note</button><button type="button" data-k="todo" class="${quickKind === "todo" ? "on" : ""}">To-do</button></div>
      </div>
    </form>

    <div class="section"><h2>Coming up</h2><span class="count">${up.length ? up.length : ""}</span><button class="link" id="go-rem">All</button></div>
    ${weekAhead.length ? `<div class="list">${weekAhead.map(reminderRow).join("")}</div>`
      : `<div class="empty card-like">No reminders this week. Tap the bell to add one.</div>`}

    <div class="section"><h2>To-do</h2><span class="count">${openTodos.length || ""}</span>${doneTodos.length ? `<button class="link" id="toggle-done">${showDone ? "Hide done" : "Show done"}</button>` : ""}</div>
    ${openTodos.length || (showDone && doneTodos.length)
      ? `<div class="list">${openTodos.map(todoRow).join("")}${showDone ? doneTodos.map(todoRow).join("") : ""}</div>`
      : `<div class="empty card-like">${todos.length ? "All done! 🎉" : "Nothing to do yet. Switch the box above to To-do to add one."}</div>`}

    ${pinned.length ? `<div class="section"><h2>Pinned</h2></div><div class="cards">${pinned.map(noteCard).join("")}</div>` : ""}

    <div class="section"><h2>Recent notes</h2><button class="link" id="go-notes">All</button></div>
    ${recent.length ? `<div class="cards">${recent.map(noteCard).join("")}</div>` : `<div class="empty card-like">No notes yet. Type one above and hit send.</div>`}
  `;
  const input = $("#quick-text");
  $$(".quick .seg button").forEach((b) => (b.onclick = () => { quickKind = b.dataset.k; const v = input.value; renderHome(); $("#quick-text").value = v; $("#quick-text").focus(); }));
  $("#quick").onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return input.focus();
    input.value = "";
    const { error } = await sb.from("notes").insert(quickKind === "todo" ? { kind: "todo", title: text } : { kind: "note", body: text });
    if (error) { input.value = text; return toast("Couldn't save. Try again."); }
    toast(quickKind === "todo" ? "To-do added" : "Note saved");
    scheduleRefresh();
  };
  $("#quick-bell").onclick = () => {
    const text = input.value.trim();
    input.value = "";
    openEditor(null, { kind: quickKind, text, withReminder: true });
  };
  $("#go-rem").onclick = () => { view = "reminders"; renderView(); };
  $("#go-notes").onclick = () => { view = "notes"; renderView(); };
  const td = $("#toggle-done"); if (td) td.onclick = () => { showDone = !showDone; renderHome(); };
  wireCommon($("#view"));
}

// ---------- Notes view -------------------------------------------------
function renderNotes() {
  const allTags = [...new Set(notes.flatMap((n) => n.tags || []))].sort();
  // Every word typed must appear somewhere, in any order ("milk coffee" finds "milk, eggs, coffee").
  const words = notesFilter.q.toLowerCase().split(/\s+/).map((w) => w.replace(/^#/, "")).filter(Boolean);
  const matches = (text) => words.every((w) => text.toLowerCase().includes(w));
  const list = notes.filter((n) =>
    (notesFilter.kind === "all" || n.kind === notesFilter.kind) &&
    (!notesFilter.tag || (n.tags || []).includes(notesFilter.tag)) &&
    (!words.length || matches(`${n.title || ""} ${n.body || ""} ${(n.tags || []).join(" ")}`))
  ).sort((a, b) => (b.pinned - a.pinned) || (a.done - b.done) || (new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)));
  // Reminders join the results while searching (unless a Notes/To-dos/tag filter is on).
  const remHits = words.length && notesFilter.kind === "all" && !notesFilter.tag
    ? [...upcomingReminders(), ...pastReminders()].filter((r) => matches(r.message))
    : [];

  $("#view").innerHTML = `
    <div class="searchbar">
      <input type="search" id="q" placeholder="Search notes, to-dos and reminders" enterkeyhint="search" value="${esc(notesFilter.q)}">
      <div class="chips">
        ${[["all", "All"], ["note", "Notes"], ["todo", "To-dos"]].map(([k, l]) => `<button class="chip ${notesFilter.kind === k ? "on" : ""}" data-kind="${k}">${l}</button>`).join("")}
        ${allTags.map((t) => `<button class="chip ${notesFilter.tag === t ? "on" : ""}" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}
      </div>
    </div>
    <div id="results">
    ${remHits.length ? `<div class="section" style="margin-top:4px"><h2>Reminders</h2><span class="count">${remHits.length}</span></div><div class="list">${remHits.map(reminderRow).join("")}</div>${list.length ? `<div class="section"><h2>Notes &amp; to-dos</h2><span class="count">${list.length}</span></div>` : ""}` : ""}
    ${list.length ? `<div class="cards">${list.map((n) => n.kind === "todo"
      ? `<button class="card" data-note="${n.id}"><div class="row" style="align-items:flex-start"><span class="check ${n.done ? "on" : ""}" data-toggle="${n.id}">${n.done ? ICON.check : ""}</span><div class="t" style="${n.done ? "text-decoration:line-through;color:var(--muted)" : ""}">${esc(n.title || n.body)}</div></div>${n.title && n.body ? `<div class="b">${esc(n.body)}</div>` : ""}<div class="foot">${avatar(n.author, "tiny")}<span>${esc(fmtAgo(n.created_at))}</span>${(n.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}</div></button>`
      : noteCard(n)).join("")}</div>`
      : remHits.length ? "" : `<div class="empty">${notes.length ? "Nothing matches." : "No notes yet. Tap + to add one."}</div>`}
    </div>`;
  const qi = $("#q");
  qi.oninput = () => { notesFilter.q = qi.value; const pos = qi.selectionStart; renderNotes(); const n = $("#q"); n.focus(); n.setSelectionRange(pos, pos); };
  $$("[data-kind]").forEach((b) => (b.onclick = () => { notesFilter.kind = b.dataset.kind; renderNotes(); }));
  $$("[data-tag]").forEach((b) => (b.onclick = () => { notesFilter.tag = notesFilter.tag === b.dataset.tag ? null : b.dataset.tag; renderNotes(); }));
  wireCommon($("#view"));
}

// ---------- Reminders view ---------------------------------------------
function renderReminders() {
  const up = upcomingReminders();
  const past = pastReminders().slice(0, 25);
  $("#view").innerHTML = `
    <div class="section" style="margin-top:6px"><h2>Upcoming</h2><span class="count">${up.length || ""}</span></div>
    ${up.length ? `<div class="list">${up.map(reminderRow).join("")}</div>` : `<div class="empty card-like">No reminders set. Tap + to add one.</div>`}
    ${past.length ? `<div class="section"><h2>Sent</h2><button class="link" id="clear-past">Clear</button></div><div class="list">${past.map(reminderRow).join("")}</div>` : ""}
    ${!myProfile()?.ntfy_topic ? "" : `<p class="empty" style="font-size:13px">Not getting notifications? Open Settings (your initial, top right) and send a test.</p>`}
  `;
  const cp = $("#clear-past");
  if (cp) cp.onclick = async () => {
    const ids = pastReminders().map((r) => r.id);
    const { error } = await sb.from("reminders").delete().in("id", ids);
    if (error) return toast("Couldn't clear.");
    scheduleRefresh();
  };
  wireCommon($("#view"));
}

// ---------- Bottom sheet -----------------------------------------------
function openSheet(html, onMount) {
  const root = $("#sheet-root");
  root.innerHTML = `<div class="backdrop"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
  const bd = $(".backdrop", root);
  bd.addEventListener("click", (e) => { if (e.target === bd) closeSheet(); });
  document.addEventListener("keydown", escClose);
  onMount?.($(".sheet", root));
}
function escClose(e) { if (e.key === "Escape") closeSheet(); }
function closeSheet() { $("#sheet-root").innerHTML = ""; document.removeEventListener("keydown", escClose); }

// Shared reminder fields (used by both editors)
function reminderFieldsHTML(r = {}) {
  const p = partner();
  const when = r.remind_at ? toLocalInput(new Date(r.remind_at)) : toLocalInput(QUICK_TIMES[0][1]());
  const ids = r.recipients || [me.id];
  const who = ids.includes(me.id) && ids.some((i) => i !== me.id) ? "both" : ids.includes(me.id) ? "me" : "them";
  return `
    <label class="field">When<input type="datetime-local" name="when" value="${when}" required></label>
    <div class="chips">${QUICK_TIMES.map(([l], i) => `<button type="button" class="chip" data-qt="${i}">${l}</button>`).join("")}</div>
    <div class="field">Remind
      <div class="seg" id="who">
        <button type="button" data-w="me" class="${who === "me" ? "on" : ""}">Me</button>
        <button type="button" data-w="them" class="${who === "them" ? "on" : ""}" ${p ? "" : "disabled"}>${esc(p?.name || "Partner")}</button>
        <button type="button" data-w="both" class="${who === "both" ? "on" : ""}" ${p ? "" : "disabled"}>Both</button>
      </div>
      ${p ? "" : `<span style="font-size:13px">Your partner shows up here after their first sign-in.</span>`}
    </div>
    <label class="field">Repeat
      <select name="repeat">
        ${["none", "daily", "weekly", "monthly"].map((v) => `<option value="${v}" ${(r.repeat || "none") === v ? "selected" : ""}>${v === "none" ? "Doesn't repeat" : v[0].toUpperCase() + v.slice(1)}</option>`).join("")}
      </select>
    </label>`;
}
function wireReminderFields(sheet) {
  $$("[data-qt]", sheet).forEach((b) => (b.onclick = () => { $("[name=when]", sheet).value = toLocalInput(QUICK_TIMES[+b.dataset.qt][1]()); }));
  $$("#who button", sheet).forEach((b) => (b.onclick = () => { if (b.disabled) return; $$("#who button", sheet).forEach((x) => x.classList.toggle("on", x === b)); }));
}
function readReminderFields(sheet) {
  const whenVal = $("[name=when]", sheet).value;
  const when = new Date(whenVal);
  if (!whenVal || isNaN(when)) throw new Error("Pick a date and time.");
  const w = $("#who button.on", sheet)?.dataset.w || "me";
  const p = partner();
  const recipients = w === "me" || !p ? [me.id] : w === "them" ? [p.id] : [me.id, p.id];
  return { remind_at: when.toISOString(), recipients, repeat: $("[name=repeat]", sheet).value };
}

// ---------- Note / to-do editor ----------------------------------------
function openEditor(note = null, opts = {}) {
  const isNew = !note;
  const kind = note?.kind || opts.kind || "note";
  const linked = note ? reminders.filter((r) => r.note_id === note.id && r.active) : [];
  const prefillTitle = kind === "todo" ? (opts.text || "") : "";
  const prefillBody = kind === "note" ? (opts.text || "") : "";

  openSheet(`
    <form id="ed" class="stack">
      <div class="row"><h3 style="margin:0">${isNew ? "New" : "Edit"}</h3><div class="spacer"></div>
        <div class="seg" id="kind"><button type="button" data-k="note" class="${kind === "note" ? "on" : ""}">Note</button><button type="button" data-k="todo" class="${kind === "todo" ? "on" : ""}">To-do</button></div>
      </div>
      <input type="text" name="title" placeholder="${kind === "todo" ? "What needs doing?" : "Title (optional)"}" value="${esc(note?.title ?? prefillTitle)}">
      <textarea name="body" placeholder="${kind === "todo" ? "Details (optional)" : "Write anything…"}">${esc(note?.body ?? prefillBody)}</textarea>
      <input type="text" name="tags" placeholder="Tags, comma separated (e.g. groceries, kids)" value="${esc((note?.tags || []).join(", "))}">
      <label class="switch"><input type="checkbox" name="pinned" ${note?.pinned ? "checked" : ""}> Pin to dashboard</label>
      ${linked.length ? `<div class="list">${linked.map(reminderRow).join("")}</div>` : ""}
      <label class="switch"><input type="checkbox" name="remind" ${opts.withReminder ? "checked" : ""}> ${linked.length ? "Add another reminder" : "Set a reminder"}</label>
      <div class="box" id="rem-fields" style="${opts.withReminder ? "" : "display:none"}">${reminderFieldsHTML()}</div>
      <div class="actions">
        ${isNew ? "" : `<button type="button" class="btn danger" id="del">Delete</button>`}
        <div class="spacer"></div>
        <button type="button" class="btn ghost" id="cancel">Cancel</button>
        <button type="submit" class="btn">Save</button>
      </div>
    </form>`, (sheet) => {
    let k = kind;
    wireReminderFields(sheet);
    $$("#kind button", sheet).forEach((b) => (b.onclick = () => {
      k = b.dataset.k; $$("#kind button", sheet).forEach((x) => x.classList.toggle("on", x === b));
      $("[name=title]", sheet).placeholder = k === "todo" ? "What needs doing?" : "Title (optional)";
    }));
    $("[name=remind]", sheet).onchange = (e) => { $("#rem-fields", sheet).style.display = e.target.checked ? "" : "none"; };
    $("#cancel", sheet).onclick = closeSheet;
    $$("[data-rem]", sheet).forEach((el) => (el.onclick = () => openReminderEditor(reminders.find((r) => r.id === el.dataset.rem))));
    const del = $("#del", sheet);
    if (del) del.onclick = async () => {
      if (del.dataset.confirm !== "1") { del.dataset.confirm = "1"; del.textContent = "Tap again to delete"; return; }
      const { error } = await sb.from("notes").delete().eq("id", note.id);
      if (error) return toast("Couldn't delete.");
      closeSheet(); toast("Deleted"); scheduleRefresh();
    };
    setTimeout(() => (k === "todo" || !isNew ? $("[name=title]", sheet) : $("[name=body]", sheet)).focus(), 60);

    $("#ed", sheet).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const title = String(f.get("title") || "").trim();
      const body = String(f.get("body") || "").trim();
      if (!title && !body) return toast(k === "todo" ? "Add what needs doing." : "Write something first.");
      const tags = String(f.get("tags") || "").split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean);
      let rem = null;
      if (f.get("remind")) {
        try { rem = readReminderFields(sheet); } catch (err) { return toast(err.message); }
      }
      const row = { kind: k, title: title || null, body: body || null, tags, pinned: !!f.get("pinned"), updated_at: new Date().toISOString() };
      const btn = $("button[type=submit]", sheet); btn.disabled = true;
      let saved;
      if (isNew) {
        const res = await sb.from("notes").insert(row).select().single();
        if (res.error) { btn.disabled = false; return toast("Couldn't save. Try again."); }
        saved = res.data;
      } else {
        const res = await sb.from("notes").update(row).eq("id", note.id).select().single();
        if (res.error) { btn.disabled = false; return toast("Couldn't save. Try again."); }
        saved = res.data;
      }
      if (rem) {
        const message = (title || body).slice(0, 140);
        const res = await sb.from("reminders").insert({ ...rem, message, note_id: saved.id, link: APP_LINK });
        if (res.error) { btn.disabled = false; return toast("Note saved, but the reminder failed."); }
      }
      closeSheet();
      toast(rem ? `Saved · reminder ${fmtWhen(rem.remind_at)}` : "Saved");
      scheduleRefresh();
    };
  });
}

// ---------- Standalone reminder editor ---------------------------------
function openReminderEditor(r = null) {
  const isNew = !r;
  const note = r?.note_id ? notes.find((n) => n.id === r.note_id) : null;
  openSheet(`
    <form id="re" class="stack">
      <h3>${isNew ? "New reminder" : "Reminder"}</h3>
      <input type="text" name="message" placeholder="Remind about… (e.g. Pick up dry cleaning)" value="${esc(r?.message || "")}" required maxlength="200">
      <div class="box">${reminderFieldsHTML(r && r.active ? r : (r ? { ...r, remind_at: null } : {}))}</div>
      ${note ? `<button type="button" class="btn secondary small" id="open-note">Open linked ${note.kind === "todo" ? "to-do" : "note"}</button>` : ""}
      ${r && !r.active ? `<p style="margin:0;font-size:14px;color:var(--muted)">This was sent ${esc(fmtWhen(r.sent_at || r.remind_at))}. Save to schedule it again.</p>` : ""}
      <div class="actions">
        ${isNew ? "" : `<button type="button" class="btn danger" id="del">Delete</button>`}
        <div class="spacer"></div>
        <button type="button" class="btn ghost" id="cancel">Cancel</button>
        <button type="submit" class="btn">${isNew ? "Set reminder" : "Save"}</button>
      </div>
    </form>`, (sheet) => {
    wireReminderFields(sheet);
    $("#cancel", sheet).onclick = closeSheet;
    const on = $("#open-note", sheet); if (on) on.onclick = () => openEditor(note);
    const del = $("#del", sheet);
    if (del) del.onclick = async () => {
      const { error } = await sb.from("reminders").delete().eq("id", r.id);
      if (error) return toast("Couldn't delete.");
      closeSheet(); toast("Reminder deleted"); scheduleRefresh();
    };
    if (isNew) setTimeout(() => $("[name=message]", sheet).focus(), 60);
    $("#re", sheet).onsubmit = async (e) => {
      e.preventDefault();
      const message = $("[name=message]", sheet).value.trim();
      if (!message) return;
      let rem; try { rem = readReminderFields(sheet); } catch (err) { return toast(err.message); }
      if (new Date(rem.remind_at) < Date.now() - 60e3) return toast("That time has already passed.");
      const row = { ...rem, message, active: true, sent_at: null, link: APP_LINK };
      const res = isNew ? await sb.from("reminders").insert(row) : await sb.from("reminders").update(row).eq("id", r.id);
      if (res.error) return toast("Couldn't save. Try again.");
      closeSheet(); toast(`Reminder set · ${fmtWhen(rem.remind_at)}`); scheduleRefresh();
    };
  });
}

// ---------- Settings ---------------------------------------------------
function setupLink() {
  return `${APP_LINK}#setup=${encodeURIComponent(btoa(JSON.stringify({ url: cfg.url, key: cfg.key })))}`;
}
async function copy(text, msg = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { prompt("Copy this:", text); }
}

function openSettings(firstRun = false) {
  const prof = myProfile();
  const p = partner();
  openSheet(`
    <div class="stack">
      <h3>${firstRun ? "Turn on notifications" : "Settings"}</h3>

      <div class="box">
        <h4>📲 Reminders on this phone</h4>
        <p>Reminders are delivered by the free <b>ntfy</b> app. Do this once:</p>
        <p>1. Install <b>ntfy</b> from the Play Store.<br>2. Open it, tap <b>+</b>, paste the code below as the topic, and tap Subscribe.<br>3. Tap <b>Send test</b>. It should arrive within about a minute.</p>
        <div class="code" id="topic">${esc(prof?.ntfy_topic || "")}</div>
        <div class="row wrap">
          <button class="btn secondary small" id="copy-topic">Copy code</button>
          <button class="btn small" id="test">Send test</button>
        </div>
        <p style="font-size:13px">Keep this code private. Anyone with it could send notifications to your phone.</p>
      </div>

      ${p ? "" : `
      <div class="box">
        <h4>💌 Invite your wife</h4>
        <p>1. Create her account in Supabase (Authentication → Users → Add user).<br>2. Send her this link. It sets up the app on her phone; she just signs in.</p>
        <button class="btn secondary small" id="copy-link">Copy setup link</button>
      </div>`}

      <div class="box">
        <h4>Your name</h4>
        <div class="row"><input type="text" id="name" value="${esc(prof?.name || "")}" maxlength="30"><button class="btn small" id="save-name">Save</button></div>
      </div>

      ${p ? `<div class="box"><h4>Setup link</h4><p>Use this to set up Homebase on another phone or after reinstalling.</p><button class="btn secondary small" id="copy-link">Copy setup link</button></div>` : ""}

      <div class="box">
        <h4>Install on your home screen</h4>
        <p>In Chrome, tap the ⋮ menu, then <b>Add to Home screen</b> (or <b>Install app</b>).</p>
      </div>

      <div class="actions">
        <button class="btn danger" id="signout">Sign out</button>
        <div class="spacer"></div>
        <button class="btn" id="close">Done</button>
      </div>
    </div>`, (sheet) => {
    $("#close", sheet).onclick = closeSheet;
    $("#copy-topic", sheet).onclick = () => copy(prof.ntfy_topic, "Code copied. Paste it in ntfy.");
    $$("#copy-link", sheet).forEach((b) => (b.onclick = () => copy(setupLink(), "Setup link copied")));
    // The test goes through the same path as real reminders: a reminder due now,
    // which the database's every-minute job sends to ntfy.
    $("#test", sheet).onclick = async () => {
      const btn = $("#test", sheet); btn.disabled = true;
      const { error } = await sb.from("reminders").insert({
        message: "Notifications are working 🎉", remind_at: new Date().toISOString(),
        recipients: [me.id], repeat: "none", link: APP_LINK,
      });
      btn.disabled = false;
      if (error) return toast("Couldn't send the test: " + error.message, 5000);
      toast("Test sent. It should arrive within about a minute.", 5000);
      scheduleRefresh();
    };
    $("#save-name", sheet).onclick = async () => {
      const name = $("#name", sheet).value.trim();
      if (!name) return;
      const { error } = await sb.from("profiles").update({ name }).eq("id", me.id);
      if (error) return toast("Couldn't save.");
      toast("Name saved"); scheduleRefresh();
    };
    $("#signout", sheet).onclick = async () => { closeSheet(); await sb.auth.signOut(); };
  });
}

boot().catch((e) => renderFatal(e));
