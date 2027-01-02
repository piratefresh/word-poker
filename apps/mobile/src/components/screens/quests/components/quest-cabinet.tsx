import type { QuestId } from "@wordpoker/contracts";
import { ScrollView, StyleSheet, View } from "react-native";

import type { QuestTvData } from "../quest-tvs";
import { BULB_STRIP, type QuestsLayout } from "../quests-layout";
import { BulbStrip } from "./bulb-strip";
import { QuestTv } from "./quest-tv";
import { TableMessage } from "./table-message";

interface QuestCabinetProps {
  readonly quests: readonly QuestTvData[];
  readonly layout: QuestsLayout["tvs"];
  readonly justPaid?: readonly QuestId[];
}

/** Every quest in one tall cabinet of TVs, in rows so the reading order is the order on screen. */
export function QuestCabinet({ quests, layout, justPaid = [] }: QuestCabinetProps) {
  if (quests.length === 0) return <TableMessage testID="quests-empty" title="No quests available" />;

  const { columns, gap, padding, text, width } = layout;
  // On a phone the quest closest to paying gets a large TV of its own.
  const lead = columns === 2 && !quests[0].done && quests[0].progress > 0 ? 1 : 0;
  const rows = lead ? [quests.slice(0, 1)] : [];
  for (let index = lead; index < quests.length; index += columns) rows.push(quests.slice(index, index + columns));
  const room = width - 2 * padding;
  const tvWidth = (room - (columns - 1) * gap) / columns;

  return (
    <ScrollView
      accessibilityLabel="Quest TVs"
      contentContainerStyle={styles.content}
      style={styles.scroll}
      // The TVs aren't controls, so the cabinet itself takes the keyboard's focus to scroll.
      tabIndex={0}
      testID="quest-table"
    >
      <View style={{ width, minHeight: layout.minHeight(rows.length), paddingVertical: gap, paddingHorizontal: padding, rowGap: gap }}>
        {(["left", "right"] as const).map((edge) => (
          <BulbStrip key={edge} style={[styles.bulbs, { [edge]: padding - BULB_STRIP - 6 }]} />
        ))}
        {rows.map((row, index) => {
          const large = index < lead;
          return (
            <View key={row[0].id} style={[styles.row, { columnGap: gap }]}>
              {row.map((quest) => (
                <View key={quest.id} style={[styles.frame, { width: large ? room : tvWidth }]}>
                  <QuestTv justPaid={justPaid.includes(quest.id)} large={large} quest={quest} style={[styles.glass, { minHeight: text * (large ? 11.4 : 10) }]} text={text} />
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { flexGrow: 1, alignItems: "center" },
  bulbs: { position: "absolute", top: 0, bottom: 0 },
  row: { flexGrow: 1, flexDirection: "row", justifyContent: "center" },
  /** The model's gold frame: lit along the top, and a lip lit along the bottom. */
  frame: {
    borderWidth: 4,
    borderTopColor: "#f3b452",
    borderLeftColor: "#e0943c",
    borderRightColor: "#d98a35",
    borderBottomColor: "#c9772e",
  },
  glass: {
    flexGrow: 1,
    borderWidth: 2,
    borderTopColor: "#8a4516",
    borderLeftColor: "#b8641f",
    borderRightColor: "#e0943c",
    borderBottomColor: "#ffd27a",
  },
});
