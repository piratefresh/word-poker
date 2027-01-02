/** @jest-environment node */
import { GET } from "@/app/api/auth/reset-password/[token]+api";
import { auth } from "./auth";

jest.mock("./auth", () => ({ auth: { handler: jest.fn() } }));
jest.mock("@/constants/links", () => ({ RESET_PASSWORD_DEEP_LINK: "wordpoker://reset-password" }));

const callback = "wordpoker://reset-password";
const link = "https://api.test/api/auth/reset-password/single-use";
const handler = jest.mocked(auth.handler);

beforeEach(() => {
  handler.mockReset();
});

it("validates a computer's reset link before taking it to the shared card", async () => {
  handler.mockResolvedValue(Response.redirect(`${callback}?token=single-use`));
  const response = await GET(new Request(`${link}?callbackURL=${encodeURIComponent(callback)}`));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/reset-password?token=single-use");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("sends an invalid link to the spent state without forwarding any token", async () => {
  handler.mockResolvedValue(Response.redirect(`${callback}?token=unused&error=INVALID_TOKEN`));
  const response = await GET(new Request(`${link}?callbackURL%3Dwordpoker%253A%252F%252Freset-password`));
  expect(response.headers.get("location")).toBe("/reset-password?error=INVALID_TOKEN");
});

it("keeps the app hand-off on phones and the standalone form for links without an app callback", async () => {
  handler.mockResolvedValue(Response.redirect(`${callback}?token=single-use`));
  const phone = await GET(new Request(`${link}?callbackURL=${encodeURIComponent(callback)}`, { headers: { "user-agent": "iPhone" } }));
  expect(await phone.text()).toContain(`${callback}?token=single-use`);
  const standalone = await GET(new Request(link));
  expect(await standalone.text()).toContain('autocomplete="new-password"');
  expect(handler).toHaveBeenCalledTimes(1);
});
