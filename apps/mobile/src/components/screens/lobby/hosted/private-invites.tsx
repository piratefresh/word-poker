import { type Friend, type HostedTable } from "@wordpoker/contracts";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Text, View } from "react-native";

import { inviteToHostedTable } from "@/features/online/hosted/hosted-client";
import { getFriends } from "@/lib/friends/friends-client";
import { hostedInviteLink } from "@/lib/navigation/invite-link";
import { Choice, Message, s } from "./hosted-layout";

export function PrivateInvites({ table }: { table: HostedTable }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = table.code;
  if (!code) return null;

  const run = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the invite.");
    } finally {
      setBusy(false);
    }
  };
  const copy = () => run(async () => {
    if (!await Clipboard.setStringAsync(hostedInviteLink(code))) throw new Error("Share the code instead.");
    setCopied(true);
  });
  const chooseFriends = () => run(async () => setFriends(friends ? null : (await getFriends()).friends));
  const invite = (userId: string) => run(async () => {
    await inviteToHostedTable(table.id, userId);
    setSent((list) => [...list, userId]);
  });

  return (
    <View style={s.card}>
      <Text style={s.label}>Private · Invite only</Text>
      <View style={s.row}>
        <Choice label={copied ? "Link copied" : "Copy invite link"} onPress={copy} disabled={busy} testID="hosted-copy" />
        <Text selectable style={[s.heading, s.gold]} testID="hosted-invite-code">{code}</Text>
      </View>
      {table.hosting && <View style={s.options}>
        <Choice label={friends ? "Close friends list" : "Invite friends"} disabled={busy}
          onPress={chooseFriends} testID="hosted-invite-friends" />
      </View>}
      {friends?.length === 0 && <Text style={s.caption}>No friends yet. Share the link or code with someone.</Text>}
      {friends?.map((friend) => {
        const invited = sent.includes(friend.userId);
        return (
          <View style={s.row} key={friend.userId}>
            <Text style={[s.flex, s.text]}>{friend.name}</Text>
            <Choice label={invited ? "Invited" : "Invite"} testID={`hosted-invite-${friend.userId}`}
              onPress={() => invite(friend.userId)} disabled={busy || invited} />
          </View>
        );
      })}
      <Message error={error} />
    </View>
  );
}
