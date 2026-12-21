/** Better Auth validates even optional columns before serving the first request. */
export function userFields(hostedTables: boolean) {
  const fields = {
    notifyTableInvite: { type: "boolean", defaultValue: true, required: false },
    notifyFriendRequest: { type: "boolean", defaultValue: true, required: false },
    notifyFriendOnline: { type: "boolean", defaultValue: false, required: false },
    notifyNudge: { type: "boolean", defaultValue: true, required: false },
    // Set only by the server after it verified a Game Center or Google identity (STO-593).
    primaryIdentityVerified: { type: "boolean", defaultValue: false, required: false, input: false },
  } as const;
  if (!hostedTables) return fields;
  return { ...fields, notifyHostedTables: { type: "boolean", defaultValue: true, required: false } } as const;
}
