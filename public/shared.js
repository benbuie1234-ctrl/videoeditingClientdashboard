// Shared helpers for both dashboards. No libraries; everything that comes
// from the database is inserted as text, never as HTML.

export const STAGES = [
  { key: "idea", label: "Ideas", client: "Idea", icon: "💡" },
  { key: "needs_footage", label: "To shoot", client: "Being filmed", icon: "🎥" },
  { key: "in_edit", label: "Editing", client: "Being edited", icon: "✂️" },
  { key: "in_review", label: "In review", client: "Waiting for your approval", icon: "👀" },
  { key: "ready", label: "Ready to post", client: "Ready to post", icon: "✅" },
  { key: "posted", label: "Posted", client: "Posted", icon: "📤" },
];
export const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s]));
export const FORMATS = ["Talking Head", "Field / Door-to-Door", "Hook / Loop Test", "Trial Reel"];
export const WAITING_ON = {
  idea: "editor",
  needs_footage: "videographer",
  in_edit: "editor",
  in_review: "client",
  ready: "client",
  posted: null,
};

// ---------------------------------------------------------------- DOM

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.firstChild.remove();
  return node;
}

// Only ever link to https:// addresses.
export function safeLink(url) {
  return typeof url === "string" && /^https:\/\//i.test(url) ? url : null;
}

export function linkButton(url, label, cls = "btn") {
  const href = safeLink(url);
  if (!href) return null;
  return el("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, label);
}

// ---------------------------------------------------------------- toast

let toastTimer;
export function toast(message, kind = "ok") {
  let t = document.getElementById("toast");
  if (!t) t = el("div", { id: "toast", role: "status", "aria-live": "polite" });
  // Inside an open dialog the message must live in the dialog to be seen.
  const dialogs = document.querySelectorAll("dialog[open]");
  const host = dialogs.length ? dialogs[dialogs.length - 1] : document.body;
  if (t.parentNode !== host) host.append(t);
  t.textContent = message;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), kind === "error" ? 6000 : 2800);
}

// ---------------------------------------------------------------- API

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new Error("Can't reach the server. Check your internet connection and try again.");
  }
  // Cloudflare Access sends people to its sign-in page when the session ends.
  if (res.redirected && !res.url.startsWith(location.origin)) {
    location.reload();
    throw new Error("Please sign in again.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    if (res.status === 401 || res.status === 403) {
      location.reload();
      throw new Error("Please sign in again.");
    }
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || "Something went wrong. Please try again.");
    err.status = res.status;
    throw err;
  }
  return data;
}

// Keeps the latest data and refreshes it every 15 s and whenever the tab
// comes back into view, so everyone sees each other's changes.
export function createStore(onChange) {
  const store = { videos: [], comments: [], loaded: false, error: null };
  let inflight = null;

  store.refresh = async () => {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const data = await api("/api/state");
        store.videos = data.videos;
        store.comments = data.comments;
        store.loaded = true;
        store.error = null;
      } catch (e) {
        store.error = e.message;
      } finally {
        inflight = null;
        onChange(store);
      }
    })();
    return inflight;
  };

  store.byId = (id) => store.videos.find((v) => v.id === id);
  store.commentsFor = (id) => store.comments.filter((c) => c.video_id === id);

  setInterval(() => {
    if (document.visibilityState === "visible") store.refresh();
  }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") store.refresh();
  });
  return store;
}

// ---------------------------------------------------------------- dates

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDay(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function daysFromToday(s) {
  if (!s) return null;
  const ms = parseDay(s) - parseDay(todayStr());
  return Math.round(ms / 86400000);
}

export function fmtDate(s) {
  if (!s) return "";
  return parseDay(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function relDate(s) {
  const n = daysFromToday(s);
  if (n === null) return "";
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 7) return `in ${n} days`;
  if (n < 0) return `${-n} days ago`;
  return fmtDate(s);
}

export function timeAgo(iso) {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// ---------------------------------------------------------------- calendar

// events: [{ date: "YYYY-MM-DD", label, kind, onClick }]
export function renderCalendar(container, events, state) {
  clear(container);
  const month = state.month; // Date at the 1st of the month
  const title = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const go = (delta) => {
    state.month = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    renderCalendar(container, events, state);
  };
  container.append(
    el(
      "div",
      { class: "cal-head" },
      el("button", { class: "btn small", onclick: () => go(-1), "aria-label": "Previous month" }, "‹"),
      el("h3", { text: title }),
      el("button", { class: "btn small", onclick: () => go(1), "aria-label": "Next month" }, "›"),
      el(
        "button",
        {
          class: "btn small ghost",
          onclick: () => {
            const n = new Date();
            state.month = new Date(n.getFullYear(), n.getMonth(), 1);
            renderCalendar(container, events, state);
          },
        },
        "Today",
      ),
    ),
  );

  const grid = el("div", { class: "cal-grid" });
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  for (const w of weekdays) grid.append(el("div", { class: "cal-wd", text: w }));

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = todayStr();
  const byDate = {};
  for (const e of events) (byDate[e.date] ||= []).push(e);

  for (let i = 0; i < offset; i++) grid.append(el("div", { class: "cal-day empty" }));
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const cell = el("div", { class: `cal-day${ds === today ? " today" : ""}` }, el("div", { class: "cal-num", text: d }));
    for (const e of byDate[ds] || []) {
      cell.append(
        el("button", { class: `cal-ev ${e.kind || ""}`, onclick: e.onClick, title: e.label }, e.label),
      );
    }
    grid.append(cell);
  }
  container.append(grid);

  // Phone-friendly list of this month's events under the grid.
  const monthEvents = events
    .filter((e) => e.date.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`))
    .sort((a, b) => a.date.localeCompare(b.date));
  const list = el("ul", { class: "cal-list" });
  if (!monthEvents.length) list.append(el("li", { class: "muted", text: "Nothing scheduled this month." }));
  for (const e of monthEvents) {
    list.append(
      el(
        "li",
        {},
        el("span", { class: "cal-list-date", text: fmtDate(e.date) }),
        el("button", { class: `linklike ${e.kind || ""}`, onclick: e.onClick }, e.label),
      ),
    );
  }
  container.append(list);
}

// ---------------------------------------------------------------- misc

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el("textarea", { class: "offscreen" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    return ok;
  }
}

export function devBar(me) {
  if (!me.dev) return null;
  const roles = [
    ["editor", `${me.names.editor} (editor)`],
    ["videographer", me.names.videographer],
    ["client", `${me.names.client} (client)`],
  ];
  return el(
    "div",
    { class: "devbar" },
    el("strong", { text: "Test mode · viewing as: " }),
    roles.map(([r, label]) =>
      el("a", { href: `/dev/as/${r}`, class: r === me.role ? "on" : "" }, label),
    ),
  );
}

// A small "are you sure?" using the browser's built-in dialog element.
export function confirmDialog({ title, message, confirmLabel = "Yes", danger = false, input = null }) {
  return new Promise((resolve) => {
    const field = input
      ? el("textarea", { class: "input", rows: 4, placeholder: input.placeholder || "", "aria-label": title })
      : null;
    const err = el("p", { class: "form-error", hidden: true });
    const dlg = el(
      "dialog",
      { class: "dialog" },
      el(
        "form",
        { method: "dialog" },
        el("h2", { text: title }),
        message ? el("p", { text: message }) : null,
        field,
        err,
        el(
          "div",
          { class: "dialog-actions" },
          el("button", { class: "btn ghost", value: "cancel", type: "submit" }, "Cancel"),
          el("button", { class: `btn ${danger ? "danger" : "primary"}`, value: "ok", type: "submit" }, confirmLabel),
        ),
      ),
    );
    dlg.querySelector("form").addEventListener("submit", (e) => {
      if (e.submitter && e.submitter.value === "ok" && field && !field.value.trim()) {
        e.preventDefault();
        err.textContent = input.required || "Please write something first.";
        err.hidden = false;
        field.focus();
      }
    });
    dlg.addEventListener("close", () => {
      const ok = dlg.returnValue === "ok";
      dlg.remove();
      resolve(ok ? (field ? field.value.trim() : true) : null);
    });
    document.body.append(dlg);
    dlg.showModal();
    if (field) field.focus();
  });
}
