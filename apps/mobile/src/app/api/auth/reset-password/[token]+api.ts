import { auth } from "@/auth/server/auth";
import { isPhone, normalizePasswordResetRequest } from "@/auth/server/auth-request";
import {
  deepLinkInterstitial,
  webResetPasswordPage,
} from "@/auth/server/reset-password-web";
import { RESET_PASSWORD_DEEP_LINK } from "@/constants/links";

/** The reset token is the final path segment: `/api/auth/reset-password/<token>`. */
function tokenFromRequest(request: Request): string | null {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const last = segments.at(-1);
  return last && segments.at(-2) === "reset-password" ? last : null;
}

/**
 * This specific route takes precedence over the general Better Auth catch-all.
 * The mail's http button lands here so any mail client can follow it; where it
 * goes next depends on the device.
 *
 * - Phone: let Better Auth validate the token and produce its `wordpoker://`
 *   redirect (repairing the Gmail-mangled query first), then serve that as an
 *   interstitial so the app reliably opens.
 * - Desktop: open the same card on the web. Keep the standalone form for links
 *   without the app's callback.
 */
export const GET = async (request: Request): Promise<Response> => {
  const normalized = normalizePasswordResetRequest(request);
  const phone = isPhone(request);
  if (phone || new URL(normalized.url).searchParams.get("callbackURL") === RESET_PASSWORD_DEEP_LINK) {
    const response = await auth.handler(normalized);
    const location = response.headers.get("location");

    // Better Auth answers a valid (or invalid) token with a 3xx to the app's
    // custom scheme. Wrap only that; pass any other response through unchanged.
    if (
      response.status >= 300 &&
      response.status < 400 &&
      location &&
      !/^https?:/i.test(location)
    ) {
      if (phone) return deepLinkInterstitial(location);
      const params = new URL(location).searchParams;
      const token = params.get("token");
      const outcome = token && !params.has("error") ? `token=${encodeURIComponent(token)}` : "error=INVALID_TOKEN";
      return new Response(null, {
        status: 303,
        headers: { location: `/reset-password?${outcome}`, "cache-control": "no-store", "referrer-policy": "no-referrer" },
      });
    }

    return response;
  }

  const token = tokenFromRequest(request);

  if (!token) {
    return auth.handler(normalized);
  }

  return webResetPasswordPage(token);
};
