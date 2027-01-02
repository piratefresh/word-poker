/** @jest-environment node */
import { GET } from "@/app/api/email-verified+api";

const follow = (query: string, agent: string) =>
  GET(new Request(`https://api.test/api/email-verified${query}`, { headers: { "user-agent": agent } }));

const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

it("opens the app on a phone", async () => {
  const page = await follow("", PHONE).text();
  expect(page).toContain('"wordpoker://verify-email?result=verified"');
});

it("shows a computer the same screen on the web", () => {
  const response = follow("", COMPUTER);
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/verify-email?result=verified");
});

it("says a link failed without repeating what the address said", async () => {
  expect(follow("?error=TOKEN_EXPIRED", COMPUTER).headers.get("location")).toBe("/verify-email?error=expired");
  const page = await follow("?error=%3Cscript%3Ealert(1)%3C/script%3E", PHONE).text();
  expect(page).toContain('"wordpoker://verify-email?error=expired"');
  expect(page).not.toContain("alert(1)");
});
