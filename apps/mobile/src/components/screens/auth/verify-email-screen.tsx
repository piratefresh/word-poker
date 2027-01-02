import { isPlaceholderEmail, WELCOME_GRANT } from "@wordpoker/contracts";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type TextInput } from "react-native";

import { authClient } from "@/auth/client/auth-client";
import { useResendVerification, VERIFICATION_LIMIT, VERIFICATION_OFFLINE } from "@/components/ui/verify-email-card";
import { fonts, layout } from "@/constants/theme";
import { rememberDestination } from "@/lib/navigation/pending-destination";
import { formatCoins } from "@/lib/ui/format";

import { paper } from "./auth-shell";
import { IdCheck, IdError, IdHolder, IdNote } from "./id-check";
import { VerificationCode } from "./verification-code";

const COINS = formatCoins(WELCOME_GRANT);
const PHOTO = require("@/assets/images/ui/v2/auth/id-photo.webp");
const WRONG_CODE = "That code doesn't match. Try again.";
// Better Auth permits three resend requests per minute.
const RESEND_INTERVAL_MS = 20_000;

type Player = { handle: string; email: string };
type Step = "code" | "verified" | "expired" | "attempts" | "spent";

/** Keep the new player's warm-up across a verification deep link, even if it remounts this route. */
let warmUpEmail: string | null = null;

function signInToResend() {
  rememberDestination({ pathname: "/verify-email", params: { error: "expired" } });
  router.replace("/sign-in");
}

export function VerifyEmailScreen() {
  const { result, error, next } = useLocalSearchParams<{ result?: string; error?: string; next?: string }>();
  const { data: session, refetch } = authClient.useSession();
  const user = session?.user;
  const email = user && !user.isAnonymous && !isPlaceholderEmail(user.email) ? user.email : null;
  const arrivedVerified = result === "verified" && !error;

  useEffect(() => {
    if (next === "warm-up" && email) warmUpEmail = email;
  }, [next, email]);

  // A link can be opened on another device, or while signed into a different account.
  const refresh = useEffectEvent(() => { void refetch(); });
  const stale = arrivedVerified && !!email && !user?.emailVerified;
  useEffect(() => {
    if (stale) refresh();
  }, [stale]);

  if (!email || !user) {
    return arrivedVerified ? (
      <IdCheck pose="in" title="You're in." line="Go on through."
        action={{ label: "SIGN IN", onPress: () => router.replace("/sign-in") }}>
        <IdHolder><IdNote>{`Your ${COINS} welcome coins are on their way. Go back to Word Poker, or sign in here.`}</IdNote></IdHolder>
      </IdCheck>
    ) : (
      <IdCheck pose="stop" title={error ? "That link is spent." : "Verify your email."} line="I need to see your ID."
        action={{ label: "SIGN IN", onPress: signInToResend }}>
        <IdHolder><IdNote>{"Sign in and we'll send you a new link."}</IdNote></IdHolder>
      </IdCheck>
    );
  }

  const player = { handle: user.displayUsername || user.name, email };
  const play = () => {
    const destination = warmUpEmail === email ? "/warm-up" : "/";
    warmUpEmail = null;
    router.replace(destination);
  };

  return (
    <CheckAccount key={`${email}:${error ?? ""}`} player={player} spent={!!error} play={play}
      verified={user.emailVerified} stale={stale} />
  );
}

function PlayerDetails({ player, verified = false }: { player: Player; verified?: boolean }) {
  return (
    <IdHolder photo={PHOTO}>
      <Text style={styles.name}>{player.handle}</Text>
      <Text style={styles.email}>{player.email}</Text>
      <Text style={styles.coins}>{verified ? `+${COINS} coins` : `${COINS} coins waiting`}</Text>
    </IdHolder>
  );
}

function CheckAccount({ player, spent, verified, stale, play }: {
  player: Player;
  spent: boolean;
  verified: boolean;
  stale: boolean;
  play: () => void;
}) {
  const { email, handle } = player;
  const input = useRef<TextInput>(null);
  const [step, setStep] = useState<Step>(spent ? "spent" : "code");
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string>();
  const [checking, setChecking] = useState(false);
  const { resend, resendVerification } = useResendVerification(email, RESEND_INTERVAL_MS);
  const sending = resend === "sending";
  const busy = checking || sending;
  const sent = resend === "sent";
  const resendLabel = sending ? "SENDING…" : checking ? "CHECKING…" : sent ? "SENT" : "SEND IT AGAIN";

  const send = async () => {
    if (busy) return;
    setError(undefined);
    const problem = await resendVerification();
    if (problem) {
      setError(problem);
    } else {
      setDigits("");
      setStep("code");
      input.current?.focus();
    }
  };

  const submit = async (otp: string) => {
    if (busy) return;
    setChecking(true);
    try {
      const { data, error: problem } = await authClient.emailOtp.verifyEmail({ email, otp });
      if (data?.status) {
        input.current?.blur();
        setStep("verified");
      } else if (problem?.code === "OTP_EXPIRED" || problem?.code === "TOO_MANY_ATTEMPTS") {
        input.current?.blur();
        setStep(problem.code === "OTP_EXPIRED" ? "expired" : "attempts");
      } else if (problem?.status === 429) {
        setError(VERIFICATION_LIMIT);
      } else {
        setError(problem?.code === "INVALID_OTP" ? WRONG_CODE : "Couldn't check that code. Try again.");
      }
    } catch {
      setError(VERIFICATION_OFFLINE);
    } finally {
      setDigits("");
      setChecking(false);
    }
  };

  // Keep one scene mounted when the session catches up with the code response.
  if (verified || step === "verified") {
    return (
      <IdCheck pose="in" title="You're in." line={`Go on through, ${handle}.`}
        action={{ label: "PLAY NOW", onPress: play }} stamp="VERIFIED">
        <PlayerDetails player={player} verified />
      </IdCheck>
    );
  }
  if (stale) {
    // The link doesn't identify its owner. Only stamp this player's ID once the session confirms it.
    return (
      <IdCheck pose="in" title="You're in." line="Go on through." action={{ label: "PLAY NOW", onPress: play }}>
        <IdHolder photo={PHOTO}>
          <IdNote>{`The ${COINS} welcome coins go to the account whose email you verified.`}</IdNote>
        </IdHolder>
      </IdCheck>
    );
  }
  if (step !== "code") {
    const link = step === "spent";
    return (
      <IdCheck
        pose="stop"
        title={link ? "That link is spent." : step === "expired" ? "That code's expired." : "Too many tries."}
        line={link ? "Verification links last one hour." : "Not a problem. I'll send a fresh one."}
        stamp="EXPIRED"
        action={{ label: link ? "SEND A NEW LINK" : "SEND A NEW CODE", onPress: send, pending: sending, pendingLabel: "SENDING…" }}
        error={error}
        footer={{ label: "PLAY NOW, VERIFY LATER", onPress: play }}
      >
        <PlayerDetails player={player} />
      </IdCheck>
    );
  }

  return (
    <IdCheck pose="check" wrongCode={error === WRONG_CODE} title="Check your email." line="Read me the six numbers.">
      <View style={styles.account}>
        <Text style={[styles.name, styles.small]}>{handle}</Text>
        <Text style={styles.email}>{email}</Text>
      </View>
      <VerificationCode ref={input} value={digits} error={error} busy={busy} onComplete={submit}
        onChange={(value) => { setDigits(value); setError(undefined); }} />
      {error && <IdError message={error} />}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={resendLabel} accessibilityLiveRegion="polite"
          accessibilityState={{ disabled: busy || sent, busy }} disabled={busy || sent} style={styles.link} onPress={send}>
          <Text style={styles.linkText}>{resendLabel}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" accessibilityHint="Verify later" onPress={play} style={styles.link}>
          <Text style={[styles.linkText, styles.right]}>PLAY NOW</Text>
        </Pressable>
      </View>
    </IdCheck>
  );
}

const styles = StyleSheet.create({
  name: { maxWidth: "100%", fontFamily: fonts.arcade, fontSize: 27, lineHeight: 32, textTransform: "uppercase", color: paper.ink },
  small: { fontSize: 20, lineHeight: 23 },
  email: { maxWidth: "100%", fontFamily: fonts.rubikMedium, fontSize: 14, lineHeight: 18, color: paper.ink },
  coins: { fontFamily: fonts.rubikSemiBold, fontSize: 16, lineHeight: 20, marginTop: 10, color: paper.ink },
  account: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 10, marginBottom: -3 },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: -5, paddingBottom: 16 },
  link: { minHeight: layout.minTouch, justifyContent: "center", maxWidth: "45%" },
  linkText: { fontFamily: fonts.arcade, color: "#7c1f33", fontSize: 16 },
  right: { textAlign: "right" },
});
