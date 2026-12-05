import {
  STAGE,
  FORMATS,
  el,
  clear,
  linkButton,
  toast,
  api,
  createStore,
  fmtDate,
  relDate,
  timeAgo,
  renderCalendar,
  copyText,
  devBar,
  confirmDialog,
  todayStr,
} from "/shared.js";

let me;
const calState = { month: new Date(new Date().getFullYear(), new Date().getMonth(), 1) };
const busy = new Set(); // video ids with a request in flight
const openDetails = new Set(); // keeps "See the caption" open across refreshes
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
  document.getElementById("hello").textContent = `Hi ${me.names.client} 👋`;
  document.getElementById("add-idea").addEventListener("click", () => ideaDialog());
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
  const posted = v
    .filter((x) => x.status === "posted")
    .sort((a, b) => (b.posted_at || "").localeCompare(a.posted_at || ""));

  const parts = [];
  if (review.length) parts.push(`${review.length} to approve`);
  if (ready.length) parts.push(`${ready.length} ready to post`);
  summary.textContent = parts.length ? `You have ${parts.join(" and ")}.` : "You're all caught up. 🎉";
  if (store.error) summary.textContent += ` (${store.error})`;

  fill("approve", review, approveCard, "Nothing waiting for your approval right now.");
  fill("ready", ready, readyCard, "Nothing ready to post yet.");
  fill("ideas", ideas, ideaCard, "No ideas yet. Tap “+ Add an idea” to drop one in.");
  fill("works", works, worksCard, "Nothing being filmed or edited right now.");
  fill("posted", posted.slice(0, 30), postedCard, "Nothing posted yet.");

  const events = v
    .filter((x) => x.publish_date && x.status !== "idea")
    .map((x) => ({
      date: x.publish_date,
      label: `${STAGE[x.status].icon} ${x.title}`,
      kind: `k-${x.status}`,
      onClick: () => scrollToCard(x.id),
    }));
  renderCalendar(document.getElementById("calendar"), events, calState);
}

function fill(id, list, make, empty) {
  const box = clear(document.getElementById(id));
  if (!list.length) box.append(el("p", { class: "empty", text: empty }));
  for (const v of list) box.append(make(v));
}

function scrollToCard(id) {
  const card = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("flash");
  setTimeout(() => card.classList.remove("flash"), 1500);
}

// ---------------------------------------------------------------- cards

function cardShell(v, ...children) {
  return el(
    "article",
    { class: `card s-${v.status}`, dataset: { id: v.id } },
    el("h3", { class: "card-title", text: v.title }),
    el(
      "div",
      { class: "meta" },
      v.format ? el("span", { class: "chip", text: v.format }) : null,
      v.publish_date
        ? el("span", { class: "chip date", text: `Post ${relDate(v.publish_date)} · ${fmtDate(v.publish_date)}` })
        : null,
    ),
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
  const recent = cs.slice(-3);
  return el(
    "div",
    { class: "comments" },
    el("div", { class: "label", text: "Messages" }),
    recent.map((c) =>
      el("div", { class: "comment" }, el("strong", { text: c.author }), el("span", { class: "muted", text: ` · ${timeAgo(c.created_at)}` }), el("div", { class: "pre", text: c.body })),
    ),
  );
}

function approveCard(v) {
  const watch = linkButton(v.final_link, "▶ Watch the video", "btn big");
  return cardShell(
    v,
    watch || el("p", { class: "warn", text: "The video link hasn't been added yet. Ben will add it soon." }),
    el(
      "details",
      {
        class: "more",
        open: openDetails.has(v.id),
        ontoggle: (e) => (e.target.open ? openDetails.add(v.id) : openDetails.delete(v.id)),
      },
      el("summary", { text: "See the caption & hook" }),
      textBlock("Hook / text on screen", v.hook),
      textBlock("Caption", v.caption),
      !v.hook && !v.caption ? el("p", { class: "muted", text: "No caption or hook added yet." }) : null,
    ),
    commentsBlock(v),
    el(
      "div",
      { class: "actions" },
      actionButton(v, "✅ Approve", "btn primary big", () => doAction(v, "approve", null, "Approved! It's now in Ready to post.")),
      actionButton(v, "✏️ Ask for changes", "btn big", async () => {
        const note = await confirmDialog({
          title: "What should Ben change?",
          message: "Be as specific as you like. Timestamps help (e.g. “0:12 cut the pause”).",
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
    textBlock("Hook / text on screen", v.hook),
    commentsBlock(v),
    el(
      "div",
      { class: "actions" },
      linkButton(v.final_link, "⬇ Get the video", "btn big") ||
        el("span", { class: "warn", text: "Video link missing. Ask Ben." }),
      caption
        ? el(
            "button",
            {
              class: "btn big",
              onclick: async () => toast((await copyText(caption)) ? "Caption copied ✓" : "Couldn't copy. Select the text and copy it instead.", "ok"),
            },
            "📋 Copy caption",
          )
        : null,
      actionButton(v, "✔ I posted it", "btn primary big", async () => {
        const ok = await confirmDialog({
          title: "Mark as posted?",
          message: `“${v.title}” will move to Already posted.`,
          confirmLabel: "Yes, I posted it",
        });
        if (ok) await doAction(v, "mark_posted", null, "Nice! Marked as posted. 🎉");
      }),
    ),
  );
}

function ideaCard(v) {
  const mine = v.created_by === "client";
  return el(
    "article",
    { class: `card s-idea`, dataset: { id: v.id } },
    el("h3", { class: "card-title", text: v.title }),
    el("div", { class: "meta" }, v.format ? el("span", { class: "chip", text: v.format }) : null, el("span", { class: "muted", text: `Added ${timeAgo(v.created_at)}` })),
    textBlock("Hook / text on screen", v.hook),
    textBlock("Notes", v.shot_list),
    commentsBlock(v),
    el(
      "div",
      { class: "actions" },
      el("button", { class: "btn", onclick: () => ideaDialog(v) }, "Edit"),
      mine
        ? actionButton(v, "Remove", "btn ghost", async () => {
            const ok = await confirmDialog({ title: "Remove this idea?", message: `“${v.title}” will be deleted.`, confirmLabel: "Remove", danger: true });
            if (!ok) return;
            await run(v, () => api(`/api/videos/${v.id}`, { method: "DELETE" }), "Idea removed.");
          })
        : null,
    ),
  );
}

function worksCard(v) {
  return el(
    "article",
    { class: `card row s-${v.status}`, dataset: { id: v.id } },
    el("div", {}, el("h3", { class: "card-title", text: v.title }), el("div", { class: "muted", text: `${STAGE[v.status].icon} ${STAGE[v.status].client}` })),
    v.publish_date ? el("div", { class: "chip date", text: `Post ${fmtDate(v.publish_date)}` }) : null,
  );
}

function postedCard(v) {
  return el(
    "article",
    { class: "card row s-posted", dataset: { id: v.id } },
    el("div", {}, el("h3", { class: "card-title", text: v.title }), el("div", { class: "muted", text: v.publish_date ? `Posted ${fmtDate(v.publish_date)}` : "Posted" })),
    linkButton(v.final_link, "View", "btn small"),
  );
}

// ---------------------------------------------------------------- actions

function actionButton(v, label, cls, onClick) {
  return el("button", { class: cls, disabled: busy.has(v.id), onclick: onClick }, label);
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
  return run(
    v,
    () => api(`/api/videos/${v.id}/actions`, { method: "POST", body: { action, comment, date: todayStr() } }),
    success,
  );
}

function ideaDialog(existing) {
  const title = el("input", { class: "input", type: "text", maxlength: 200, required: true, placeholder: "e.g. Door-knocking in the rain" });
  const format = el("select", { class: "input" }, el("option", { value: "" }, "Not sure"), FORMATS.map((f) => el("option", { value: f }, f)));
  const hook = el("textarea", { class: "input", rows: 3, placeholder: "The first line people see or hear" });
  const notes = el("textarea", { class: "input", rows: 3, placeholder: "Anything Ben or the videographer should know" });
  const err = el("p", { class: "form-error", hidden: true });
  if (existing) {
    title.value = existing.title;
    format.value = existing.format || "";
    hook.value = existing.hook || "";
    notes.value = existing.shot_list || "";
  }
  const save = el("button", { class: "btn primary", type: "submit", value: "save" }, existing ? "Save changes" : "Add idea");

  const dlg = el(
    "dialog",
    { class: "dialog" },
    el(
      "form",
      { method: "dialog" },
      el("h2", { text: existing ? "Edit idea" : "New video idea" }),
      el("label", {}, el("span", {}, "What's the idea?"), title),
      el("label", {}, el("span", {}, "Type of video ", el("span", { class: "field-hint", text: "(optional)" })), format),
      el("label", {}, el("span", {}, "Hook / text on screen ", el("span", { class: "field-hint", text: "(optional)" })), hook),
      el("label", {}, el("span", {}, "Notes ", el("span", { class: "field-hint", text: "(optional)" })), notes),
      err,
      el("div", { class: "dialog-actions" }, el("button", { class: "btn ghost", type: "submit", value: "cancel" }, "Cancel"), save),
    ),
  );

  dlg.querySelector("form").addEventListener("submit", async (e) => {
    if (!e.submitter || e.submitter.value !== "save") return; // Cancel closes the dialog.
    e.preventDefault();
    if (!title.value.trim()) {
      err.textContent = "Please write the idea first.";
      err.hidden = false;
      title.focus();
      return;
    }
    save.disabled = true;
    const body = { title: title.value, format: format.value || null, hook: hook.value, shot_list: notes.value };
    try {
      if (existing) await api(`/api/videos/${existing.id}`, { method: "PATCH", body });
      else await api("/api/videos", { method: "POST", body });
      dlg.close();
      toast(existing ? "Idea saved ✓" : "Idea added! Ben will see it. 💡");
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
