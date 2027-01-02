import assert from "node:assert/strict";
import test from "node:test";

import { passwordResetEmail, verifyEmailEmail } from "./email.ts";

test("the reset button is the http link; the deep link is secondary", () => {
  const browserUrl =
    "http://localhost:8081/api/auth/reset-password/test-token" +
    "?callbackURL=wordpoker%3A%2F%2Freset-password";
  const deepLink = "wordpoker://reset-password?token=test-token";

  const email = passwordResetEmail({
    name: "Player",
    buttonUrl: browserUrl,
    deepLink,
  });

  assert.match(
    email.html,
    new RegExp(
      `href="${browserUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>Choose a new password</a>`,
    ),
  );
  assert.match(
    email.html,
    /href="wordpoker:\/\/reset-password\?token=test-token"[^>]*>Open it in the app<\/a>/,
  );
  assert.doesNotMatch(email.text + email.html, /10 minutes|verification code/i);
});

test("both versions of the verification mail carry a copyable code, the link and their separate lifetimes", () => {
  const url = "http://localhost:8081/api/auth/verify-email?token=t&callbackURL=%2F";
  const email = verifyEmailEmail({ name: "Ada", buttonUrl: url, coins: "5,000", code: "012345" });

  assert.equal(email.subject, "Confirm your email to claim your 5,000 welcome coins");
  for (const part of [email.html, email.text]) {
    assert.match(part, /012345/);
    assert.match(part, /10 minutes/);
    assert.match(part, /one hour/);
  }
  assert.match(email.html, /href="http:\/\/localhost:8081\/api\/auth\/verify-email\?token=t&amp;callbackURL=%2F"[^>]*>Confirm my email<\/a>/);
  assert.ok(email.text.includes(url));
  assert.ok(email.html.includes("Hi Ada"));
});
