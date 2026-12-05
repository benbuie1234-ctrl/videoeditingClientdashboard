// Login checks that don't need the server running.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { roleFor } from "../src/worker.js";

const env = {
  EDITOR_EMAILS: "ben@example.com",
  VIDEOGRAPHER_EMAILS: "cam@example.com, cam2@example.com",
  CLIENT_EMAILS: "Damien@Example.com",
  ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
  ACCESS_AUD: "aud123",
  ASSETS: { fetch: () => new Response("asset") },
};

test("emails map to the right role (case-insensitive)", () => {
  assert.equal(roleFor("ben@example.com", env), "editor");
  assert.equal(roleFor("cam2@example.com", env), "videographer");
  assert.equal(roleFor("damien@example.com", env), "client");
  assert.equal(roleFor("stranger@example.com", env), null);
  assert.equal(roleFor("", env), null);
});

test("without a login token, nothing is served", async () => {
  const res = await worker.fetch(new Request("https://hub.example.com/api/state"), env);
  assert.equal(res.status, 401);
  const page = await worker.fetch(new Request("https://hub.example.com/client"), env);
  assert.equal(page.status, 401);
});

test("a forged token is rejected", async () => {
  const fake = [{ alg: "RS256", kid: "x" }, { email: "ben@example.com", aud: "aud123", exp: 9e9 }]
    .map((o) => Buffer.from(JSON.stringify(o)).toString("base64url"))
    .join(".") + ".c2ln";
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [] }));
  try {
    const res = await worker.fetch(new Request("https://hub.example.com/api/state", { headers: { "Cf-Access-Jwt-Assertion": fake } }), env);
    assert.equal(res.status, 401);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("test mode can't be switched on in production", async () => {
  const prodEnv = { ...env, DEV_MODE: "true" };
  const res = await worker.fetch(new Request("https://hub.example.com/dev/as/editor"), prodEnv);
  assert.equal(res.status, 404);
  const api = await worker.fetch(new Request("https://hub.example.com/api/me", { headers: { Cookie: "dev_role=editor" } }), prodEnv);
  assert.equal(api.status, 401);
});

test("site refuses to run if Access isn't configured", async () => {
  const res = await worker.fetch(new Request("https://hub.example.com/api/me"), { ...env, ACCESS_AUD: "" });
  assert.equal(res.status, 503);
});

let kidN = 0;
async function signedToken(claims) {
  const kid = `k${++kidN}`;
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${enc({ alg: "RS256", kid })}.${enc(claims)}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(head));
  return { token: `${head}.${Buffer.from(sig).toString("base64url")}`, jwk };
}

test("a genuine Cloudflare Access login is accepted, with the right role", async () => {
  const now = Math.floor(Date.now() / 1000);
  const base = { aud: ["aud123"], iss: "https://team.cloudflareaccess.com", exp: now + 3600 };
  const realFetch = globalThis.fetch;
  try {
    for (const [email, role] of [["Damien@example.com", "client"], ["cam@example.com", "videographer"]]) {
      const { token, jwk } = await signedToken({ ...base, email });
      globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
      const res = await worker.fetch(new Request("https://hub.example.com/api/me", { headers: { "Cf-Access-Jwt-Assertion": token } }), env);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).role, role);
    }
    // Wrong audience, expired, or not on the list: refused.
    for (const [claims, code] of [
      [{ ...base, email: "ben@example.com", aud: ["other"] }, 401],
      [{ ...base, email: "ben@example.com", exp: now - 10 }, 401],
      [{ ...base, email: "stranger@example.com" }, 403],
    ]) {
      const { token, jwk } = await signedToken(claims);
      globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
      const res = await worker.fetch(new Request("https://hub.example.com/api/me", { headers: { "Cf-Access-Jwt-Assertion": token } }), env);
      assert.equal(res.status, code, JSON.stringify(claims));
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});
