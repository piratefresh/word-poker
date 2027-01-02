import { isPlaceholderEmail, WELCOME_GRANT } from "@wordpoker/contracts";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { AuthSign, FooterLine, FooterLines, SignNote, SignSubmit } from "./auth-sign";
import { authClient } from "@/auth/client/auth-client";
import { RESEND_FAILED, useResendVerification } from "@/components/ui/verify-email-card";
import { rememberDestination } from "@/lib/navigation/pending-destination";
import { formatCoins } from "@/lib/ui/format";

const COINS = formatCoins(WELCOME_GRANT);

/** A new player still owes the warm-up a visit, even if the mailed link reopened this screen meanwhile. */
let warmUpNext = false;

function play() {
  const next = warmUpNext ? "/warm-up" : "/";
  warmUpNext = false;
  router.replace(next);
}

/** Lands back here after the sign-in, where the account's own address can be mailed. */
function signInToResend() {
  rememberDestination({ pathname: "/verify-email", params: { error: "expired" } });
  router.replace("/sign-in");
}

const RESEND = {
  idle: { text: "Nothing there?", cta: "RESEND" },
  sending: { text: "Nothing there?", cta: "SENDING…" },
  sent: { text: "Look in spam too.", cta: "SENT" },
  failed: { text: "Nothing there?", cta: "TRY AGAIN" },
} as const;

/**
 * Where a new account is told about the verification mail, and where that mail's link lands
 * (`?result=verified`, or `?error=…` for a link that is too old or broken). Playing never waits on
 * it: only the welcome coins do.
 */
export function VerifyEmailScreen() {
  const { result, error, next } = useLocalSearchParams<{ result?: string; error?: string; next?: string }>();
  const { data: session, refetch } = authClient.useSession();
  const email = session && !isPlaceholderEmail(session.user.email) ? session.user.email : null;
  const sessionVerified = !!email && session?.user.emailVerified === true;
  const arrivedVerified = result === "verified" && !error;
  const { resend, resendVerification } = useResendVerification(email ?? "");

  useEffect(() => {
    if (next === "warm-up") warmUpNext = true;
  }, [next]);

  // The link was followed outside this session, so its own copy still says unverified.
  const stale = arrivedVerified && !!email && !sessionVerified;
  useEffect(() => {
    if (stale) void refetch();
    // Once per arrival: a link for another account leaves this session unverified for good.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);

  if (sessionVerified || arrivedVerified) {
    return (
      <AuthSign
        greeting="You're verified."
        sub={
          session
            ? `Your ${COINS} welcome coins are on their way to your Wallet.`
            : `Your ${COINS} welcome coins are on their way. Go back to Word Poker, or sign in here.`
        }
      >
        <SignSubmit
          label={session ? "PLAY NOW" : "SIGN IN"}
          onPress={session ? play : () => router.replace("/sign-in")}
        />
      </AuthSign>
    );
  }

  if (!email) {
    return (
      <AuthSign
        greeting={error ? "That link is spent." : "Verify your email."}
        sub="Sign in and we'll send you a new link."
      >
        <SignSubmit label="SIGN IN" onPress={signInToResend} />
      </AuthSign>
    );
  }

  if (error && resend !== "sent") {
    return (
      <AuthSign
        footer={<FooterLines><FooterLine cta="PLAY NOW" onPress={play} text="Do it later?" /></FooterLines>}
        greeting="That link is spent."
        sub={`Verification links last one hour. We'll send a new one to ${email}.`}
      >
        {resend === "failed" ? <SignNote error>{RESEND_FAILED}</SignNote> : null}
        <SignSubmit
          label="SEND A NEW LINK"
          onPress={resendVerification}
          pending={resend === "sending"}
          pendingLabel="SENDING…"
        />
      </AuthSign>
    );
  }

  return (
    <AuthSign
      footer={
        <FooterLines>
          <FooterLine
            {...RESEND[resend]}
            disabled={resend === "sending" || resend === "sent"}
            onPress={resendVerification}
          />
        </FooterLines>
      }
      greeting="Check your email."
      sub={`We sent a link to ${email}. Open it within an hour to claim ${COINS} coins.`}
    >
      {resend === "failed" ? <SignNote error>{RESEND_FAILED}</SignNote> : null}
      <SignSubmit label="PLAY NOW" onPress={play} />
    </AuthSign>
  );
}
