import { HOSTED_CODE_LENGTH, MAX_SEATS, isHostedCode, type HostedTable } from "@wordpoker/contracts";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CoinChip } from "@/components/chip/coin-chip";
import { fonts, nightLobby as night } from "@/constants/theme";
import { blindLabel, hostedTag, hostLine, startLabel, tablesForTab, type HostedTab } from "@/features/online/hosted/hosted-view";
import { useHostedTables } from "@/features/online/hosted/use-hosted-tables";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";
import { Choice, HostedLayout, Message, s } from "./hosted-layout";

const EMPTY: Record<HostedTab, string> = {
  Upcoming: "No tables scheduled yet. Pick a time and host the first one.",
  Live: "No hosted tables are live right now.",
  Mine: "Tables you host or register for will appear here.",
};

function TableCard({ table, now }: { table: HostedTable; now: number }) {
  const tag = hostedTag(table, now);
  const host = hostLine(table);
  const start = startLabel(table.startsAt);
  const buyIn = formatCoins(table.buyIn);
  const seats = `${table.seats.length}/${MAX_SEATS}`;
  const blinds = blindLabel(table.buyIn, table.format);
  const mode = `${table.format === "knockout" ? "Knockout · " : ""}${table.deal === "off" ? "Classic" : "Wild"}`;
  return (
    <Pressable accessibilityRole="button" testID={`hosted-table-${table.id}`} id={webTestID(`hosted-table-${table.id}`)}
      accessibilityLabel={`${table.name}, ${host}, ${start}, ${mode}, ${buyIn} Coins, seats ${seats}, blinds ${blinds}, ${tag ?? ""}`}
      onPress={() => router.push({
        pathname: "/hosted",
        // A private seat grants its holder the invite. Retain it when an unregister removes that seat.
        params: table.code ? { code: table.code } : { tableId: table.id },
      })}
      style={({ pressed }) => [s.card, pressed && s.pressed]}>
      <View style={s.row}>
        <View style={s.flex}>
          <Text style={s.label} numberOfLines={1}>{host}{table.visibility === "private" ? " · Private" : ""}</Text>
          <Text style={[s.heading, styles.name]} numberOfLines={2}>{table.name}</Text>
        </View>
        {tag && <Text style={[styles.tag, (tag === "Check in now" || tag === "Starts soon") && styles.soon]}>{tag}</Text>}
      </View>
      <Text style={s.text}>{start} <Text style={s.caption}>· {mode}</Text></Text>
      <View style={styles.facts}>
        <View style={styles.price}>
          <Text style={s.caption}>Buy-in</Text><CoinChip size={12} /><Text style={s.value}>{buyIn}</Text>
        </View>
        <Text style={s.caption}>Seats <Text style={s.value}>{seats}</Text></Text>
        <Text style={s.caption}>Blinds <Text style={s.value}>{blinds}</Text></Text>
      </View>
    </Pressable>
  );
}

function EnterCode() {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const open = () => {
    const normalized = code.trim().toUpperCase();
    if (!isHostedCode(normalized)) return setError(`Enter the ${HOSTED_CODE_LENGTH}-character invitation code.`);
    setError(null);
    router.push({ pathname: "/hosted", params: { code: normalized } });
  };
  return (
    <View style={s.group}>
      <View style={s.row}>
        <TextInput accessibilityLabel="Invite code" placeholder="Invite code" autoCapitalize="characters" autoCorrect={false}
          id={webTestID("hosted-code")} testID="hosted-code" value={code} onChangeText={setCode} onSubmitEditing={open} returnKeyType="go"
          placeholderTextColor="#86694e" style={[s.input, { flex: 1.8, minWidth: 0 }]} />
        <Choice label="Find table" onPress={open} testID="hosted-find" />
      </View>
      <Message error={error} />
    </View>
  );
}

export function HostedList({ back }: { back: () => void }) {
  const { page, error, now, refresh } = useHostedTables();
  const [tab, setTab] = useState<HostedTab>("Upcoming");
  const tables = tablesForTab(page?.tables ?? [], tab);
  return (
    <HostedLayout title="Hosted tables" label="Online" back={back} testID="hosted-list">
      <View style={s.options} accessibilityRole="tablist">
        {(["Upcoming", "Live", "Mine"] as const).map((name) => (
          <Choice key={name} tab label={name} onPress={() => setTab(name)} selected={tab === name}
            testID={`hosted-tab-${name.toLowerCase()}`} />
        ))}
      </View>
      {tab === "Upcoming" && <>
        <Pressable accessibilityRole="button" accessibilityLabel="Host a table" testID="hosted-create" id={webTestID("hosted-create")}
          onPress={() => router.push({ pathname: "/hosted", params: { create: "1" } })}
          style={({ pressed }) => [s.card, s.row, styles.create, pressed && s.pressed]}>
          <Text style={styles.plus}>+</Text>
          <View style={s.flex}>
            <Text style={[s.heading, s.gold]}>Host a table</Text>
            <Text style={s.caption}>Pick a time and invite friends or open it to everyone.</Text>
          </View>
        </Pressable>
        <EnterCode />
      </>}
      <Message error={error} />
      {error && <Choice label="Try again" onPress={refresh} testID="hosted-retry" />}
      {!error && !page && <Text style={s.caption}>Loading tables…</Text>}
      {!error && page && !tables.length && <Text style={[s.caption, s.center]}>{EMPTY[tab]}</Text>}
      {tables.map((table) => <TableCard key={table.id} table={table} now={now} />)}
    </HostedLayout>
  );
}

const styles = StyleSheet.create({
  name: { marginTop: 4 },
  create: { backgroundColor: "rgba(242,196,90,0.08)", borderColor: night.gold.ring, borderStyle: "dashed", borderWidth: 2 },
  plus: { color: night.gold.light, fontFamily: fonts.arcade, fontSize: 36, paddingHorizontal: 6 },
  facts: { borderTopWidth: 1, borderColor: night.border.subtle, paddingTop: 9, flexDirection: "row",
    justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 5 },
  price: { flexDirection: "row", alignItems: "center", gap: 4 },
  tag: { fontFamily: fonts.rubikSemiBold, color: night.status.open, borderRadius: 14, overflow: "hidden",
    backgroundColor: "rgba(143,209,158,0.16)", paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, textTransform: "uppercase" },
  soon: { backgroundColor: "rgba(242,196,90,0.18)", color: night.gold.light },
});
