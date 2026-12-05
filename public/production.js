import {
  STAGES,
  STAGE,
  FORMATS,
  WAITING_ON,
  el,
  clear,
  linkButton,
  safeLink,
  toast,
  api,
  createStore,
  fmtDate,
  relDate,
  daysFromToday,
  todayStr,
  timeAgo,
  renderCalendar,
  devBar,
  confirmDialog,
} from "/shared.js";

let me;
const calState = { month: new Date(new Date().getFullYear(), new Date().getMonth(), 1) };
let showAllPosted = false;
let drawer = null; // { id, dlg, refresh() }
const store = createStore(render);

// What the next step is for each stage, from the production side.
const NEXT = {
  idea: { to: "needs_footage", label: "🎥 Send to filming", hint: "Add a shoot date and shot list first." },
  needs_footage: { to: "in_edit", label: "✂️ Footage is in — send to editing", need: "raw_link", needMsg: "Paste the Raw footage link first, so Ben can find the clips." },
  in_edit: { to: "in_review", label: "👀 Send to Damien for review", need: "final_link", needMsg: "Paste the Final video link first, so Damien can watch it." },
  in_review: { to: "ready", label: "Mark approved without Damien", editorOnly: true, secondary: true },
  ready: { to: "posted", label: "📤 Mark as posted" },
};

const TODO_TEXT = {
  idea: "Plan it: pick a shoot date and send it to filming.",
  needs_footage: "Film it, paste the raw footage link, then send it to editing.",
  in_edit: "Edit it, paste the final video link, then send it to Damien.",
};

init();

async function init() {
  try {
    me = await api("/api/me");
  } catch (e) {
    document.getElementById("summary").textContent = e.message;
    return;
  }
  const bar = devBar(me);
  if (bar) document.getElementById("devbar").append(bar);
  if (me.role === "editor") document.getElementById("client-link").hidden = false;
  document.getElementById("new-video").addEventListener("click", newVideo);

  for (const t of document.querySelectorAll(".tab")) {
    t.addEventListener("click", () => {
      location.hash = t.dataset.tab;
      showTab();
    });
  }
  window.addEventListener("hashchange", showTab);
  showTab();
  store.refresh();
}

function showTab() {
  const tab = ["board", "deadlines", "calendar"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "board";
  for (const t of document.querySelectorAll(".tab")) {
    const on = t.dataset.tab === tab;
    t.classList.toggle("on", on);
    t.setAttribute("aria-selected", on ? "true" : "false");
  }
  for (const name of ["board", "deadlines", "calendar"]) {
    document.getElementById(`tab-${name}`).hidden = name !== tab;
  }
}

// ---------------------------------------------------------------- helpers

// The date that matters most for a card right now, and whether it's late.
function keyDate(v) {
  if (v.status === "needs_footage") return { date: v.shoot_date, what: "Shoot" };
  if (v.status === "in_edit") return { date: v.delivery_date, what: "Edit due" };
  if (v.status === "posted") return { date: v.publish_date, what: "Posted" };
  return { date: v.publish_date, what: "Post" };
}

function isLate(v) {
  const k = keyDate(v);
  if (!k.date || v.status === "posted" || v.status === "idea") return false;
  return daysFromToday(k.date) < 0;
}

function whoName(role) {
  return role ? me.names[role] : "—";
}

// ---------------------------------------------------------------- render

function render() {
  const summary = document.getElementById("summary");
  if (!store.loaded) {
    summary.textContent = store.error || "Loading…";
    return;
  }
  const active = store.videos.filter((v) => v.status !== "posted");
  const late = active.filter(isLate).length;
  summary.textContent =
    `Hi ${me.name}. ${active.length} video${active.length === 1 ? "" : "s"} in progress` +
    (late ? ` · ⚠ ${late} overdue` : "") +
    (store.error ? ` (${store.error})` : "");

  renderTodo();
  renderBoard();
  renderDeadlines();
  renderCalendarTab();
  if (drawer) drawer.refresh();
}

function renderTodo() {
  const box = clear(document.getElementById("todo"));
  const mine = store.videos
    .filter((v) => WAITING_ON[v.status] === me.role)
    .sort((a, b) => (keyDate(a).date || "9999").localeCompare(keyDate(b).date || "9999"));
  if (!mine.length) {
    box.append(el("p", { class: "empty", text: "Nothing waiting on you. 🎉" }));
    return;
  }
  for (const v of mine) {
    const k = keyDate(v);
    box.append(
      el(
        "button",
        { class: `card todo-card s-${v.status}${isLate(v) ? " late" : ""}`, onclick: () => openDrawer(v.id) },
        el("div", { class: "todo-stage", text: `${STAGE[v.status].icon} ${STAGE[v.status].label}` }),
        el("div", { class: "card-title", text: v.title }),
        el("div", { class: "muted", text: TODO_TEXT[v.status] || "" }),
        k.date ? el("div", { class: `when${isLate(v) ? " late" : ""}`, text: `${k.what} ${relDate(k.date)}` }) : null,
      ),
    );
  }
}

function boardCard(v) {
  const k = keyDate(v);
  const comments = store.commentsFor(v.id).length;
  const card = el(
    "button",
    {
      class: `card board-card s-${v.status}${isLate(v) ? " late" : ""}`,
      draggable: "true",
      dataset: { id: v.id },
      onclick: () => openDrawer(v.id),
      ondragstart: (e) => {
        e.dataTransfer.setData("text/plain", v.id);
        e.dataTransfer.effectAllowed = "move";
        card.classList.add("dragging");
      },
      ondragend: () => card.classList.remove("dragging"),
    },
    el("div", { class: "card-title", text: v.title }),
    el(
      "div",
      { class: "meta" },
      v.format ? el("span", { class: "chip", text: v.format }) : null,
      k.date ? el("span", { class: `chip date${isLate(v) ? " late" : ""}`, text: `${k.what} ${fmtDate(k.date)}` }) : null,
    ),
    el(
      "div",
      { class: "card-foot" },
      WAITING_ON[v.status] ? el("span", { class: "muted", text: `Waiting on ${whoName(WAITING_ON[v.status])}` }) : null,
      el(
        "span",
        { class: "icons" },
        safeLink(v.raw_link) ? el("span", { title: "Has raw footage link", text: "🎞" }) : null,
        safeLink(v.final_link) ? el("span", { title: "Has final video link", text: "🎬" }) : null,
        comments ? el("span", { title: `${comments} message(s)`, text: `💬${comments}` }) : null,
      ),
    ),
  );
  return card;
}

function renderBoard() {
  const board = clear(document.getElementById("board"));
  for (const s of STAGES) {
    let list = store.videos.filter((v) => v.status === s.key);
    if (s.key === "posted") list.sort((a, b) => (b.posted_at || "").localeCompare(a.posted_at || ""));
    else list.sort((a, b) => (keyDate(a).date || "9999").localeCompare(keyDate(b).date || "9999"));
    const total = list.length;
    if (s.key === "posted" && !showAllPosted) list = list.slice(0, 8);

    const body = el("div", { class: "col-body" });
    if (!list.length) body.append(el("div", { class: "col-empty", text: "Empty" }));
    for (const v of list) body.append(boardCard(v));
    if (s.key === "posted" && total > 8) {
      body.append(
        el(
          "button",
          { class: "btn small ghost", onclick: () => { showAllPosted = !showAllPosted; renderBoard(); } },
          showAllPosted ? "Show fewer" : `Show all ${total}`,
        ),
      );
    }

    const col = el(
      "div",
      {
        class: `col s-${s.key}`,
        ondragover: (e) => {
          e.preventDefault();
          col.classList.add("drop");
        },
        ondragleave: () => col.classList.remove("drop"),
        ondrop: (e) => {
          e.preventDefault();
          col.classList.remove("drop");
          const id = e.dataTransfer.getData("text/plain");
          const v = store.byId(id);
          if (v && v.status !== s.key) moveTo(v, s.key);
        },
      },
      el("div", { class: "col-head" }, el("span", { text: `${s.icon} ${s.label}` }), el("span", { class: "count", text: total })),
      body,
    );
    board.append(col);
  }
}

function renderDeadlines() {
  const box = clear(document.getElementById("deadlines"));
  const rows = store.videos
    .filter((v) => v.status !== "posted" && v.status !== "idea")
    .sort((a, b) => (a.delivery_date || "9999").localeCompare(b.delivery_date || "9999"));
  if (!rows.length) {
    box.append(el("p", { class: "empty", text: "No videos in production yet." }));
    return;
  }
  const dateCell = (d, late) =>
    el("td", { class: late ? "late" : "" }, d ? el("span", { text: fmtDate(d) }) : el("span", { class: "muted", text: "—" }), d ? el("div", { class: "muted small", text: relDate(d) }) : null);

  const table = el(
    "table",
    { class: "table" },
    el("thead", {}, el("tr", {}, ["Video", "Stage", "Waiting on", "Shoot", "Edit due ↑", "Post"].map((h) => el("th", { text: h })))),
    el(
      "tbody",
      {},
      rows.map((v) =>
        el(
          "tr",
          { class: "clickable", onclick: () => openDrawer(v.id) },
          el("td", {}, el("button", { class: "linklike strong", text: v.title })),
          el("td", { text: `${STAGE[v.status].icon} ${STAGE[v.status].label}` }),
          el("td", { text: whoName(WAITING_ON[v.status]) }),
          dateCell(v.shoot_date, v.status === "needs_footage" && v.shoot_date && daysFromToday(v.shoot_date) < 0),
          dateCell(v.delivery_date, v.status === "in_edit" && v.delivery_date && daysFromToday(v.delivery_date) < 0),
          dateCell(v.publish_date, ["in_review", "ready"].includes(v.status) && v.publish_date && daysFromToday(v.publish_date) < 0),
        ),
      ),
    ),
  );
  box.append(el("div", { class: "table-wrap" }, table));
}

function renderCalendarTab() {
  const events = [];
  for (const v of store.videos) {
    const open = () => openDrawer(v.id);
    if (v.shoot_date && v.status !== "idea") events.push({ date: v.shoot_date, label: `🎥 ${v.title}`, kind: "k-shoot", onClick: open });
    if (v.delivery_date && v.status !== "idea") events.push({ date: v.delivery_date, label: `✂️ ${v.title}`, kind: "k-edit", onClick: open });
    if (v.publish_date) events.push({ date: v.publish_date, label: `📤 ${v.title}`, kind: "k-publish", onClick: open });
  }
  renderCalendar(document.getElementById("calendar"), events, calState);
}

// ---------------------------------------------------------------- moves

// Moving to Posted also records the day it actually went up.
function statusChange(to) {
  return to === "posted" ? { status: to, publish_date: todayStr() } : { status: to };
}

async function moveTo(v, to) {
  if (to === "in_review" && !safeLink(v.final_link)) {
    toast("Add the Final video link before sending it to Damien.", "error");
    openDrawer(v.id);
    return;
  }
  try {
    await api(`/api/videos/${v.id}`, { method: "PATCH", body: statusChange(to) });
    toast(`Moved to ${STAGE[to].label}`);
  } catch (e) {
    toast(e.message, "error");
  }
  await store.refresh();
}

async function newVideo() {
  const title = await confirmDialog({
    title: "New video",
    message: "Give it a working title. You can fill in everything else next.",
    confirmLabel: "Create",
    input: { placeholder: "e.g. Door-knocking in the rain", required: "Please give it a title." },
  });
  if (!title) return;
  try {
    const { video } = await api("/api/videos", { method: "POST", body: { title } });
    await store.refresh();
    openDrawer(video.id);
  } catch (e) {
    toast(e.message, "error");
  }
}

// ---------------------------------------------------------------- drawer

function openDrawer(id) {
  if (drawer) drawer.dlg.close();
  const v0 = store.byId(id);
  if (!v0) return;

  const status = el("span", { class: "save-status", "aria-live": "polite" });
  const pending = new Map(); // field -> timer
  const fields = {};

  const setStatus = (t, cls = "") => {
    status.textContent = t;
    status.className = `save-status ${cls}`;
  };

  async function save(field, value) {
    setStatus("Saving…");
    const body = field === "status" ? statusChange(value) : { [field]: value };
    try {
      await api(`/api/videos/${id}`, { method: "PATCH", body });
      setStatus("Saved ✓", "ok");
      store.refresh();
    } catch (e) {
      setStatus("Not saved", "error");
      toast(e.message, "error");
    }
  }

  function flush() {
    // Saving happens when leaving a box, so leave the current one first.
    if (dlg.contains(document.activeElement)) document.activeElement.blur();
    for (const [field, timer] of pending) {
      clearTimeout(timer);
      save(field, fields[field].value);
    }
    pending.clear();
  }

  // Text: save shortly after typing stops, and when leaving the field.
  function textField(field, label, opts = {}) {
    const input = opts.multiline
      ? el("textarea", { class: "input", rows: opts.rows || 3, placeholder: opts.placeholder || "" })
      : el("input", { class: "input", type: opts.type || "text", placeholder: opts.placeholder || "", maxlength: opts.max || null });
    input.value = v0[field] || "";
    input._last = input.value;
    const queue = () => {
      clearTimeout(pending.get(field));
      pending.set(
        field,
        setTimeout(() => {
          pending.delete(field);
          if (input.value !== input._last) {
            input._last = input.value;
            save(field, input.value);
          }
        }, 900),
      );
    };
    if (opts.type !== "url") input.addEventListener("input", queue);
    input.addEventListener("blur", () => {
      // People often paste links without https:// — add it for them.
      if (opts.type === "url") {
        const t = input.value.trim();
        if (t && !/^[a-z][a-z0-9+.-]*:/i.test(t)) input.value = `https://${t}`;
        else if (t !== input.value) input.value = t;
        input.dispatchEvent(new Event("synced"));
      }
      if (pending.has(field)) {
        clearTimeout(pending.get(field));
        pending.delete(field);
      }
      if (input.value !== input._last) {
        if (field === "title" && !input.value.trim()) {
          input.value = input._last;
          toast("The title can't be empty.", "error");
          return;
        }
        input._last = input.value;
        save(field, input.value);
      }
    });
    fields[field] = input;
    return el("label", { class: opts.cls || "" }, label, input);
  }

  function dateField(field, label) {
    const input = el("input", { class: "input", type: "date" });
    input.value = v0[field] || "";
    input.addEventListener("change", () => save(field, input.value || null));
    fields[field] = input;
    return el("label", {}, label, input);
  }

  function linkField(field, label, placeholder) {
    const wrap = el("div", { class: "link-row" });
    const lbl = textField(field, label, { type: "url", placeholder });
    const openBtn = el("span", { class: "link-open" });
    const update = () => {
      clear(openBtn);
      const a = linkButton(fields[field].value.trim(), "Open ↗", "btn small");
      if (a) openBtn.append(a);
    };
    fields[field].addEventListener("input", update);
    fields[field].addEventListener("synced", update);
    update();
    wrap.append(lbl, openBtn);
    return wrap;
  }

  const format = el("select", { class: "input" }, el("option", { value: "" }, "—"), FORMATS.map((f) => el("option", { value: f }, f)));
  format.value = v0.format || "";
  format.addEventListener("change", () => save("format", format.value || null));

  const stage = el("select", { class: "input" }, STAGES.map((s) => el("option", { value: s.key }, `${s.icon} ${s.label}`)));
  stage.value = v0.status;
  stage.addEventListener("change", async () => {
    flush();
    const v = store.byId(id) || v0;
    if (stage.value === "in_review" && !safeLink(fields.final_link.value.trim())) {
      toast("Add the Final video link before sending it to Damien.", "error");
      stage.value = v.status;
      return;
    }
    await save("status", stage.value);
  });

  const nextBox = el("div", { class: "next-box" });
  const who = el("p", { class: "muted" });
  const commentsBox = el("div", { class: "comments" });
  const commentInput = el("textarea", { class: "input", rows: 2, placeholder: "Write a message… (Damien can see these)" });
  const commentBtn = el("button", { class: "btn", type: "button" }, "Send");
  commentBtn.addEventListener("click", async () => {
    const body = commentInput.value.trim();
    if (!body) return;
    commentBtn.disabled = true;
    try {
      await api(`/api/videos/${id}/comments`, { method: "POST", body: { body } });
      commentInput.value = "";
      await store.refresh();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      commentBtn.disabled = false;
    }
  });

  const deleteBtn =
    me.role === "editor"
      ? el(
          "button",
          {
            class: "btn ghost danger-text",
            type: "button",
            onclick: async () => {
              const v = store.byId(id) || v0;
              const ok = await confirmDialog({
                title: "Delete this video?",
                message: `“${v.title}” and its messages will be permanently deleted. This can't be undone.`,
                confirmLabel: "Delete",
                danger: true,
              });
              if (!ok) return;
              try {
                await api(`/api/videos/${id}`, { method: "DELETE" });
                pending.clear();
                dlg.close();
                toast("Deleted.");
                store.refresh();
              } catch (e) {
                toast(e.message, "error");
              }
            },
          },
          "Delete video",
        )
      : null;

  const dlg = el(
    "dialog",
    { class: "drawer", "aria-label": "Video details" },
    el(
      "div",
      { class: "drawer-head" },
      el("button", { class: "btn small ghost", type: "button", onclick: () => dlg.close(), "aria-label": "Close" }, "✕ Close"),
      status,
    ),
    el(
      "div",
      { class: "drawer-body" },
      textField("title", "Title", { max: 200, cls: "title-field" }),
      who,
      nextBox,
      el("div", { class: "grid2" }, el("label", {}, "Stage", stage), el("label", {}, "Format", format)),
      el("h4", { text: "🔗 Links" }),
      linkField("raw_link", "Raw footage link", "Paste the Google Drive / Dropbox folder link"),
      linkField("final_link", "Final video link", "Paste the link to the finished video"),
      el("h4", { text: "📅 Dates" }),
      el("div", { class: "grid3" }, dateField("shoot_date", "Shoot"), dateField("delivery_date", "Edit due"), dateField("publish_date", "Post")),
      el("h4", { text: "📝 Content" }),
      textField("hook", "Hook / text on screen", { multiline: true }),
      textField("shot_list", "Shot list / filming notes", { multiline: true, rows: 4 }),
      textField("caption", "Caption (Damien copies this)", { multiline: true, rows: 4 }),
      textField("editor_notes", "Editor notes", { multiline: true }),
      el("h4", { text: "💬 Messages" }),
      commentsBox,
      el("div", { class: "comment-new" }, commentInput, commentBtn),
      deleteBtn ? el("div", { class: "drawer-foot" }, deleteBtn) : null,
    ),
  );

  function refresh() {
    const v = store.byId(id);
    if (!v) {
      setStatus("This video was deleted.", "error");
      return;
    }
    if (document.activeElement !== stage) stage.value = v.status;
    if (document.activeElement !== format) format.value = v.format || "";
    // Pick up changes saved elsewhere, except in the box being typed in.
    for (const [f, input] of Object.entries(fields)) {
      if (document.activeElement === input || pending.has(f)) continue;
      const val = v[f] || "";
      if (input.value !== val) {
        input.value = val;
        if ("_last" in input) input._last = val;
        input.dispatchEvent(new Event("synced"));
      }
    }
    who.textContent = WAITING_ON[v.status]
      ? `${STAGE[v.status].icon} ${STAGE[v.status].label} · waiting on ${whoName(WAITING_ON[v.status])}`
      : "📤 Posted";

    clear(nextBox);
    const n = NEXT[v.status];
    const myTurn = me.role === "editor" || WAITING_ON[v.status] === me.role;
    if (!myTurn && WAITING_ON[v.status]) {
      nextBox.append(el("p", { class: "muted", text: `Now with ${whoName(WAITING_ON[v.status])}. Nothing more for you to do here.` }));
    }
    if (n && myTurn && (!n.editorOnly || me.role === "editor")) {
      const btn = el("button", { class: n.secondary ? "btn small ghost" : "btn primary big", type: "button" }, n.label);
      btn.addEventListener("click", async () => {
        flush();
        if (n.need && !safeLink(fields[n.need].value.trim())) {
          toast(n.needMsg, "error");
          fields[n.need].focus();
          return;
        }
        btn.disabled = true;
        await save("status", n.to);
      });
      nextBox.append(btn);
      if (v.status === "in_edit") {
        nextBox.append(
          el(
            "button",
            {
              class: "btn small ghost",
              type: "button",
              onclick: async () => {
                flush();
                if (!safeLink(fields.final_link.value.trim())) {
                  toast("Paste the Final video link first.", "error");
                  fields.final_link.focus();
                  return;
                }
                await save("status", "ready");
              },
            },
            "or skip review → Ready to post",
          ),
        );
      }
      if (n.hint && v.status === "idea") nextBox.append(el("p", { class: "muted small", text: n.hint }));
    }

    clear(commentsBox);
    const cs = store.commentsFor(id);
    if (!cs.length) commentsBox.append(el("p", { class: "muted", text: "No messages yet." }));
    for (const c of cs) {
      commentsBox.append(
        el("div", { class: `comment r-${c.role}` }, el("strong", { text: c.author }), el("span", { class: "muted", text: ` · ${timeAgo(c.created_at)}` }), el("div", { class: "pre", text: c.body })),
      );
    }
  }

  dlg.addEventListener("close", () => {
    flush();
    dlg.remove();
    if (drawer && drawer.dlg === dlg) drawer = null;
  });
  // Click on the dark backdrop closes it.
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });

  document.body.append(dlg);
  drawer = { id, dlg, refresh };
  refresh();
  dlg.showModal();
  fields.title.blur();
}
