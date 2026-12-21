import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { addOAuthServerContext, APIError, createAuthMiddleware, getOAuthState } from "better-auth/api";
import { anonymous, bearer, lastLoginMethod, username } from "better-auth/plugins";
import { adoptGuestHistory, assertNotProductionDatabase, DATABASE_POOL, eraseAccountData, inTransaction } from "@wordpoker/db";
import { deleteWallet } from "@wordpoker/economy";
import { config } from "dotenv";
import { Pool } from "pg";

import { isValidHandle, MAX_HANDLE_LENGTH, MIN_HANDLE_LENGTH } from "@/auth/handle";
import { RESET_PASSWORD_DEEP_LINK } from "@/constants/links";

import { revokeAppleToken } from "./apple-revoke";
import { avatarStore } from "./avatar-store";
import { afterEmailVerification, attributeReferral, grantEligibleRewards, REFERRAL_HEADER, sendVerificationEmail } from "./auth-verification";
import { passwordResetEmail, sendEmail } from "./email";
import { gameCenterVerifier } from "./game-center";
import { platformAuth } from "./platform-auth";

// `dotenv` leaves pre-existing variables untouched by default, so a shell that
// carries stale copies of these names would silently win over this app's `.env`.
// For the local API-route server the file is the source of truth — except the
// `EXPO_PUBLIC_*` names: these routes run inside Metro, which builds the client's
// env from the same `process.env`, so overriding them would repoint every later
// bundle away from the URLs Metro was started with (the smoke runners' local ones).
const fileEnv = config({ processEnv: {} }).parsed ?? {};
for (const [name, value] of Object.entries(fileEnv)) {
  if (!name.startsWith("EXPO_PUBLIC_")) process.env[name] = value;
}

// Better Auth ranks a configured base URL above the origin the request arrived
// on, and this app derives its origin from the request (localhost in a browser,
// the LAN address on a device, the deploy origin in production). A copy left in
// the shell — or inherited from an older setup — pins every mailed reset link to
// an origin no device can reach, so only a value this file sets is honoured.
for (const name of [
  "BETTER_AUTH_URL",
  "NEXT_PUBLIC_BETTER_AUTH_URL",
  "PUBLIC_BETTER_AUTH_URL",
  "NUXT_PUBLIC_BETTER_AUTH_URL",
  "NUXT_PUBLIC_AUTH_URL",
  "BASE_URL",
]) {
  if (!fileEnv[name]) {
    delete process.env[name];
  }
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

assertNotProductionDatabase(process.env.DATABASE_USER);

// One pool per process: every API route's bundle has its own copy of this module, and they all
// run in the room server's process, so the pool lives on `globalThis` rather than per copy.
const shared = globalThis as typeof globalThis & { __wordpokerAuthPool?: Pool };
export const authPool = (shared.__wordpokerAuthPool ??= new Pool({
  host: required("DATABASE_HOST", process.env.DATABASE_HOST),
  port: Number(process.env.DATABASE_PORT ?? 5432),
  user: required("DATABASE_USER", process.env.DATABASE_USER),
  password: required("DATABASE_PASSWORD", process.env.DATABASE_PASSWORD),
  database: required("DATABASE_NAME", process.env.DATABASE_NAME),
  ssl: true,
  ...DATABASE_POOL,
}));

// Better Auth ranks a configured base URL over the request origin, but this
// server must answer on several: localhost (browser), the LAN address (device),
// and the deploy origin (production). A dynamic base URL keeps that per-request
// derivation while pinning it to an allowlist — and, unlike leaving `baseURL`
// unset, it does not warn that callbacks and redirects "may not work". An empty
// `allowedHosts` throws, so production without an explicit list falls back to
// the bare request-derived mode rather than crashing.
const authAllowedHosts = [
  ...(process.env.NODE_ENV === "development"
    ? ["localhost:8081", "127.0.0.1:8081", "192.168.*.*:*"]
    : []),
  ...(process.env.AUTH_ALLOWED_HOSTS?.split(",")
    .map((host) => host.trim())
    .filter(Boolean) ?? []),
];

/** The first name only: `name` is what other players see at the table, and a full name stays private. */
const displayName = (firstName: string | undefined) => ({ name: firstName?.trim().split(" ")[0] || "Player" });

export const auth = betterAuth({
  database: authPool,
  baseURL:
    authAllowedHosts.length > 0
      ? {
          allowedHosts: authAllowedHosts,
          protocol: process.env.NODE_ENV === "production" ? "https" : "http",
        }
      : undefined,
  trustedOrigins: [
    "wordpoker://*", // Deep links back into the native app after auth.
    "https://appleid.apple.com", // Apple posts its OAuth callback from here.
    ...(process.env.NODE_ENV === "development"
      ? [
          "exp://", // Trust any host of the exp:// scheme
          "exp://**", // Trust all Expo URLs (wildcard matching)
          "exp://192.168.*.*:*/**", // Trust 192.168.x.x IP range with any port and path
          "http://localhost:8081", // The dev server that serves this API route
          "http://127.0.0.1:8081",
          "http://192.168.*.*:*/**", // Same dev server, reached over the LAN
        ]
      : []),
  ],
  // Each provider is on only when its credentials are set. EXPO_PUBLIC_SOCIAL_SIGN_IN shows its button.
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            prompt: "select_account" as const,
            mapProfileToUser: (profile) => displayName(profile.given_name),
          },
        }
      : {}),
    ...(process.env.APPLE_CLIENT_ID && process.env.APPLE_CLIENT_SECRET
      ? {
          apple: {
            clientId: process.env.APPLE_CLIENT_ID,
            clientSecret: process.env.APPLE_CLIENT_SECRET,
            // Apple names the player only on the first sign-in, as "First Last".
            mapProfileToUser: (profile) => displayName(profile.name),
          },
        }
      : {}),
  },
  // A Google or Apple login with the same email joins the existing account, but only when both
  // the provider and the account have verified it (Better Auth's `requireLocalEmailVerified`
  // default), so an unverified sign-up can't claim someone's inbox. Any other login is added on
  // purpose, from Account settings.
  account: {
    accountLinking: { enabled: true, allowDifferentEmails: true, updateUserInfoOnLink: false },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // `image` is only ever set by the avatar route (STO-1050), so a client can't point it at any URL.
      if ((ctx.path === "/update-user" || ctx.path === "/sign-up/email") && typeof ctx.body === "object" && ctx.body !== null && "image" in ctx.body) {
        throw new APIError("BAD_REQUEST", { message: "Set your photo from Account settings." });
      }
      // Google and Apple never echo the referral header, so it rides in the server-side OAuth state.
      const referral = ctx.path === "/sign-in/social" ? ctx.headers?.get(REFERRAL_HEADER) : null;
      if (referral) await addOAuthServerContext({ referral });
    }),
  },
  // Anonymous: a friend invited by link plays as a guest with a real session (STO-581), since
  // GameRoom.onAuth seats sessions, not devices. Guests never verify, so they never touch the Wallet.
  plugins: [
    expo(),
    bearer(),
    // The handle (STO-961): stored lowercase in `username` so it is unique across case, shown
    // uppercase from `displayUsername`. Accounts from before handles have neither and sign in by email.
    username({ minUsernameLength: MIN_HANDLE_LENGTH, maxUsernameLength: MAX_HANDLE_LENGTH, usernameValidator: isValidHandle }),
    // The sign-in screen's "last login" tag on web; native keeps its own (`last-login-client.ts`).
    lastLoginMethod({ customResolveMethod: (ctx) => (ctx.path === "/sign-in/username" ? "username" : null) }),
    // Registering from a guest session: Better Auth deletes the guest, so its hands move first —
    // through the same once-only claim the Game Center flow uses (STO-593). A second account
    // racing for the same guest gets nothing moved; it still exists, just without the history.
    anonymous({
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        const adopted = await inTransaction(authPool, (sql) => adoptGuestHistory(sql, anonymousUser.user.id, newUser.user.id));
        if (!adopted) console.warn("[guest-adoption] guest already adopted by another account");
      },
    }),
    // Game Center sign-in and Play Games restore (STO-590). Each provider is on only when its
    // configuration is set; otherwise its endpoints answer DISABLED. Play Games arrives with STO-592.
    platformAuth({
      pool: authPool,
      verifiers: {
        gameCenter: process.env.GAME_CENTER_BUNDLE_ID ? gameCenterVerifier({ bundleId: process.env.GAME_CENTER_BUNDLE_ID }) : undefined,
      },
      onAccountReady: async (user, { created, headers }) => {
        if (created) await attributeReferral(user, headers);
        await grantEligibleRewards(user);
      },
    }),
  ],
  // Rate limits live in Postgres (`rateLimit`), so every API replica counts the same attempts.
  rateLimit: { storage: "database", customRules: { "/delete-user": { window: 60, max: 5 } } },
  // The per-kind notification switches (STO-585) live on the account, so they follow the player
  // across devices; the client reads them from the session and writes them with `updateUser`.
  user: {
    // STO-821. The password, or a session under a day old (a Game Center reauth mints one), confirms
    // the player. The Wallet goes last, so a RevenueCat failure rolls back and the player can retry.
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        const { rows } = await authPool.query<{ refreshToken: string | null }>(
          `select "refreshToken" from account where "userId" = $1 and "providerId" = 'apple'`,
          [user.id],
        );
        await inTransaction(authPool, async (sql) => {
          await eraseAccountData(sql, user.id);
          await deleteWallet(user.id);
        });
        // The avatar goes after the database (STO-1050): a failed R2 call never blocks the erasure.
        await avatarStore()?.deleteAll(user.id).catch((error) => console.error(`[delete-user] ${user.id}: could not delete the avatar:`, error));
        if (rows[0]?.refreshToken) await revokeAppleToken(rows[0].refreshToken);
      },
    },
    additionalFields: {
      notifyTableInvite: { type: "boolean", defaultValue: true, required: false },
      notifyHostedTables: { type: "boolean", defaultValue: true, required: false },
      notifyFriendRequest: { type: "boolean", defaultValue: true, required: false },
      notifyFriendOnline: { type: "boolean", defaultValue: false, required: false },
      notifyNudge: { type: "boolean", defaultValue: true, required: false },
      // Set only by the server after it verified a Game Center or Google identity (STO-593); never
      // accepted from sign-up, updateUser or any custom body.
      primaryIdentityVerified: { type: "boolean", defaultValue: false, required: false, input: false },
    },
  },
  databaseHooks: {
    // The sign-up call carries the inviter's friend code in a header (STO-582).
    user: {
      create: {
        after: async (user, context) => {
          // Reading the state throws outside an OAuth request, which simply means there is none.
          const state = await getOAuthState().catch(() => null);
          await attributeReferral(user, context?.headers ?? context?.request?.headers, state?.serverContext?.referral);
        },
      },
    },
  },
  // Verifying pays the Wallet's welcome grant (STO-346); signing in does not wait on it.
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail,
    afterEmailVerification,
  },
  emailAndPassword: {
    enabled: true,
    // A reset is what a locked-out user reaches for when the account is
    // compromised, so it also drops every session the old password opened.
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 30 * 60,
    sendResetPassword: async ({ user, url, token }) => {
      const deepLink = `${RESET_PASSWORD_DEEP_LINK}?token=${token}`;

      if (process.env.NODE_ENV !== "production") {
        // Reset links are the one flow that cannot be exercised without an
        // inbox. Printing the exact link the mail carried turns "the button
        // does nothing" into a glance at the terminal — including the origin
        // Better Auth derived, which is what usually breaks it.
        console.log(`[reset-password] ${user.email}\n  button: ${url}\n  app:    ${deepLink}`);
      }

      await sendEmail({
        to: user.email,
        ...passwordResetEmail({
          name: user.name ?? "",
          // Mail clients only follow http(s), so the button points at Better
          // Auth's callback on the API origin; it verifies the token and
          // redirects into the app. `redirectTo` on the request decides where.
          buttonUrl: url,
          deepLink,
        }),
      });
    },
  },

  advanced: {
    database: {
      joins: true,
    },
  },
});
