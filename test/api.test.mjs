// End-to-end checks of the API rules against the LOCAL dev server.
// Run `npm run dev` in one terminal, then `npm test` in another.
// (Changes the local test database; run `npm run db:seed:local` afterwards.)
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://127.0.0.1:8787";

function as(role) {
  return async (path, { method = "GET", body } = {}) => {
    const res = await fetch(BASE + path, {
      method,
      headers: { Cookie: `dev_role=${role}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    let data = null;
    try {
      data = await res.json();
    } catch {}
    return { status: res.status, data, headers: res.headers };
  };
}
const editor = as("editor");
const client = as("client");
const camera = as("videographer");

async function newVideo(fields) {
  const r = await editor("/api/videos", { method: "POST", body: { title: "Test video", ...fields } });
  assert.equal(r.status, 201);
  return r.data.video;
}

test("pages send each person to the right place", async () => {
  assert.equal((await client("/")).headers.get("location"), "/client");
  assert.equal((await camera("/")).headers.get("location"), "/production");
  assert.equal((await client("/production")).headers.get("location"), "/client");
  assert.equal((await camera("/client")).headers.get("location"), "/production");
  assert.equal((await editor("/client")).status, 200);
});

test("Damien can add an idea, but only an idea", async () => {
  const r = await client("/api/videos", {
    method: "POST",
    body: { title: "  My idea  ", status: "ready", final_link: "https://x.com/v", caption: "nope" },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.video.status, "idea");
  assert.equal(r.data.video.title, "My idea");
  assert.equal(r.data.video.final_link, null);
  assert.equal(r.data.video.caption, "");
  assert.equal(r.data.video.created_by, "client");
});

test("Damien can edit and remove his own idea, not production videos", async () => {
  const idea = (await client("/api/videos", { method: "POST", body: { title: "Edit me" } })).data.video;
  assert.equal((await client(`/api/videos/${idea.id}`, { method: "PATCH", body: { hook: "New hook" } })).status, 200);
  assert.equal((await client(`/api/videos/${idea.id}`, { method: "PATCH", body: { status: "ready" } })).status, 403);
  assert.equal((await client(`/api/videos/${idea.id}`, { method: "DELETE" })).status, 200);

  const v = await newVideo({ status: "in_edit" });
  assert.equal((await client(`/api/videos/${v.id}`, { method: "PATCH", body: { title: "Hacked" } })).status, 403);
  assert.equal((await client(`/api/videos/${v.id}`, { method: "DELETE" })).status, 403);
});

test("approve / ask for changes / mark posted only work from the right stage", async () => {
  const v = await newVideo({ status: "in_edit", final_link: "https://example.com/final" });
  assert.equal((await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "approve" } })).status, 409);

  await editor(`/api/videos/${v.id}`, { method: "PATCH", body: { status: "in_review" } });
  assert.equal(
    (await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "request_changes", comment: "  " } })).status,
    400,
  );
  const rc = await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "request_changes", comment: "Cut 0:20" } });
  assert.equal(rc.status, 200);
  assert.equal(rc.data.video.status, "in_edit");
  const state = (await editor("/api/state")).data;
  assert.ok(state.comments.some((c) => c.video_id === v.id && c.body.includes("Cut 0:20") && c.author === "Damien"));

  await editor(`/api/videos/${v.id}`, { method: "PATCH", body: { status: "in_review" } });
  const ap = await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "approve" } });
  assert.equal(ap.data.video.status, "ready");
  // Double-click: the second approve must not succeed.
  assert.equal((await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "approve" } })).status, 409);

  const mp = await client(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "mark_posted", date: "2026-01-15" } });
  assert.equal(mp.data.video.status, "posted");
  assert.equal(mp.data.video.publish_date, "2026-01-15"); // the day it actually went up
  assert.ok(mp.data.video.posted_at);
});

test("videographer can't use Damien's buttons or delete", async () => {
  const v = await newVideo({ status: "in_review" });
  assert.equal((await camera(`/api/videos/${v.id}/actions`, { method: "POST", body: { action: "approve" } })).status, 403);
  assert.equal((await camera(`/api/videos/${v.id}`, { method: "DELETE" })).status, 403);
  assert.equal((await camera(`/api/videos/${v.id}`, { method: "PATCH", body: { raw_link: "https://drive.google.com/x" } })).status, 200);
});

test("bad input is rejected with a readable message", async () => {
  const v = await newVideo({});
  const cases = [
    [{ raw_link: "javascript:alert(1)" }, 400],
    [{ raw_link: "http://insecure.com" }, 400],
    [{ shoot_date: "2026-13-45" }, 400],
    [{ status: "done" }, 400],
    [{ format: "Vlog" }, 400],
    [{ title: "" }, 400],
    [{ nonsense: 1 }, 400],
    [{ title: "x".repeat(201) }, 400],
  ];
  for (const [body, code] of cases) {
    const r = await editor(`/api/videos/${v.id}`, { method: "PATCH", body });
    assert.equal(r.status, code, JSON.stringify(body));
    assert.ok(r.data.error);
  }
  // Clearing a date or link is allowed.
  assert.equal((await editor(`/api/videos/${v.id}`, { method: "PATCH", body: { shoot_date: null, raw_link: "" } })).status, 200);
});

test("requests from other websites are blocked", async () => {
  const res = await fetch(`${BASE}/api/videos`, {
    method: "POST",
    headers: { Cookie: "dev_role=editor", "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ title: "x" }),
  });
  assert.equal(res.status, 403);
  const form = await fetch(`${BASE}/api/videos`, {
    method: "POST",
    headers: { Cookie: "dev_role=editor", "Content-Type": "application/x-www-form-urlencoded" },
    body: "title=x",
  });
  assert.equal(form.status, 415);
});

test("deleting a video also deletes its messages; missing videos give 404", async () => {
  const v = await newVideo({});
  await editor(`/api/videos/${v.id}/comments`, { method: "POST", body: { body: "hello" } });
  assert.equal((await editor(`/api/videos/${v.id}`, { method: "DELETE" })).status, 200);
  const state = (await editor("/api/state")).data;
  assert.ok(!state.comments.some((c) => c.video_id === v.id));
  assert.equal((await editor(`/api/videos/${v.id}`, { method: "PATCH", body: { title: "x" } })).status, 404);
});
