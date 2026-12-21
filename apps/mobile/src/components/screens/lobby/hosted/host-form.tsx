import { HOSTED_BUY_INS, MAX_SEATS, ROOM_NAME_MAX_LENGTH, validateHostedTable, type HostedTableOptions } from "@wordpoker/contracts";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { nightLobby as night } from "@/constants/theme";
import { scheduleTable } from "@/features/online/hosted/hosted-client";
import { blindLabel, localFields, utcStart } from "@/features/online/hosted/hosted-view";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";
import { NightLobbyButton } from "../night-lobby-button";
import { Choice, HostedLayout, Message, s } from "./hosted-layout";
import { ScheduleField } from "./schedule-field";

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const startsAt = utcStart(start.day, start.time);
    const result = validateHostedTable({ name, startsAt, buyIn, visibility, deal }, Date.now());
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
          busy={busy} testID="hosted-schedule" />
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
        <Text style={s.caption}>{MAX_SEATS} seats · Blinds {blindLabel(buyIn)}</Text>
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
      <Text style={s.caption}>Hosting is free. Register separately to play. If at least one player checks in, CPU players fill the empty seats.</Text>
    </HostedLayout>
  );
}
