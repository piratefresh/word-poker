import { isPhone } from "@/auth/server/auth-request";
import { deepLinkInterstitial } from "@/auth/server/reset-password-web";

/**
 * Where a verification mail asked for by the app lands once Better Auth has used its token (it adds
 * `?error=…` if it could not). A phone goes back to the app, by the page a browser needs to open a
 * custom scheme; a computer has no app, so it gets the same screen on the web.
 */
export function GET(request: Request): Response {
  // Fixed words only: the query string is never echoed into the page.
  const outcome = new URL(request.url).searchParams.has("error") ? "error=expired" : "result=verified";
  return isPhone(request)
    ? deepLinkInterstitial(`wordpoker://verify-email?${outcome}`)
    : new Response(null, { status: 303, headers: { location: `/verify-email?${outcome}`, "cache-control": "no-store" } });
}
