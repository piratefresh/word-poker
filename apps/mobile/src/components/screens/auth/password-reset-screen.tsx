import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Keyboard, View, type TextInput } from "react-native";

import { authClient } from "@/auth/client/auth-client";
import { RESET_PASSWORD_DEEP_LINK } from "@/constants/links";

import { MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT } from "./auth-form";
import { IdCheck, IdField, IdHolder, IdNote } from "./id-check";

const NETWORK_ERROR = "Could not reach the server — check your connection and try again.";
const signIn = () => router.replace("/sign-in");
const BACK = { label: "BACK TO SIGN IN", onPress: signIn };

/** The same blank ID and acknowledgement for every address, including unknown ones. */
export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    if (pending) return;
    setError(undefined);
    if (!email.trim()) {
      setEmailError("Enter your email.");
      return;
    }

    setPending(true);
    try {
      const { error: authError } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: RESET_PASSWORD_DEEP_LINK,
      });
      if (authError) {
        setError(authError.message ?? "Something went wrong. Please try again.");
        return;
      }
      Keyboard.dismiss();
      setSent(true);
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  };

  if (sent) {
    return (
      <IdCheck
        pose="check"
        title="Check your email."
        line="Look for your reset link."
        action={BACK}
        footer={{ label: "TRY AGAIN", onPress: () => { setEmail(""); setSent(false); } }}
      >
        <IdHolder>
          <IdNote>{`If ${email.trim()} has an account, we sent it a reset link. It expires in 30 minutes.`}</IdNote>
        </IdHolder>
      </IdCheck>
    );
  }

  return (
    <IdCheck
      pose="forgot"
      title="Forgot your password?"
      line="It happens. Put your email on your card."
      error={error}
      action={{ label: "SEND RESET LINK", onPress: submit, pending, pendingLabel: "SENDING…" }}
      footer={BACK}
    >
      <IdHolder>
        <IdField
          autoComplete="email"
          editable={!pending}
          error={emailError}
          keyboardType="email-address"
          label="Email"
          onChangeText={(value) => {
            setEmail(value);
            setEmailError(undefined);
            setError(undefined);
          }}
          onSubmitEditing={submit}
          placeholder="you@mail.com"
          returnKeyType="send"
          value={email}
        />
      </IdHolder>
    </IdCheck>
  );
}

/** A second link can arrive while this screen is still open. Don't carry over the first one's fields. */
export function ResetPasswordScreen() {
  const { token, error } = useLocalSearchParams<{ token?: string; error?: string }>();
  return typeof token === "string" && token && !error
    ? <NewPassword key={token} token={token} />
    : <SpentLink />;
}

function SpentLink() {
  return (
    <IdCheck
      pose="stop"
      title="That link is spent."
      line="I can send another one."
      action={{ label: "REQUEST ANOTHER", onPress: () => router.replace("/forgot-password") }}
      footer={BACK}
    >
      <IdHolder><IdNote>Reset links expire in 30 minutes and can only be used once.</IdNote></IdHolder>
    </IdCheck>
  );
}

function NewPassword({ token }: { token: string }) {
  const confirmation = useRef<TextInput>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordError, setPasswordError] = useState<string>();
  const [confirmError, setConfirmError] = useState<string>();
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<"editing" | "saving" | "spent" | "done">("editing");
  const pending = status === "saving";

  const submit = async () => {
    if (pending) return;
    setError(undefined);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(password ? PASSWORD_TOO_SHORT : "Create a password.");
      return;
    }
    if (password !== confirm) {
      setConfirmError("Those two passwords do not match.");
      return;
    }

    setStatus("saving");
    try {
      const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
      if (authError && authError.code !== "INVALID_TOKEN") {
        setError(authError.message ?? "Something went wrong. Please try again.");
        setStatus("editing");
        return;
      }
      Keyboard.dismiss();
      setStatus(authError ? "spent" : "done");
    } catch {
      setError(NETWORK_ERROR);
      setStatus("editing");
    }
  };

  if (status === "spent") return <SpentLink />;
  if (status === "done") {
    return (
      <IdCheck pose="in" title="Password updated." line="Go on through." action={{ label: "SIGN IN", onPress: signIn }}>
        <IdHolder><IdNote>Every other session on this account is signed out. Take your seat with the new password.</IdNote></IdHolder>
      </IdCheck>
    );
  }

  return (
    <IdCheck
      pose="listen"
      title="Pick a new password."
      line="Whisper it. I won't tell anyone."
      action={{ label: "SAVE PASSWORD", onPress: submit, pending, pendingLabel: "SAVING…" }}
      error={error}
      footer={{ label: "CANCEL", onPress: signIn }}
    >
      <View style={{ gap: 9 }}>
        <IdField
          autoComplete="new-password"
          editable={!pending}
          error={passwordError}
          label="New password"
          onChangeText={(value) => {
            setPassword(value);
            setPasswordError(undefined);
            setConfirmError(undefined);
            setError(undefined);
          }}
          onSubmitEditing={() => confirmation.current?.focus()}
          placeholder={`${MIN_PASSWORD_LENGTH} or more characters`}
          returnKeyType="next"
          submitBehavior="submit"
          secret
          value={password}
        />
        <IdField
          ref={confirmation}
          autoComplete="new-password"
          editable={!pending}
          error={confirmError}
          label="Same again"
          accessibilityLabel="Confirm password"
          onChangeText={(value) => {
            setConfirm(value);
            setConfirmError(undefined);
            setError(undefined);
          }}
          onSubmitEditing={submit}
          placeholder="Type it once more"
          returnKeyType="done"
          secret
          value={confirm}
        />
      </View>
    </IdCheck>
  );
}
