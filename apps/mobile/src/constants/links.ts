/**
 * Deep links into the native app. The scheme has to match `expo.scheme` in
 * `app.json` and `expoClient({ scheme })` in `src/auth/client/auth-client.ts`.
 */

import { Platform } from "react-native";

import { apiBaseURL } from "@/lib/network/api-base-url";

/** Where a reset link sends the app. Better Auth appends `?token=…`. */
export const RESET_PASSWORD_DEEP_LINK = "wordpoker://reset-password";

/** Where Google or Apple hands back to once it is done: Home, in the app or on this web origin. */
export const SOCIAL_LOGIN_CALLBACK = Platform.OS === "web" ? "/" : "wordpoker://";

/**
 * Where the verification mail's link lands. Never `wordpoker://`: the mail may be opened on a computer, and
 * a phone's browser will not follow a redirect to an app scheme. `email-verified+api.ts` takes an
 * app player on from there.
 */
export const EMAIL_VERIFIED_CALLBACK =
  Platform.OS === "web" ? "/verify-email?result=verified" : `${apiBaseURL}/api/email-verified`;

/**
 * The iOS public beta: App Store Connect → TestFlight → External Testing → the group's Public Link.
 */
export const TESTFLIGHT_URL = "https://testflight.apple.com/join/C8V3BjDU";
