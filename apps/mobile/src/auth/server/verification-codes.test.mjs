import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

import { sendVerificationEmail } from "./auth-verification.ts";
import { verificationCodes } from "./verification-codes.ts";

const email = "ada@example.test";
const origin = "http://auth.test";
const verify = "/email-otp/verify-email";

// Exercise the real router, including the per-request base URL used by the API routes.
async function signUp(t, rateLimit = false) {
  const database = { user: [], session: [], account: [], verification: [] };
  const mail = [];
  const previousKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test-only";
  t.after(() => {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  });
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    mail.push(JSON.parse(init.body));
    return Response.json({ id: "test" });
  });
  const auth = betterAuth({
    baseURL: { allowedHosts: ["auth.test"], protocol: "http" },
    secret: "in-memory-test-secret-with-at-least-32-characters",
    database: memoryAdapter(database),
    emailAndPassword: { enabled: true },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: (data, request) => sendVerificationEmail(data, auth.api.createVerificationOTP, request),
    },
    rateLimit: { enabled: rateLimit },
    plugins: [verificationCodes],
  });
  const post = (path, body, cookie = "") => auth.handler(new Request(`${origin}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.1", origin, cookie },
    body: JSON.stringify(body),
  }));
  const response = await post("/sign-up/email", { email, name: "Ada", password: "fixture-password" });
  assert.equal(response.status, 200);
  assert.equal(mail.length, 1);
  const cookie = response.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  const code = () => {
    const message = mail.at(-1);
    assert.equal(message.to, email);
    const digits = message.text.match(/\b\d{6}\b/)?.[0];
    assert.ok(digits);
    assert.ok(message.html.includes(digits));
    assert.ok(message.text.includes(`${origin}/api/auth/verify-email?token=`));
    return digits;
  };
  return {
    database, mail, post, code,
    check: (otp) => post(verify, { email, otp }),
    resend: () => post("/send-verification-email", { email }, cookie),
  };
}

test("the emailed code is hashed for ten minutes, verifies once and never signs anyone in", async (t) => {
  const { database, check, code } = await signUp(t);
  assert.equal(database.verification.length, 1);
  const row = database.verification[0];
  const hash = createHash("sha256").update(code()).digest("base64url");
  assert.equal(row.value, `${hash}:0`);
  assert.ok(Math.abs(row.expiresAt - row.createdAt - 600_000) < 1000);
  const response = await check(code());
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.token, null);
  assert.equal(result.user.emailVerified, true);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(database.session.length, 1);
  assert.equal((await (await check(code())).json()).code, "INVALID_OTP");
});

test("resending replaces the code and using the new one cannot revive the old one", async (t) => {
  const { mail, check, code, resend } = await signUp(t);
  const first = code();
  assert.equal((await resend()).status, 200);
  assert.equal(mail.length, 2);
  const second = code();
  assert.notEqual(second, first);
  assert.equal((await (await check(first)).json()).code, "INVALID_OTP");
  assert.equal((await check(second)).status, 200);
  assert.equal((await (await check(first)).json()).code, "INVALID_OTP");
});

test("an expired code and three wrong attempts are distinct from a wrong digit", async (t) => {
  const { database, check, code, resend } = await signUp(t);
  database.verification[0].expiresAt = new Date(0);
  assert.equal((await (await check(code())).json()).code, "OTP_EXPIRED");
  assert.equal((await resend()).status, 200);
  const wrong = code() === "000000" ? "000001" : "000000";
  for (let i = 0; i < 3; i++) assert.equal((await (await check(wrong)).json()).code, "INVALID_OTP");
  assert.equal((await (await check(code())).json()).code, "TOO_MANY_ATTEMPTS");
  assert.equal(database.user[0].emailVerified, false);
  assert.equal((await resend()).status, 200);
  assert.equal((await check(code())).status, 200);
});

test("the plugin's per-minute route limit still applies", async (t) => {
  const { check, code } = await signUp(t, true);
  const wrong = code() === "000000" ? "000001" : "000000";
  for (let i = 0; i < 3; i++) assert.equal((await check(wrong)).status, 400);
  assert.equal((await check(code())).status, 429);
});

test("the plugin cannot send mail, create accounts, sign in, change email or reset a password", async (t) => {
  const { database, post, code, mail } = await signUp(t);
  const otp = code();
  const password = database.account[0].password;
  for (const [path, body] of [
    ["/email-otp/send-verification-otp", { email, type: "email-verification" }],
    ["/email-otp/send-verification-otp", { email, type: "sign-in" }],
    ["/email-otp/send-verification-otp", { email, type: "forget-password" }],
    ["/email-otp/check-verification-otp", { email, otp, type: "email-verification" }],
    ["/email-otp/create-verification-otp", { email, type: "email-verification" }],
    ["/sign-in/email-otp", { email, otp }],
    ["/sign-in/email-otp", { email: "new@example.test", otp }],
    ["/email-otp/request-password-reset", { email }],
    ["/forget-password/email-otp", { email }],
    ["/email-otp/reset-password", { email, otp, password: "changed-password" }],
    ["/email-otp/request-email-change", { newEmail: "new@example.test" }],
    ["/email-otp/change-email", { newEmail: "new@example.test", otp }],
  ]) {
    const response = await post(path, body);
    assert.equal(response.status, 404, path);
  }
  assert.equal(mail.length, 1);
  assert.equal(database.user.length, 1);
  assert.equal(database.session.length, 1);
  assert.equal(database.user[0].email, email);
  assert.equal(database.account[0].password, password);
  assert.equal(database.user[0].emailVerified, false);
});
