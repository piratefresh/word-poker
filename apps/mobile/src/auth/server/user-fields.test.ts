import { userFields } from "./user-fields";

test("sign-in needs no hosted column until the server enables hosted tables", () => {
  const disabled = userFields(false);
  expect(disabled).not.toHaveProperty("notifyHostedTables");
  expect(disabled.notifyTableInvite.defaultValue).toBe(true);
  expect(disabled.primaryIdentityVerified.input).toBe(false);

  expect(userFields(true)).toEqual({
    ...disabled,
    notifyHostedTables: { type: "boolean", defaultValue: true, required: false },
  });
});
