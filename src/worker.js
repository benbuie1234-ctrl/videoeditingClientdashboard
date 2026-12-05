// Damien May — Content Hub
// One Cloudflare Worker: checks who you are (Cloudflare Access), serves the
// two dashboards, and stores videos + comments in D1.

export const STATUSES = ["idea", "needs_footage", "in_edit", "in_review", "ready", "posted"];
export const FORMATS = ["Talking Head", "Field / Door-to-Door", "Hook / Loop Test", "Trial Reel"];

// Who has to act next, worked out from the stage.
export const WAITING_ON = {
  idea: "editor",
  needs_footage: "videographer",
  in_edit: "editor",
  in_review: "client",
  ready: "client",
  posted: null,
};

const PRODUCTION_ROLES = new Set(["editor", "videographer"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LIMITS = { title: 200, text: 10000, comment: 4000, link: 2000 };
const TEXT_FIELDS = ["hook", "shot_list", "caption", "editor_notes"];
const DATE_FIELDS = ["shoot_date", "delivery_date", "publish_date"];
const LINK_FIELDS = ["raw_link", "final_link"];
// Fields Damien may edit while a video is still an idea.
const CLIENT_IDEA_FIELDS = new Set(["title", "format", "hook", "shot_list"]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    try {
      const res = await handle(request, env);
      return withSecurityHeaders(res);
    } catch (err) {
      if (err instanceof HttpError) {
        const url = new URL(request.url);
        if (url.pathname.startsWith("/api/")) {
          return withSecurityHeaders(json({ error: err.message }, err.status));
        }
        return withSecurityHeaders(messagePage(err.status, err.message));
      }
      console.error(err);
      return withSecurityHeaders(json({ error: "Something went wrong. Please try again." }, 500));
    }
  },
};

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Local testing only: switch roles at /dev/as/<role>.
  if (path.startsWith("/dev/as/")) {
    if (!isDev(env, url)) throw new HttpError(404, "Not found");
    const role = path.slice("/dev/as/".length);
    if (!["editor", "videographer", "client"].includes(role)) throw new HttpError(400, "Unknown role");
    return new Response(null, {
      status: 302,
      headers: { Location: "/", "Set-Cookie": `dev_role=${role}; Path=/; SameSite=Lax; HttpOnly` },
    });
  }

  const user = await identify(request, env, url);

  if (path.startsWith("/api/")) return api(request, env, url, user);

  if (path === "/" || path === "/index.html") {
    if (user.role === "client") return redirect("/client");
    if (user.role === "videographer") return redirect("/production");
    return page(env, request, "/");
  }
  if (path === "/client" || path === "/client.html") {
    if (user.role === "videographer") return redirect("/production");
    return page(env, request, "/client");
  }
  if (path === "/production" || path === "/production.html") {
    if (user.role === "client") return redirect("/client");
    return page(env, request, "/production");
  }

  // CSS, JS, icons.
  return env.ASSETS.fetch(request);
}

async function page(env, request, path) {
  const url = new URL(request.url);
  url.pathname = path;
  const res = await env.ASSETS.fetch(new Request(url, request));
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-store");
  return out;
}

// ---------------------------------------------------------------- identity

function isDev(env, url) {
  return env.DEV_MODE === "true" && ["localhost", "127.0.0.1"].includes(url.hostname);
}

function names(env) {
  return {
    editor: env.EDITOR_NAME || "Ben",
    videographer: env.VIDEOGRAPHER_NAME || "Videographer",
    client: env.CLIENT_NAME || "Damien",
  };
}

async function identify(request, env, url) {
  if (isDev(env, url)) {
    const role = getCookie(request, "dev_role") || "editor";
    const r = ["editor", "videographer", "client"].includes(role) ? role : "editor";
    return { email: `${r}@local.test`, role: r, name: names(env)[r], dev: true };
  }

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new HttpError(503, "This site isn't finished being set up yet (Cloudflare Access isn't configured).");
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion") || getCookie(request, "CF_Authorization");
  if (!token) throw new HttpError(401, "Please sign in to continue.");

  const payload = await verifyAccessJwt(token, env);
  const email = String(payload.email || "").toLowerCase();
  const role = roleFor(email, env);
  if (!role) throw new HttpError(403, "Your email isn't on the list for this site. Ask Ben to add you.");
  return { email, role, name: names(env)[role] };
}

function listOf(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function roleFor(email, env) {
  if (!email) return null;
  if (listOf(env.EDITOR_EMAILS).includes(email)) return "editor";
  if (listOf(env.VIDEOGRAPHER_EMAILS).includes(email)) return "videographer";
  if (listOf(env.CLIENT_EMAILS).includes(email)) return "client";
  return null;
}

let certCache = { keys: [], fetchedAt: 0, team: "" };

function teamOrigin(env) {
  const t = String(env.ACCESS_TEAM_DOMAIN).trim().replace(/\/+$/, "");
  return t.startsWith("https://") ? t : `https://${t}`;
}

async function getAccessKeys(env, force) {
  const team = teamOrigin(env);
  const fresh = Date.now() - certCache.fetchedAt < 60 * 60 * 1000;
  if (!force && fresh && certCache.team === team && certCache.keys.length) return certCache.keys;
  const res = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new HttpError(503, "Couldn't reach the sign-in service. Please try again.");
  const body = await res.json();
  certCache = { keys: body.keys || [], fetchedAt: Date.now(), team };
  return certCache.keys;
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyAccessJwt(token, env) {
  const bad = () => new HttpError(401, "Your sign-in has expired. Please refresh the page to sign in again.");
  const parts = token.split(".");
  if (parts.length !== 3) throw bad();
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch {
    throw bad();
  }
  if (header.alg !== "RS256") throw bad();

  let keys = await getAccessKeys(env, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await getAccessKeys(env, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw bad();

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) throw bad();

  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw bad();
  if (typeof payload.exp !== "number" || payload.exp < now) throw bad();
  if (payload.nbf && payload.nbf > now + 60) throw bad();
  if (payload.iss !== teamOrigin(env)) throw bad();
  return payload;
}

// ---------------------------------------------------------------- API

async function api(request, env, url, user) {
  const method = request.method;
  const path = url.pathname;

  if (method !== "GET") checkSameOrigin(request, url);

  if (method === "GET" && path === "/api/me") {
    return json({ role: user.role, name: user.name, email: user.email, dev: !!user.dev, names: names(env) });
  }

  if (method === "GET" && path === "/api/state") {
    const [videos, comments] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM videos ORDER BY created_at DESC"),
      env.DB.prepare("SELECT * FROM comments ORDER BY created_at ASC"),
    ]);
    return json({ videos: videos.results, comments: comments.results, serverTime: new Date().toISOString() });
  }

  if (method === "POST" && path === "/api/videos") {
    return createVideo(env, user, await readJson(request));
  }

  const m = path.match(/^\/api\/videos\/([A-Za-z0-9-]{1,64})(\/actions|\/comments)?$/);
  if (m) {
    const id = m[1];
    const sub = m[2];
    if (!sub && method === "PATCH") return updateVideo(env, user, id, await readJson(request));
    if (!sub && method === "DELETE") return deleteVideo(env, user, id);
    if (sub === "/actions" && method === "POST") return clientAction(env, user, id, await readJson(request));
    if (sub === "/comments" && method === "POST") return addComment(env, user, id, await readJson(request));
  }

  throw new HttpError(404, "Not found");
}

function checkSameOrigin(request, url) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) throw new HttpError(403, "Request blocked.");
  const ct = request.headers.get("Content-Type") || "";
  if (request.method !== "DELETE" && !ct.includes("application/json")) {
    throw new HttpError(415, "Request blocked.");
  }
}

async function readJson(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(400, "Couldn't read that request.");
  }
}

async function getVideo(env, id) {
  const v = await env.DB.prepare("SELECT * FROM videos WHERE id = ?").bind(id).first();
  if (!v) throw new HttpError(404, "That video doesn't exist any more. It may have been deleted.");
  return v;
}

// Checks and cleans one field. Returns the value to store.
export function cleanField(field, value) {
  if (field === "title") {
    const t = String(value ?? "").trim();
    if (!t) throw new HttpError(400, "Please give the video a title.");
    if (t.length > LIMITS.title) throw new HttpError(400, `Title is too long (max ${LIMITS.title} characters).`);
    return t;
  }
  if (field === "status") {
    if (!STATUSES.includes(value)) throw new HttpError(400, "Unknown stage.");
    return value;
  }
  if (field === "format") {
    if (value === null || value === "") return null;
    if (!FORMATS.includes(value)) throw new HttpError(400, "Unknown format.");
    return value;
  }
  if (DATE_FIELDS.includes(field)) {
    if (value === null || value === "") return null;
    if (!DATE_RE.test(String(value)) || isNaN(Date.parse(value))) throw new HttpError(400, "That date doesn't look right.");
    return value;
  }
  if (LINK_FIELDS.includes(field)) {
    if (value === null || value === "") return null;
    const s = String(value).trim();
    let u;
    try {
      u = new URL(s);
    } catch {
      throw new HttpError(400, "That link doesn't look right. Copy the full link, starting with https://");
    }
    if (u.protocol !== "https:") throw new HttpError(400, "Links must start with https://");
    if (s.length > LIMITS.link) throw new HttpError(400, "That link is too long.");
    return s;
  }
  if (TEXT_FIELDS.includes(field)) {
    const s = String(value ?? "");
    if (s.length > LIMITS.text) throw new HttpError(400, "That text is too long.");
    return s;
  }
  throw new HttpError(400, `Unknown field: ${field}`);
}

const EDITABLE = ["title", "status", "format", ...DATE_FIELDS, ...LINK_FIELDS, ...TEXT_FIELDS];

async function createVideo(env, user, body) {
  const now = new Date().toISOString();
  const row = { status: "idea" };
  for (const f of EDITABLE) {
    if (f in body) row[f] = cleanField(f, body[f]);
  }
  if (!("title" in row)) row.title = cleanField("title", "");

  if (user.role === "client") {
    // Damien can only add ideas.
    for (const f of Object.keys(row)) {
      if (f !== "status" && !CLIENT_IDEA_FIELDS.has(f)) delete row[f];
    }
    row.status = "idea";
  }

  const id = crypto.randomUUID();
  const v = {
    id,
    title: row.title,
    status: row.status,
    format: row.format ?? null,
    shoot_date: row.shoot_date ?? null,
    delivery_date: row.delivery_date ?? null,
    publish_date: row.publish_date ?? null,
    raw_link: row.raw_link ?? null,
    final_link: row.final_link ?? null,
    hook: row.hook ?? "",
    shot_list: row.shot_list ?? "",
    caption: row.caption ?? "",
    editor_notes: row.editor_notes ?? "",
    created_by: user.role,
    created_at: now,
    updated_at: now,
    posted_at: row.status === "posted" ? now : null,
  };
  const cols = Object.keys(v);
  await env.DB.prepare(`INSERT INTO videos (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .bind(...cols.map((c) => v[c]))
    .run();
  return json({ video: v }, 201);
}

async function updateVideo(env, user, id, body) {
  const current = await getVideo(env, id);
  const changes = {};
  for (const f of Object.keys(body)) {
    if (!EDITABLE.includes(f)) throw new HttpError(400, `Unknown field: ${f}`);
    changes[f] = cleanField(f, body[f]);
  }
  if (!Object.keys(changes).length) return json({ video: current });

  if (user.role === "client") {
    if (current.status !== "idea") throw new HttpError(403, "This video is already in production, so it can't be edited here.");
    for (const f of Object.keys(changes)) {
      if (!CLIENT_IDEA_FIELDS.has(f)) throw new HttpError(403, "You can't change that.");
    }
  }

  const now = new Date().toISOString();
  changes.updated_at = now;
  if ("status" in changes) {
    if (changes.status === "posted" && current.status !== "posted") changes.posted_at = now;
    if (changes.status !== "posted") changes.posted_at = null;
  }
  const cols = Object.keys(changes);
  await env.DB.prepare(`UPDATE videos SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
    .bind(...cols.map((c) => changes[c]), id)
    .run();
  return json({ video: { ...current, ...changes } });
}

async function deleteVideo(env, user, id) {
  const current = await getVideo(env, id);
  const clientRemovingIdea = user.role === "client" && current.status === "idea" && current.created_by === "client";
  if (user.role !== "editor" && !clientRemovingIdea) {
    throw new HttpError(403, user.role === "client" ? "Only ideas you added can be removed." : "Only Ben can delete videos.");
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comments WHERE video_id = ?").bind(id),
    env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
}

// Damien's buttons: approve, ask for changes, mark as posted.
async function clientAction(env, user, id, body) {
  if (user.role !== "client" && user.role !== "editor") throw new HttpError(403, "You can't do that.");
  const current = await getVideo(env, id);
  const action = body.action;
  const now = new Date().toISOString();
  const statements = [];
  let changes;

  if (action === "approve") {
    if (current.status !== "in_review") throw new HttpError(409, "This video isn't waiting for approval any more.");
    changes = { status: "ready", updated_at: now };
  } else if (action === "request_changes") {
    if (current.status !== "in_review") throw new HttpError(409, "This video isn't waiting for approval any more.");
    const note = String(body.comment ?? "").trim();
    if (!note) throw new HttpError(400, "Please say what you'd like changed.");
    if (note.length > LIMITS.comment) throw new HttpError(400, "That message is too long.");
    changes = { status: "in_edit", updated_at: now };
    statements.push(commentInsert(env, id, user, `Changes requested: ${note}`, now));
  } else if (action === "mark_posted") {
    if (current.status !== "ready") throw new HttpError(409, "This video isn't in Ready to post any more.");
    // The calendar should show the day it actually went up (the viewer's
    // local date), not the day it was planned for.
    const d = body.date && DATE_RE.test(body.date) && !isNaN(Date.parse(body.date)) ? body.date : now.slice(0, 10);
    changes = { status: "posted", posted_at: now, updated_at: now, publish_date: d };
  } else {
    throw new HttpError(400, "Unknown action.");
  }

  const cols = Object.keys(changes);
  // Only apply if the stage hasn't changed underneath us.
  statements.unshift(
    env.DB.prepare(`UPDATE videos SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND status = ?`).bind(
      ...cols.map((c) => changes[c]),
      id,
      current.status,
    ),
  );
  const results = await env.DB.batch(statements);
  if (!results[0].meta.changes) throw new HttpError(409, "Someone else just changed this video. The page has been refreshed.");
  return json({ video: { ...current, ...changes } });
}

function commentInsert(env, videoId, user, body, now) {
  return env.DB.prepare("INSERT INTO comments (id, video_id, author, role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
    crypto.randomUUID(),
    videoId,
    user.name,
    user.role,
    body,
    now,
  );
}

async function addComment(env, user, id, body) {
  await getVideo(env, id);
  const text = String(body.body ?? "").trim();
  if (!text) throw new HttpError(400, "The comment is empty.");
  if (text.length > LIMITS.comment) throw new HttpError(400, "That comment is too long.");
  const now = new Date().toISOString();
  await commentInsert(env, id, user, text, now).run();
  return json({ ok: true }, 201);
}

// ---------------------------------------------------------------- helpers

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location } });
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function messagePage(status, message) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Content Hub</title><link rel="stylesheet" href="/app.css"></head>
<body><main class="message-page"><h1>Content Hub</h1><p>${escapeHtml(message)}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  out.headers.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "same-origin");
  out.headers.set("X-Frame-Options", "DENY");
  return out;
}
