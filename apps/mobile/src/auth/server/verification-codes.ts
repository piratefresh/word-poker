import { emailOTP } from "better-auth/plugins/email-otp";

import { VERIFICATION_CODE_MINUTES } from "./email";

const { endpoints, ...plugin } = emailOTP({
  disableSignUp: true,
  otpLength: 6,
  expiresIn: VERIFICATION_CODE_MINUTES * 60,
  allowedAttempts: 3,
  storeOTP: "hashed",
  async sendVerificationOTP() {
    throw new Error("Only the existing verification email may send a code.");
  },
});

// Keep Better Auth's rate limits. Only verification has a public route. Creation is
// server-only, and sign-in, code delivery, password reset and email changes stay unmounted.
export const verificationCodes = {
  ...plugin,
  endpoints: {
    createVerificationOTP: endpoints.createVerificationOTP,
    verifyEmailOTP: endpoints.verifyEmailOTP,
  },
};
