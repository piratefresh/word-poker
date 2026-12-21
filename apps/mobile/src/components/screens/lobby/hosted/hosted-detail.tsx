import { KNOCKOUT_HANDS_PER_LEVEL, KNOCKOUT_STARTING_STACK, knockoutBlinds } from "@wordpoker/game-rules";
import { MAX_SEATS, hostedTableWindow, type HostedSignupRequest, type HostedTable } from "@wordpoker/contracts";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { fonts, nightLobby as night } from "@/constants/theme";
import { changeSignup, type TableLookup } from "@/features/online/hosted/hosted-client";
import { blindLabel, countdown, hostLine, knockoutPayouts, startLabel } from "@/features/online/hosted/hosted-view";
import { useHostedTables } from "@/features/online/hosted/use-hosted-tables";
import { joinTable, useRoomSession } from "@/features/online/room-session";
import { useQuests } from "@/lib/quests/quests-provider";
import { formatCoins } from "@/lib/ui/format";
import { NightLobbyButton } from "../night-lobby-button";
import { Choice, HostedLayout, Message, s } from "./hosted-layout";
import { HostedReminder } from "./hosted-reminder";
import { HostedSeats } from "./hosted-seats";
import { PrivateInvites } from "./private-invites";

interface DetailProps {
  lookup: TableLookup;
  back: () => void;
}

function TableFacts({ table, now, busy, onRemind }: {
  table: HostedTable; now: number; busy: boolean; onRemind?: () => void;
}) {
  const label = table.status === "open" ? "Playing now" : table.status === "cancelled" ? "Cancelled"
    : table.status === "done" ? "Finished" : Date.parse(table.startsAt) <= now ? "Opening table…"
      : `Starts in ${countdown(table.startsAt, now)}`;
  const knockout = table.format === "knockout";
  const opening = knockoutBlinds(1);
  const payouts = knockoutPayouts(table.buyIn, table.split, table.seats.length);
  return (
    <>
      <View style={s.row}>
        <Text style={s.text}>{knockout ? "Knockout · " : ""}{table.deal === "off" ? "Classic" : "Wild"} · {table.visibility === "private" ? "Private" : "Public"}</Text>
        <Text style={s.caption}>{MAX_SEATS} seats</Text>
      </View>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.flex}>
            <Text style={s.label}>{startLabel(table.startsAt)}</Text>
            <Text style={[s.heading, s.gold, styles.starts]} testID="hosted-start">{label}</Text>
          </View>
          <View>
            <Text style={[s.heading, s.center]}>{table.interestedCount}</Text>
            <Text style={s.caption}>interested</Text>
          </View>
        </View>
        {onRemind && <HostedReminder table={table} busy={busy} onChange={onRemind} />}
      </View>
      <View style={s.row}>
        {[
          ["Buy-in", formatCoins(table.buyIn)],
          ["Seats", `${table.seats.length}/${MAX_SEATS}`],
          ["Blinds", knockout ? `${opening.smallBlind}/${opening.bigBlind}` : blindLabel(table.buyIn)],
        ].map(([title, value]) => (
          <View key={title} style={[s.card, s.flex, styles.fact]}>
            <Text style={s.label}>{title}</Text>
            <Text style={s.value}>{value}</Text>
          </View>
        ))}
      </View>
      {knockout && (
        <View style={s.card} testID="hosted-knockout-split">
          <Text style={s.label}>Prize split</Text>
          <Text style={s.text} testID="hosted-knockout-pool">
            Prize pool {table.status === "done" ? "" : "so far "}· {formatCoins(payouts.pool)} Coins ({table.seats.length} × {formatCoins(table.buyIn)})
          </Text>
          {payouts.places.map((place) => <Text key={place} style={s.text}>{place}</Text>)}
          <Text style={s.caption}>Every seat starts on {formatCoins(KNOCKOUT_STARTING_STACK)} chips. Blinds rise every {KNOCKOUT_HANDS_PER_LEVEL} hands. No re-buys. The buy-ins make the prize pool. CPUs never take a prize.</Text>
          <Text style={s.caption} testID="hosted-knockout-solo">With only one player, a Knockout earns no XP, quests or VIP Points.</Text>
        </View>
      )}
    </>
  );
}

function goToRoom(roomId: string) {
  router.replace({ pathname: "/online/[roomId]", params: { roomId } });
}

export function HostedDetail({ lookup, back }: DetailProps) {
  const { page, now, error, refresh } = useHostedTables(lookup);
  const { refreshCoins } = useQuests();
  const session = useRoomSession();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState(true);
  const table = page?.tables[0];
  const mine = table?.seats.find((seat) => seat.mine);
  const occupied = (session.status === "joining" || session.status === "seated") && session.roomId !== table?.roomId;
  const openRoom = !busy && !occupied && table?.status === "open" && mine?.checkedIn ? table.roomId : null;

  // The server has opened the prepaid seat. Never submit a second buy-in from the waiting screen.
  useEffect(() => {
    if (openRoom) goToRoom(openRoom);
  }, [openRoom]);

  if (!table) return (
    <HostedLayout title="Hosted table" label="Online" back={back} testID="hosted-loading">
      {error ? <>
        <Message error={error} />
        <View style={s.row}><Choice label="Try again" onPress={refresh} testID="hosted-retry" /></View>
      </> : <Text style={s.caption}>Loading table…</Text>}
    </HostedLayout>
  );

  const window = hostedTableWindow(table.startsAt, now);
  const active = table.status === "scheduled" && window !== "started";
  const checking = active && window === "check-in" && !!mine && !table.pending;
  const full = table.seats.length >= MAX_SEATS;
  const send = async (action: HostedSignupRequest["action"]) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setFailure(null);
    const target = { tableId: table.id, ...(table.code && { code: table.code }) };
    try {
      const result = await changeSignup(action === "interested"
        ? { ...target, action, interested: !table.interested }
        : action === "reminder" ? { ...target, action, reminder: !table.reminder }
        : { ...target, action, version: table.version });
      if (action === "unregister") setNotice(result.pending ? "Your refund is processing." : "Your buy-in was refunded.");
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Couldn't update your registration.");
    } finally {
      if (action === "register" || action === "unregister") await refreshCoins();
      await refresh();
      setBusy(false);
    }
  };

  const status = <Message error={failure ?? error} />;
  if (checking && (checkIn || mine.checkedIn)) {
    return (
      <HostedLayout title={table.name} label="Check-in open" back={mine.checkedIn ? back : () => setCheckIn(false)}
        testID="hosted-check-in-screen" footer={<>
          {status}
          {mine.checkedIn ? (
            <View style={s.card}>
              <Text style={[s.heading, s.good, s.center]} testID="hosted-checked-in">You’re checked in</Text>
              <Text style={[s.caption, s.center]}>{occupied
                ? "Leave your other table before the start. You’ll have one minute to connect."
                : "Stay here to join automatically. If you don’t connect within a minute of opening, you’ll get a refund."}</Text>
            </View>
          ) : <NightLobbyButton label="Check in" testID="hosted-check-in" busy={busy} onPress={() => send("check-in")} />}
        </>}>
        <Text style={styles.clock} testID="hosted-countdown">{countdown(table.startsAt, now)}</Text>
        <Text style={[s.caption, s.center]}>Until the deal · {startLabel(table.startsAt)}</Text>
        <HostedSeats table={table} checkIn />
        <Text style={[s.caption, s.center]}>Players who miss check-in get their buy-in back. A CPU player takes their seat.</Text>
      </HostedLayout>
    );
  }

  const roomId = table.roomId;
  const buyLiveSeat = async () => {
    if (!roomId || busy || occupied || !table.joinable || mine || table.format === "knockout") return;
    setFailure(null);
    setBusy(true);
    try {
      await joinTable(roomId, table);
      goToRoom(roomId);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Couldn't take this seat.");
      await refresh();
      setBusy(false);
    }
  };
  const footer = <>
    {status}
    {notice && <Text style={[s.good, s.center]} accessibilityLiveRegion="polite">{notice}</Text>}
    {active && !mine && !full && (
      <Text style={[s.caption, s.center]}>
        {window === "upcoming" ? "Pay now. Unregister for a refund until 10 min before play."
          : "Pay now and check in before the start. Unregister is closed."}
      </Text>
    )}
    {!active ? (
      table.status === "open" && roomId ? (
        occupied ? <Text style={[s.text, s.center]}>Leave your current table before taking another seat.</Text>
        : mine ? <NightLobbyButton label="Open table" onPress={() => goToRoom(roomId)} testID="hosted-open" />
        : table.format === "knockout" ? <Text style={[s.text, s.center]}>This Knockout has started. Entries are closed.</Text>
        : <NightLobbyButton testID="hosted-buy-live" busy={busy} disabled={!table.joinable || busy}
            label={full ? "Table full" : !table.joinable ? "Join between hands" : `Join · ${formatCoins(table.buyIn)} Coins`}
            onPress={buyLiveSeat} />
      ) : <Text style={[s.text, s.center]}>{table.status === "scheduled" ? "Waiting for the table to open…"
        : table.status === "cancelled" ? "Table cancelled. Unused buy-ins are refunded." : "This table has finished."}</Text>
    ) : table.pending ? (
      <Text style={[s.text, s.center]}>Confirming your buy-in…</Text>
    ) : checking ? (
      <NightLobbyButton label="Go to check-in" testID="hosted-go-check-in" onPress={() => setCheckIn(true)} />
    ) : mine ? (
      <View style={s.row}>
        <Text style={[s.heading, s.good, s.flex]} testID="hosted-registered">You’re registered</Text>
        <Choice label="Unregister" onPress={() => send("unregister")} disabled={busy} testID="hosted-unregister" />
      </View>
    ) : (
      <View style={s.row}>
        <Choice label={table.interested ? "Interested" : "Interested?"} selected={table.interested}
          onPress={() => send("interested")} disabled={busy} testID="hosted-interested" />
        <View style={styles.register}>
          <NightLobbyButton label={full ? "Table full" : `Register · ${formatCoins(table.buyIn)}`}
            accessibilityLabel={full ? "Table full" : `Register for ${formatCoins(table.buyIn)} Coins`}
            onPress={() => send("register")} disabled={full || busy} testID="hosted-register" />
        </View>
      </View>
    )}
  </>;

  const cpu = MAX_SEATS - table.seats.length;
  return (
    <HostedLayout title={table.name} label={hostLine(table)} back={back} footer={footer} testID="hosted-detail">
      <TableFacts table={table} now={now} busy={busy}
        onRemind={active && window === "upcoming" ? () => send("reminder") : undefined} />
      <HostedSeats table={table} checkIn={false} />
      {table.status === "open" && !mine && !full && table.format !== "knockout" && (
        <Text style={s.caption}>Join between hands with your own buy-in. You take an open seat first, then a CPU seat. You can win or lose Coins against CPUs.</Text>
      )}
      {active && <>
        <Text style={s.caption}>{table.seats.length} human {table.seats.length === 1 ? "seat" : "seats"} held · {cpu} expected CPU {cpu === 1 ? "seat" : "seats"}. {table.format === "knockout" ? "CPUs play for places but never take a prize." : "You can win or lose Coins against CPU players."}</Text>
        {table.visibility === "private" && <PrivateInvites table={table} />}
        <Text style={s.caption}>{table.format === "knockout" ? "Your buy-in goes into the prize pool." : "Your buy-in becomes your Table Stack at the start."} Check-in opens 10 minutes before play and closes refunds.</Text>
        <Text style={s.caption}>Miss check-in and you get a refund but lose your seat. If nobody checks in, the table is cancelled.</Text>
      </>}
    </HostedLayout>
  );
}

const styles = StyleSheet.create({
  fact: { gap: 4, paddingHorizontal: 10, paddingVertical: 10 },
  register: { flex: 1.65 },
  starts: { marginTop: 5, fontSize: 24 },
  clock: { color: night.gold.light, fontFamily: fonts.arcade, fontSize: 68, textAlign: "center", marginTop: 18 },
});
