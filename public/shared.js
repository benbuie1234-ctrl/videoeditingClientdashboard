// Shared helpers for both dashboards. No libraries; everything that comes
// from the database is inserted as text, never as HTML.

export const STAGES = [
  { key: "idea", label: "Ideas", client: "Idea", icon: "bulb" },
  { key: "needs_footage", label: "To shoot", client: "Being filmed", icon: "video" },
  { key: "in_edit", label: "Editing", client: "Being edited", icon: "scissors" },
  { key: "in_review", label: "In review", client: "Waiting for your approval", icon: "eye" },
  { key: "ready", label: "Ready to post", client: "Ready to post", icon: "check" },
  { key: "posted", label: "Posted", client: "Posted", icon: "send" },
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

// ---------------------------------------------------------------- icons

const SVGNS = "http://www.w3.org/2000/svg";
const ICONS = {
  calendar: [["rect", { x: 3, y: 4, width: 18, height: 18, rx: 2 }], ["path", { d: "M16 2v4M8 2v4M3 10h18" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  pencil: [["path", { d: "M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" }]],
  trash: [["path", { d: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }]],
  x: [["path", { d: "M18 6 6 18M6 6l12 12" }]],
  left: [["path", { d: "m15 18-6-6 6-6" }]],
  right: [["path", { d: "m9 18 6-6-6-6" }]],
  play: [["path", { d: "M7 4v16l13-8z" }]],
  download: [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" }]],
  copy: [["rect", { x: 9, y: 9, width: 13, height: 13, rx: 2 }], ["path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }]],
  check: [["path", { d: "M20 6 9 17l-5-5" }]],
  eye: [["path", { d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" }], ["circle", { cx: 12, cy: 12, r: 3 }]],
  send: [["path", { d: "M22 2 11 13M22 2l-7 20-4-9-9-4z" }]],
  trend: [["path", { d: "M22 7 13.5 15.5 8.5 10.5 2 17M16 7h6v6" }]],
  clock: [["circle", { cx: 12, cy: 12, r: 10 }], ["path", { d: "M12 6v6l4 2" }]],
  alert: [["path", { d: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" }]],
  video: [["rect", { x: 2, y: 6, width: 14, height: 12, rx: 2 }], ["path", { d: "m22 8-6 4 6 4z" }]],
  scissors: [["circle", { cx: 6, cy: 6, r: 3 }], ["circle", { cx: 6, cy: 18, r: 3 }], ["path", { d: "M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" }]],
  bulb: [["path", { d: "M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" }]],
  message: [["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }]],
  link: [["path", { d: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" }]],
  todo: [["path", { d: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" }]],
  board: [["rect", { x: 3, y: 3, width: 7, height: 18, rx: 1.5 }], ["rect", { x: 14, y: 3, width: 7, height: 11, rx: 1.5 }]],
  external: [["path", { d: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }]],
};

export function icon(name, size = 18) {
  const svg = document.createElementNS(SVGNS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "icon" })) {
    svg.setAttribute(k, String(v));
  }
  for (const [tag, attrs] of ICONS[name] || []) {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    svg.append(n);
  }
  return svg;
}

// ---------------------------------------------------------------- UI pieces

// The pill-shaped tab bar. tabs: [{ key, label, count }]
export function renderPills(container, tabs, current, onSelect) {
  clear(container);
  for (const t of tabs) {
    const on = t.key === current;
    container.append(
      el(
        "button",
        { class: `pill${on ? " on" : ""}`, role: "tab", "aria-selected": on ? "true" : "false", onclick: () => onSelect(t.key) },
        t.label,
        t.count ? el("span", { class: "pill-count", text: t.count }) : null,
      ),
    );
  }
}

// A summary card like "TODAY 0/1". value may be a string or node.
export function statCard({ iconName, label, value, note, tone }) {
  return el(
    "div",
    { class: `stat${tone ? ` ${tone}` : ""}` },
    el("div", { class: "stat-label" }, icon(iconName, 16), label),
    el("div", { class: "stat-value" }, value),
    note ? el("div", { class: "stat-note", text: note }) : null,
  );
}

// Row of pill buttons to pick a format. Calls onChange(value or null).
export function formatPills(value, onChange, { allowNone = true } = {}) {
  const wrap = el("div", { class: "choice-row", role: "radiogroup", "aria-label": "Format" });
  let current = value || null;
  const draw = () => {
    clear(wrap);
    const options = [...(allowNone ? [[null, "Not set"]] : []), ...FORMATS.map((f) => [f, f])];
    for (const [val, label] of options) {
      const on = val === current;
      wrap.append(
        el(
          "button",
          {
            type: "button",
            class: `choice${on ? " on" : ""}`,
            role: "radio",
            "aria-checked": on ? "true" : "false",
            onclick: () => {
              if (current === val) return;
              current = val;
              draw();
              onChange(val);
            },
          },
          label,
        ),
      );
    }
  };
  wrap.setValue = (v) => {
    current = v || null;
    draw();
  };
  wrap.getValue = () => current;
  draw();
  return wrap;
}

// Only ever link to https:// addresses.
export function safeLink(url) {
  return typeof url === "string" && /^https:\/\//i.test(url) ? url : null;
}

export function linkButton(url, label, cls = "btn", iconName = null) {
  const href = safeLink(url);
  if (!href) return null;
  return el("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, iconName ? icon(iconName) : null, label);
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

// events: [{ date: "YYYY-MM-DD", label, kind, onClick, fill }]
// Days with an event marked `fill` get the blue fill.
export function renderCalendar(container, events, state, { footer } = {}) {
  clear(container);
  const month = state.month; // Date at the 1st of the month
  const ym = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const title = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const go = (delta) => {
    state.month = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    renderCalendar(container, events, state, { footer });
  };
  const thisMonth = () => {
    const n = new Date();
    state.month = new Date(n.getFullYear(), n.getMonth(), 1);
    renderCalendar(container, events, state, { footer });
  };
  container.append(
    el(
      "div",
      { class: "cal-head" },
      el("h3", { class: "cal-title" }, icon("calendar", 20), title),
      el(
        "div",
        { class: "cal-nav" },
        el("button", { class: "round", onclick: thisMonth, title: "This month", "aria-label": "This month" }, el("span", { class: "dot" })),
        el("button", { class: "round", onclick: () => go(-1), "aria-label": "Previous month" }, icon("left")),
        el("button", { class: "round", onclick: () => go(1), "aria-label": "Next month" }, icon("right")),
      ),
    ),
  );

  const grid = el("div", { class: "cal-grid" });
  for (const w of ["M", "T", "W", "T", "F", "S", "S"]) grid.append(el("div", { class: "cal-wd", text: w }));

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = todayStr();
  const byDate = {};
  for (const e of events) (byDate[e.date] ||= []).push(e);

  for (let i = 0; i < offset; i++) grid.append(el("div", { class: "cal-day empty" }));
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${ym}-${String(d).padStart(2, "0")}`;
    const evs = byDate[ds] || [];
    const cls = ["cal-day"];
    if (ds === today) cls.push("today");
    if (evs.some((e) => e.fill)) cls.push("filled");
    else if (evs.length) cls.push("has");
    const cell = el("div", { class: cls.join(" ") }, el("div", { class: "cal-num", text: d }));
    for (const e of evs) {
      cell.append(el("button", { class: `cal-ev ${e.kind || ""}`, onclick: e.onClick, title: e.label }, e.label));
    }
    grid.append(cell);
  }
  container.append(grid);

  // On phones the grid is replaced by this list.
  const monthEvents = events.filter((e) => e.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
  const list = el("ul", { class: "cal-list" });
  if (!monthEvents.length) list.append(el("li", { class: "muted", text: "Nothing scheduled this month." }));
  for (const e of monthEvents) {
    list.append(
      el(
        "li",
        {},
        el("span", { class: "cal-list-date", text: fmtDate(e.date) }),
        el("button", { class: "linklike", onclick: e.onClick }, el("span", { class: `cal-dot ${e.kind || ""}` }), e.label),
      ),
    );
  }
  container.append(list);
  if (footer) container.append(el("p", { class: "cal-foot", text: footer(ym, monthEvents) }));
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
    el("strong", { text: "Test mode (only on your computer) · viewing as:" }),
    roles.map(([r, label]) =>
      el("a", { href: `/dev/as/${r}`, class: r === me.role ? "on" : "" }, label),
    ),
  );
}

// A small "are you sure?" using the browser's built-in dialog element.
export function confirmDialog({ title, message, confirmLabel = "Yes", danger = false, input = null }) {
  return new Promise((resolve) => {
    const field = input
      ? input.single
        ? el("input", { class: "input", type: "text", maxlength: 200, placeholder: input.placeholder || "", "aria-label": title })
        : el("textarea", { class: "input", rows: 4, placeholder: input.placeholder || "", "aria-label": title })
      : null;
    const err = el("p", { class: "form-error", hidden: true });
    const dlg = el(
      "dialog",
      { class: "dialog" },
      el(
        "form",
        { method: "dialog" },
        el(
          "div",
          { class: "dialog-head" },
          el("h2", { text: title }),
          el("button", { class: "round ghost", type: "submit", value: "cancel", "aria-label": "Close" }, icon("x")),
        ),
        message ? el("p", { class: "dialog-sub", text: message }) : null,
        field,
        err,
        el(
          "div",
          { class: "dialog-actions" },
          el("button", { class: "btn text", value: "cancel", type: "submit" }, "Cancel"),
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
