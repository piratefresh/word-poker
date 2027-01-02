/**
 * The two browser responses for the password-reset callback route.
 *
 * The reset mail's http(s) button lands on the Better Auth callback so that
 * *any* mail client can follow it (clients only open http links). What should
 * happen next depends on the device:
 *
 * - On a phone, the account lives in the native app, so we bounce into it over
 *   the `wordpoker://` deep link — but via an interstitial, because a browser
 *   will not launch a custom scheme from a bare 302 `Location` header (desktop
 *   has no handler; in-app webviews refuse non-http redirects). A page with a
 *   real, tappable link turns that dead redirect into a reliable hand-off.
 * - On a desktop, there is no app to open, so we serve a self-contained form
 *   that resets the password over the same API the app would call.
 */

import { brand, display, sans } from "./sign-look";

/** Better Auth's default `minPasswordLength`; mirror it for a friendly message. */
const MIN_PASSWORD_LENGTH = 8;

function htmlResponse(body: string): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // A reset link is single-use and per-user; keep it out of shared caches.
      "cache-control": "no-store",
    },
  });
}

const pageShell = (title: string, main: string, script = ""): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      @font-face { font-family: "Lilita One"; src: url("/auth/lilita-one.ttf") format("truetype"); font-display: swap; }
      *, *::before, *::after { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: ${brand.night} url("/auth/courtyard.webp") 72% 50% / cover no-repeat;
        color: ${brand.title};
        font-family: ${sans};
      }
      main {
        width: 100%;
        max-width: 440px;
        /* The marquee: a strip of bulbs along each side of the orange frame, over the dark face. */
        --bulb: radial-gradient(circle, #fff3c4 0 3px, #ffc45c 3.5px 5px, #c8702f 5.5px 6.5px, rgba(255,184,84,0.55) 7px, transparent 11px);
        background:
          var(--bulb) top / 34px 22px round no-repeat,
          var(--bulb) bottom / 34px 22px round no-repeat,
          var(--bulb) left / 22px 34px no-repeat round,
          var(--bulb) right / 22px 34px no-repeat round;
        background-color: #a03a44;
        box-shadow: inset 0 0 0 2px #ed7958, 0 0 40px rgba(255,100,34,0.35), 0 18px 40px rgba(0,0,0,0.5);
        border-radius: 17px;
        padding: 22px;
      }
      /* Beside the club where there is room, like the app's own sign. */
      @media (min-width: 900px) { body { justify-content: flex-start; padding-left: 5vw; background-position: 100% 50%; } }
      .face {
        padding: 22px 20px 24px;
        background: linear-gradient(#351b48, #180d2a);
        border: 3px solid ${brand.rim};
        border-radius: 10px;
      }
      .eyebrow {
        margin: 0;
        font-size: 11px;
        letter-spacing: 2.2px;
        text-transform: uppercase;
        color: ${brand.gold};
      }
      h1 {
        margin: 10px 0 0;
        font-family: ${display};
        font-size: 27px;
        line-height: 34px;
        font-weight: 400;
      }
      p.sub { margin: 12px 0 0; font-size: 15px; line-height: 22px; color: ${brand.body}; }
      label { display: block; margin: 24px 0 8px; font-size: 12px; letter-spacing: 1px; text-transform: uppercase; color: ${brand.body}; }
      /* The bordered frame is a row: the input, then the eye, each with its own room. */
      .pw {
        display: flex;
        align-items: stretch;
        background: #0d0a22;
        border: 1.5px solid ${brand.rim};
        border-radius: 10px;
      }
      .pw:focus-within { border-color: ${brand.gold}; box-shadow: 0 0 0 3px rgba(255,215,122,0.3); }
      .pw input {
        flex: 1;
        min-width: 0;
        padding: 13px 0 13px 14px;
        font-size: 15px;
        color: ${brand.title};
        background: none;
        border: none;
      }
      .pw input:focus { outline: none; }
      button, a.btn {
        display: block;
        width: 100%;
        margin-top: 24px;
        padding: 14px 28px;
        font-family: ${display};
        font-size: 20px;
        font-weight: 400;
        letter-spacing: 0.8px;
        text-align: center;
        text-decoration: none;
        color: ${brand.onGold};
        background: linear-gradient(#ffdd6c, #f4a634);
        border: none;
        border-radius: 12px;
        box-shadow: inset 0 0 0 2px #fff0b8, 0 5px 0 ${brand.keySide};
        cursor: pointer;
      }
      button:active, a.btn:active { transform: translateY(3px); box-shadow: inset 0 0 0 2px #fff0b8, 0 2px 0 ${brand.keySide}; }
      button:focus-visible, a.btn:focus-visible { outline: 3px solid ${brand.title}; outline-offset: 3px; }
      button:disabled { opacity: 0.5; cursor: default; }
      button.eye {
        display: flex;
        align-items: center;
        justify-content: center;
        width: auto;
        margin: 0;
        padding: 0 12px;
        color: ${brand.faint};
        background: none;
        box-shadow: none;
      }
      button.eye:hover, button.eye:focus-visible { color: ${brand.gold}; }
      button.eye svg { width: 20px; height: 20px; }
      button.eye .off, button.eye[aria-pressed="true"] .on { display: none; }
      button.eye[aria-pressed="true"] .off { display: block; }
      .hint { margin: 20px 0 0; font-size: 13px; line-height: 19px; color: ${brand.faint}; }
      .msg { margin: 20px 0 0; font-size: 14px; line-height: 20px; min-height: 20px; }
      .msg.error { color: ${brand.danger}; }
      .msg.ok { color: ${brand.gold}; }
    </style>
  </head>
  <body>
    <main><div class="face">${main}</div></main>
    ${script ? `<script>${script}</script>` : ""}
  </body>
</html>`;

/**
 * Bounce a phone into the native app. The visitor already tapped a link to get
 * here, so most mobile browsers still treat the immediate scheme navigation as
 * a user gesture; the button is the fallback when they do not.
 */
export function deepLinkInterstitial(deepLink: string): Response {
  const href = JSON.stringify(deepLink); // Safe in both the href attribute and JS.

  return htmlResponse(
    pageShell(
      "Opening Word Poker…",
      `
        <p class="eyebrow">Word Poker</p>
        <h1>Opening the app…</h1>
        <p class="sub">If Word Poker doesn't open on its own, use the button below.</p>
        <a class="btn" id="open" href="">Open Word Poker</a>
        <p class="hint">Open this on the device where Word Poker is installed.</p>
      `,
      `
        var link = ${href};
        document.getElementById("open").setAttribute("href", link);
        window.location.href = link;
      `,
    ),
  );
}

/** Fixed copy per Better Auth error code: the query string is never echoed into the page. */
const OAUTH_FAILURES: Record<string, string> = {
  account_not_linked: "That email already has a Word Poker account that isn't verified yet. Sign in the way you usually do, then add this login in Account settings.",
  account_already_linked_to_different_user: "That login already belongs to a different Word Poker account. Nothing was changed.",
  access_denied: "Sign-in was cancelled.",
  user_cancelled_authorize: "Sign-in was cancelled.",
};

/**
 * Where a refused Google or Apple login ends up. The Expo client discards the browser's result, so
 * the app cannot tell a refusal from a cancel: the reason has to be read here, in the sheet itself.
 */
export function oauthFailedPage(error: string | null, back: string): Response {
  return htmlResponse(
    pageShell(
      "Word Poker sign-in",
      `
        <p class="eyebrow">Word Poker</p>
        <h1>Couldn't sign you in.</h1>
        <p class="sub">${(error && OAUTH_FAILURES[error]) || "That didn't work. Try again."}</p>
        <a class="btn" href="${back}">Back to Word Poker</a>
      `,
    ),
  );
}

const SVG_ATTRS =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

/** The show / hide eye that sits inside a password input; the page script flips it. */
const eyeButton = (inputId: string): string =>
  `<button class="eye" type="button" data-for="${inputId}" aria-label="Show password" aria-pressed="false">` +
  `<svg class="on" ${SVG_ATTRS}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>` +
  `<svg class="off" ${SVG_ATTRS}><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>` +
  `</button>`;

/**
 * Reset the password from a desktop browser, against the same Better Auth POST
 * endpoint the app uses. The token is validated (and consumed) server-side on
 * submit, so an expired or reused link surfaces as an inline error here.
 */
export function webResetPasswordPage(token: string): Response {
  return htmlResponse(
    pageShell(
      "Reset your Word Poker password",
      `
        <p class="eyebrow">Word Poker</p>
        <h1>Choose a new password.</h1>
        <p class="sub">Set a new password for your account. This link works once and expires after 30 minutes.</p>
        <form id="form" novalidate>
          <label for="password">New password</label>
          <div class="pw" role="group">
            <input id="password" name="password" type="password" autocomplete="new-password"
              minlength="${MIN_PASSWORD_LENGTH}" required />
            ${eyeButton("password")}
          </div>
          <label for="confirm">Confirm password</label>
          <div class="pw" role="group">
            <input id="confirm" name="confirm" type="password" autocomplete="new-password"
              minlength="${MIN_PASSWORD_LENGTH}" required />
            ${eyeButton("confirm")}
          </div>
          <button id="submit" type="submit">Reset password</button>
        </form>
        <p class="msg" id="msg" role="status" aria-live="polite"></p>
      `,
      `
        var token = ${JSON.stringify(token)};
        var form = document.getElementById("form");
        var msg = document.getElementById("msg");
        var submit = document.getElementById("submit");

        function show(text, kind) {
          msg.textContent = text;
          msg.className = "msg " + kind;
        }

        // The eye inside each field shows / hides it, like the app's password fields.
        document.querySelectorAll("button.eye").forEach(function (eye) {
          eye.addEventListener("click", function () {
            var input = document.getElementById(eye.getAttribute("data-for"));
            var reveal = input.type === "password";
            input.type = reveal ? "text" : "password";
            eye.setAttribute("aria-pressed", String(reveal));
            eye.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
          });
        });

        form.addEventListener("submit", async function (event) {
          event.preventDefault();
          var password = document.getElementById("password").value;
          var confirm = document.getElementById("confirm").value;

          if (password.length < ${MIN_PASSWORD_LENGTH}) {
            show("Use at least ${MIN_PASSWORD_LENGTH} characters.", "error");
            return;
          }
          if (password !== confirm) {
            show("Those passwords don't match.", "error");
            return;
          }

          submit.disabled = true;
          show("Saving…", "");

          try {
            var res = await fetch("/api/auth/reset-password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ newPassword: password, token: token }),
            });
            if (res.ok) {
              form.style.display = "none";
              show("Password reset. Open Word Poker and sign in with your new password.", "ok");
              return;
            }
            var body = await res.json().catch(function () { return {}; });
            show(body.message || "That reset link is invalid or has expired. Request a new one.", "error");
          } catch (err) {
            show("Something went wrong. Please try again.", "error");
          } finally {
            submit.disabled = false;
          }
        });
      `,
    ),
  );
}
