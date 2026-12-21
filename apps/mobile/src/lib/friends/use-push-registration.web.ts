/** The web build has no push; the in-app invite banner covers it (STO-585). */
export function usePushRegistration(_accountId: string | undefined): void {}

export function usePushDevice() { return "web" as const; }

export async function unregisterPush(): Promise<void> {}
