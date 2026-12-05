import {
  STAGE,
  el,
  clear,
  icon,
  linkButton,
  toast,
  api,
  createStore,
  fmtDate,
  relDate,
  timeAgo,
  daysFromToday,
  renderCalendar,
  renderPills,
  statCard,
  formatPills,
  copyText,
  devBar,
  confirmDialog,
  todayStr,
} from "/shared.js";

let me;
const calState = { month: new Date(new Date().getFullYear(), new Date().getMonth(), 1) };
const busy = new Set(); // video ids with a request in flight
const openDetails = new Set(); // keeps "See the caption" open across refreshes
const TABS = ["approve", "ready", "ideas", "calendar", "posted"];
let tab = null;
const store = createStore(render);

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
  document.getElementById("hello").textContent = `Hi ${me.names.client}`;
  const add = document.getElementById("add-idea");
  add.append(icon("plus"), "Add an idea");
  add.addEventListener("click", () => ideaDialog());
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (TABS.includes(h)) {
      tab = h;
      render();
    }
  });
  if (TABS.includes(location.hash.slice(1))) tab = location.hash.slice(1);
  store.refresh();
}

function byPublish(a, b) {
  return (a.publish_date || "9999").localeCompare(b.publish_date || "9999");
}

function render() {
  const summary = document.getElementById("summary");
  if (!store.loaded) {
    summary.textContent = store.error || "Loading…";
    return;
  }
  const v = store.videos;
  const review = v.filter((x) => x.status === "in_review").sort(byPublish);
  const ready = v.filter((x) => x.status === "ready").sort(byPublish);
  const ideas = v.filter((x) => x.status === "idea");
  const works = v.filter((x) => x.status === "needs_footage" || x.status === "in_edit").sort(byPublish);
  const posted = v.filter((x) => x.status === "posted").sort((a, b) => (b.publish_date || "").localeCompare(a.publish_date || ""));

  // Open on whatever needs him, the first time.
  if (!tab) tab = review.length ? "approve" : ready.length ? "ready" : "ideas";

  const parts = [];
  if (review.length) parts.push(`${review.length} video${review.length > 1 ? "s" : ""} to approve`);
  if (ready.length) parts.push(`${ready.length} ready to post`);
  summary.textContent = parts.length ? `You have ${parts.join(" and ")}.` : "You're all caught up.";
  if (store.error) summary.textContent += ` (${store.error})`;

  renderStats(review, ready, v, posted);
  renderPills(
    document.getElementById("tabs"),
    [
      { key: "approve", label: "To approve", count: review.length },
      { key: "ready", label: "Ready to post", count: ready.length },
      { key: "ideas", label: "Ideas", count: ideas.length },
      { key: "calendar", label: "Calendar" },
      { key: "posted", label: "Posted" },
    ],
    tab,
    (k) => {
      tab = k;
      history.replaceState(null, "", `#${k}`);
      render();
      document.getElementById("tabs").scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
  );
  for (const t of TABS) document.getElementById(`panel-${t}`).hidden = t !== tab;

  fill("approve", review, approveCard, "Nothing waiting for your approval right now.");
  fill("ready", ready, readyCard, "Nothing ready to post yet. Ben will let you know.");
  fill("ideas", ideas, ideaCard, "No ideas yet. Tap “Add an idea” to drop one in.");
  fill("works", works, worksCard, "Nothing being filmed or edited right now.");
  fill("posted", posted.slice(0, 40), postedCard, "Nothing posted yet.");

  const events = v
    .filter((x) => x.publish_date && x.status !== "idea")
    .map((x) => ({
      date: x.publish_date,
      label: x.title,
      kind: `k-${x.status}`,
      fill: x.status === "posted",
      onClick: () => jumpTo(x),
    }));
  renderCalendar(document.getElementById("calendar"), events, calState, {
    footer: (ym, list) => {
      const n = list.filter((e) => e.fill).length;
      const planned = list.length - n;
      const month = calState.month.toLocaleDateString(undefined, { month: "long" });
      return `${n} posted in ${month}${planned ? `, ${planned} planned` : ""}. Blue days have a post.`;
    },
  });
}

function renderStats(review, ready, all, posted) {
  const box = clear(document.getElementById("stats"));
  const today = todayStr();
  const next = all
    .filter((x) => x.publish_date && x.publish_date >= today && x.status !== "posted" && x.status !== "idea")
    .sort(byPublish)[0];
  const month = today.slice(0, 7);
  const monthName = new Date().toLocaleDateString(undefined, { month: "long" });
  const postedThisMonth = posted.filter((x) => (x.publish_date || "").startsWith(month)).length;
  box.append(
    statCard({ iconName: "eye", label: "To approve", value: String(review.length), note: review.length ? "Waiting on you" : "Nothing waiting" }),
    statCard({ iconName: "check", label: "Ready to post", value: String(ready.length), note: ready.length ? "Download, caption, post" : "None yet" }),
    statCard({
      iconName: "calendar",
      label: "Next post",
      value: next ? cap(relDate(next.publish_date)) : "—",
      note: next ? next.title : "Nothing scheduled",
    }),
    statCard({ iconName: "trend", label: "This month", value: String(postedThisMonth), note: `Posts in ${monthName}` }),
  );
  if (next) box.children[2].querySelector(".stat-value").classList.add("small-value");
}

function cap(t) {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function fill(id, list, make, empty) {
  const box = clear(document.getElementById(id));
  if (!list.length) box.append(el("p", { class: "empty", text: empty }));
  for (const v of list) box.append(make(v));
}

function jumpTo(v) {
  const t = v.status === "in_review" ? "approve" : v.status === "ready" ? "ready" : v.status === "posted" ? "posted" : "ideas";
  tab = t;
  history.replaceState(null, "", `#${t}`);
  render();
  requestAnimationFrame(() => {
    const card = document.querySelector(`#panel-${t} [data-id="${CSS.escape(v.id)}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.add("flash");
    setTimeout(() => card.classList.remove("flash"), 1500);
  });
}

// ---------------------------------------------------------------- cards

function cardTop(v, label) {
  return el(
    "div",
    { class: "card-top" },
    el("span", { class: "eyebrow" }, el("span", { class: "bar" }), label || v.format || STAGE[v.status].client),
    v.publish_date && v.status !== "idea"
      ? el("span", { class: `chip ${daysFromToday(v.publish_date) < 0 && v.status !== "posted" ? "late" : "blue"}` }, icon("calendar", 14), `${relDate(v.publish_date)}`)
      : null,
  );
}

function cardShell(v, ...children) {
  return el(
    "article",
    { class: `card s-${v.status}`, dataset: { id: v.id } },
    cardTop(v),
    el("h3", { class: "card-title", text: v.title }),
    v.hook && v.hook.trim() ? el("p", { class: "quote", text: v.hook.trim() }) : null,
    ...children,
  );
}

function textBlock(label, text) {
  if (!text || !text.trim()) return null;
  return el("div", { class: "text-block" }, el("div", { class: "label", text: label }), el("div", { class: "pre", text }));
}

function commentsBlock(v) {
  const cs = store.commentsFor(v.id);
  if (!cs.length) return null;
  return el(
    "div",
    { class: "comments" },
    el("div", { class: "label", text: "Messages" }),
    cs.slice(-3).map((c) =>
      el(
        "div",
        { class: `comment r-${c.role}` },
        el("strong", { text: c.author }),
        el("span", { class: "muted", text: ` · ${timeAgo(c.created_at)}` }),
        el("div", { class: "pre", text: c.body }),
      ),
    ),
  );
}

function approveCard(v) {
  return cardShell(
    v,
    linkButton(v.final_link, "Watch the video", "btn big", "play") ||
      el("p", { class: "warn", text: "The video link hasn't been added yet. Ben will add it soon." }),
    el(
      "details",
      {
        class: "more",
        open: openDetails.has(v.id),
        ontoggle: (e) => (e.target.open ? openDetails.add(v.id) : openDetails.delete(v.id)),
      },
      el("summary", { text: "See the caption" }),
      textBlock("Caption", v.caption) || el("p", { class: "muted", text: "No caption added yet." }),
    ),
    commentsBlock(v),
    el(
      "div",
      { class: "actions" },
      actionButton(v, [icon("check"), "Approve"], "btn primary big", () => doAction(v, "approve", null, "Approved! It's now in Ready to post.")),
      actionButton(v, [icon("pencil"), "Ask for changes"], "btn big", async () => {
        const note = await confirmDialog({
          title: "What should Ben change?",
          message: "Be as specific as you like. Timestamps help, like “0:12 cut the pause”.",
          confirmLabel: "Send to Ben",
          input: { placeholder: "e.g. Make the hook text bigger, and cut the part at 0:20.", required: "Please say what you'd like changed." },
        });
        if (note) await doAction(v, "request_changes", note, "Sent! Ben will make the changes.");
      }),
    ),
  );
}

function readyCard(v) {
  const caption = (v.caption || "").trim();
  return cardShell(
    v,
    textBlock("Caption", caption) || el("p", { class: "muted", text: "No caption added." }),
    commentsBlock(v),
    el(
      "div",
      { class: "actions" },
      linkButton(v.final_link, "Get the video", "btn big", "download") || el("span", { class: "warn", text: "Video link missing. Ask Ben." }),
      caption
        ? el(
            "button",
            {
              class: "btn big",
              onclick: async () => toast((await copyText(caption)) ? "Caption copied" : "Couldn't copy. Select the text and copy it instead.", "ok"),
            },
            icon("copy"),
            "Copy caption",
          )
        : null,
      actionButton(v, [icon("send"), "I posted it"], "btn primary big", async () => {
        const ok = await confirmDialog({
          title: "Mark as posted?",
          message: `“${v.title}” will move to Posted, dated today.`,
          confirmLabel: "Yes, I posted it",
        });
        if (ok) await doAction(v, "mark_posted", null, "Nice! Marked as posted.");
      }),
    ),
  );
}

function ideaCard(v) {
  const mine = v.created_by === "client";
  return el(
    "article",
    { class: "card s-idea", dataset: { id: v.id } },
    el(
      "div",
      { class: "card-top" },
      el("span", { class: "eyebrow" }, el("span", { class: "bar" }), v.format || "Idea"),
      el(
        "span",
        { class: "icons" },
        el("button", { class: "icon-btn", title: "Edit", "aria-label": `Edit ${v.title}`, onclick: () => ideaDialog(v) }, icon("pencil")),
        mine
          ? el(
              "button",
              {
                class: "icon-btn",
                title: "Remove",
                "aria-label": `Remove ${v.title}`,
                onclick: async () => {
                  const ok = await confirmDialog({ title: "Remove this idea?", message: `“${v.title}” will be deleted.`, confirmLabel: "Remove", danger: true });
                  if (ok) await run(v, () => api(`/api/videos/${v.id}`, { method: "DELETE" }), "Idea removed.");
                },
              },
              icon("trash"),
            )
          : null,
      ),
    ),
    el("h3", { class: "card-title", text: v.title }),
    v.hook && v.hook.trim() ? el("p", { class: "quote", text: v.hook.trim() }) : null,
    v.shot_list && v.shot_list.trim() ? el("p", { class: "muted pre", text: v.shot_list.trim() }) : null,
    commentsBlock(v),
    el("div", { class: "muted small", text: `Added ${timeAgo(v.created_at)}${mine ? "" : ` by ${me.names.editor}`}` }),
  );
}

function worksCard(v) {
  return el(
    "article",
    { class: `card row-card s-${v.status}`, dataset: { id: v.id } },
    el("div", {}, el("span", { class: "eyebrow" }, el("span", { class: "bar" }), STAGE[v.status].client), el("h3", { class: "card-title", text: v.title })),
    v.publish_date ? el("span", { class: "chip blue" }, icon("calendar", 14), fmtDate(v.publish_date)) : null,
  );
}

function postedCard(v) {
  return el(
    "article",
    { class: "card row-card s-posted", dataset: { id: v.id } },
    el(
      "div",
      {},
      el("span", { class: "eyebrow" }, el("span", { class: "bar" }), v.publish_date ? `Posted ${fmtDate(v.publish_date)}` : "Posted"),
      el("h3", { class: "card-title", text: v.title }),
    ),
    linkButton(v.final_link, "View", "btn small", "external"),
  );
}

// ---------------------------------------------------------------- actions

function actionButton(v, content, cls, onClick) {
  return el("button", { class: cls, disabled: busy.has(v.id), onclick: onClick }, content);
}

async function run(v, fn, success) {
  if (busy.has(v.id)) return;
  busy.add(v.id);
  render();
  try {
    await fn();
    toast(success);
  } catch (e) {
    toast(e.message, "error");
  } finally {
    busy.delete(v.id);
    await store.refresh();
  }
}

function doAction(v, action, comment, success) {
  return run(v, () => api(`/api/videos/${v.id}/actions`, { method: "POST", body: { action, comment, date: todayStr() } }), success);
}

function ideaDialog(existing) {
  const title = el("input", { class: "input", type: "text", maxlength: 200, placeholder: "e.g. Door-knocking in the rain" });
  const hook = el("input", { class: "input", type: "text", placeholder: "The first line that stops the scroll" });
  const notes = el("textarea", { class: "input", rows: 3, placeholder: "Talking points, shots, or ideas to try" });
  const format = formatPills(existing ? existing.format : null, () => {});
  const err = el("p", { class: "form-error", hidden: true });
  if (existing) {
    title.value = existing.title;
    hook.value = existing.hook || "";
    notes.value = existing.shot_list || "";
  }
  const save = el("button", { class: "btn primary", type: "submit", value: "save" }, existing ? "Save idea" : "Add idea");

  const dlg = el(
    "dialog",
    { class: "dialog" },
    el(
      "form",
      { method: "dialog" },
      el(
        "div",
        { class: "dialog-head" },
        el("h2", { text: existing ? "Edit idea" : "New idea" }),
        el("button", { class: "round ghost", type: "submit", value: "cancel", "aria-label": "Close" }, icon("x")),
      ),
      el("p", { class: "dialog-sub", text: "Only the idea is needed. Add more if you like." }),
      el("label", {}, el("span", { class: "field-label", text: "Idea" }), title),
      el("div", { class: "field" }, el("span", { class: "field-label" }, "Format ", el("span", { class: "field-hint", text: "(optional)" })), format),
      el("label", {}, el("span", { class: "field-label" }, "Hook ", el("span", { class: "field-hint", text: "(optional)" })), hook),
      el("label", {}, el("span", { class: "field-label" }, "Notes ", el("span", { class: "field-hint", text: "(optional)" })), notes),
      err,
      el("div", { class: "dialog-actions" }, el("button", { class: "btn text", type: "submit", value: "cancel" }, "Cancel"), save),
    ),
  );

  dlg.querySelector("form").addEventListener("submit", async (e) => {
    if (!e.submitter || e.submitter.value !== "save") return; // Cancel / X closes the dialog.
    e.preventDefault();
    if (!title.value.trim()) {
      err.textContent = "Please write the idea first.";
      err.hidden = false;
      title.focus();
      return;
    }
    save.disabled = true;
    const body = { title: title.value, format: format.getValue(), hook: hook.value, shot_list: notes.value };
    try {
      if (existing) await api(`/api/videos/${existing.id}`, { method: "PATCH", body });
      else await api("/api/videos", { method: "POST", body });
      dlg.close();
      toast(existing ? "Idea saved" : "Idea added! Ben will see it.");
      tab = "ideas";
      store.refresh();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      save.disabled = false;
    }
  });
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  title.focus();
}
