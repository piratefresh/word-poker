import {
  DEFAULT_PRIZE_SPLIT, HOSTED_BUY_INS, MAX_SEATS, PRIZE_SPLIT_PRESETS, ROOM_NAME_MAX_LENGTH, validateHostedTable,
  type HostedTableOptions,
} from "@wordpoker/contracts";
import { KNOCKOUT_HANDS_PER_LEVEL, KNOCKOUT_STARTING_STACK } from "@wordpoker/game-rules";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { nightLobby as night } from "@/constants/theme";
import { scheduleTable } from "@/features/online/hosted/hosted-client";
import { blindLabel, localFields, ordinal, splitProblem, utcStart } from "@/features/online/hosted/hosted-view";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";
import { NightLobbyButton } from "../night-lobby-button";
import { Choice, HostedLayout, Message, s } from "./hosted-layout";
import { ScheduleField } from "./schedule-field";

const PRESETS = [
  ["winner-takes-all", "Winner takes all"],
  ["70-30", "70/30"],
  ["50-30-20", "50/30/20"],
] as const;

interface HostFormProps {
  back: () => void;
  scheduled: (id: string) => void;
}

export function HostForm({ back, scheduled }: HostFormProps) {
  const [name, setName] = useState("");
  const [start, setStart] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(20, 0, 0, 0);
    return localFields(tomorrow);
  });
  const [buyIn, setBuyIn] = useState<HostedTableOptions["buyIn"]>(250);
  const [visibility, setVisibility] = useState<HostedTableOptions["visibility"]>("private");
  const [deal, setDeal] = useState<HostedTableOptions["deal"]>("off");
  const [format, setFormat] = useState<HostedTableOptions["format"]>("cash");
  const [preset, setPreset] = useState<keyof typeof PRIZE_SPLIT_PRESETS | "custom">("50-30-20");
  const [custom, setCustom] = useState(() => DEFAULT_PRIZE_SPLIT.map(String));
  const [busy, setBusy] = useState(false);
  const split = format === "cash" ? [] : preset === "custom" ? custom.map((share) => share.trim() ? Number(share) : NaN)
    : [...PRIZE_SPLIT_PRESETS[preset]];
  const splitError = format === "knockout" ? splitProblem(split) : null;
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const startsAt = utcStart(start.day, start.time);
    const result = validateHostedTable({ name, startsAt, buyIn, visibility, deal, format, split }, Date.now());
    if (!result.ok) return setError(result.error);
    setError(null);
    setBusy(true);
    try {
      scheduled(await scheduleTable(result.options));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't schedule this table.");
      setBusy(false);
    }
  };

  return (
    <HostedLayout title="Host a table" label="New hosted table" back={back} testID="hosted-form"
      footer={<>
        <Message error={error} />
        <NightLobbyButton label={busy ? "Scheduling…" : "Schedule table"} onPress={submit}
          busy={busy} disabled={busy || splitError !== null} testID="hosted-schedule" />
      </>}>
      <View style={s.group}>
        <Text style={s.label}>Name</Text>
        <TextInput id={webTestID("hosted-name")} testID="hosted-name" accessibilityLabel="Table name" value={name} maxLength={ROOM_NAME_MAX_LENGTH}
          style={s.input} onChangeText={setName} placeholder="Friday Word Night" placeholderTextColor="#86694e"
          returnKeyType="done" selectionColor={night.cream.edge} />
      </View>
      <View style={s.options}>
        <ScheduleField mode="date" label="Day" value={start.day} onChange={(day) => setStart({ ...start, day })} />
        <ScheduleField mode="time" label="Start time" day={start.day} value={start.time} onChange={(time) => setStart({ ...start, time })} />
      </View>
      <Text style={s.caption}>Your time · {Intl.DateTimeFormat().resolvedOptions().timeZone}</Text>
      <View style={s.group}>
        <Text style={s.label}>Buy-in · Coins</Text>
        <View style={s.options}>
          {HOSTED_BUY_INS.map((stake) => (
            <Choice key={stake} label={formatCoins(stake)} selected={stake === buyIn}
              onPress={() => setBuyIn(stake)} testID={`hosted-stake-${stake}`} />
          ))}
        </View>
        <Text style={s.caption}>{MAX_SEATS} seats · Blinds {blindLabel(buyIn, format)}</Text>
      </View>
      <View style={s.group}>
        <Text style={s.label}>Who can join</Text>
        <View style={s.options}>
          <Choice label="Public" sub="Anyone in the lobby" selected={visibility === "public"}
            testID="hosted-public" onPress={() => setVisibility("public")} />
          <Choice label="Private" sub="Link or code only" selected={visibility === "private"}
            testID="hosted-private" onPress={() => setVisibility("private")} />
        </View>
      </View>
      <View style={s.group}>
        <Text style={s.label}>Rules</Text>
        <View style={s.options}>
          <Choice label="Classic" selected={deal === "off"} testID="hosted-classic" onPress={() => setDeal("off")} />
          <Choice label="Wild" selected={deal === "choose3"} testID="hosted-wild" onPress={() => setDeal("choose3")} />
        </View>
      </View>
      <View style={s.group}>
        <Text style={s.label}>Format</Text>
        <View style={s.options}>
          <Choice label="Cash table" sub="Play hands for Coins" selected={format === "cash"}
            testID="hosted-cash" onPress={() => setFormat("cash")} />
          <Choice label="Knockout" sub="Last seat standing" selected={format === "knockout"}
            testID="hosted-knockout" onPress={() => setFormat("knockout")} />
        </View>
        {format === "knockout" && <Text style={s.caption}>
          Every seat starts on {formatCoins(KNOCKOUT_STARTING_STACK)} chips. Blinds rise every {KNOCKOUT_HANDS_PER_LEVEL} hands.
          No re-buys. The buy-ins make the prize pool. CPUs never take a prize.
        </Text>}
      </View>
      {format === "knockout" && <View style={s.group}>
        <Text style={s.label}>Prize split</Text>
        <View style={s.options}>
          {PRESETS.map(([key, label]) => (
            <Choice key={key} label={label} selected={preset === key} testID={`hosted-split-${key}`} onPress={() => setPreset(key)} />
          ))}
          <Choice label="Custom" selected={preset === "custom"} testID="hosted-split-custom" onPress={() => setPreset("custom")} />
        </View>
        {preset === "custom" && <>
          <Text style={s.caption}>Paid places</Text>
          <View style={s.options}>
            {Array.from({ length: MAX_SEATS }, (_, index) => index + 1).map((places) => (
              <Choice key={places} label={String(places)} selected={custom.length === places} testID={`hosted-places-${places}`}
                onPress={() => setCustom(Array.from({ length: places }, (_, place) => custom[place] ?? ""))} />
            ))}
          </View>
          <View style={s.options}>
            {custom.map((share, place) => (
              <View key={place} style={[s.flex, s.group]}>
                <Text style={s.caption}>{ordinal(place + 1)} %</Text>
                <TextInput id={webTestID(`hosted-share-${place + 1}`)} testID={`hosted-share-${place + 1}`}
                  accessibilityLabel={`${ordinal(place + 1)} place percentage`} value={share} keyboardType="number-pad"
                  maxLength={3} style={s.input} selectionColor={night.cream.edge}
                  onChangeText={(text) => setCustom(custom.map((old, index) => index === place ? text : old))} />
              </View>
            ))}
          </View>
        </>}
        {splitError && <Text style={s.error} accessibilityLiveRegion="polite" testID="hosted-split-error">{splitError}</Text>}
      </View>}
      <Text style={s.caption}>Hosting is free. Register separately to play. If at least one player checks in, CPU players fill the empty seats.</Text>
    </HostedLayout>
  );
}
