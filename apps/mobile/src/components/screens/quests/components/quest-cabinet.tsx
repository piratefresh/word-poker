import type { QuestId } from "@wordpoker/contracts";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import type { QuestTvData } from "../quest-tvs";
import type { QuestsLayout } from "../quests-layout";
import { QuestTv } from "./quest-tv";
import { TableMessage } from "./table-message";

interface QuestCabinetProps {
  readonly quests: readonly QuestTvData[];
  readonly layout: QuestsLayout["tvs"];
  readonly justPaid?: readonly QuestId[];
}

/** Every quest in one tall cabinet of TVs, in rows so the reading order is the order on screen. */
export function QuestCabinet({ quests, layout, justPaid = [] }: QuestCabinetProps) {
  // A paid TV is usually below the fold. Measure only the rows waiting for a
  // switch-off and stop listening as soon as their centres have been in view.
  const viewport = useRef({ top: 0, height: 0 });
  const centers = useRef(new Map<QuestId, number>());
  const [reached, setReached] = useState<readonly QuestId[]>([]);
  const waiting = justPaid.filter((id) => !reached.includes(id) && quests.some((quest) => quest.id === id && quest.done));

  function reveal() {
    const { top, height } = viewport.current;
    const visible = waiting.filter((id) => {
      const y = centers.current.get(id);
      return y !== undefined && y >= top && y <= top + height;
    });
    if (visible.length) setReached([...reached, ...visible]);
  }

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
      onLayout={({ nativeEvent }) => {
        viewport.current.height = nativeEvent.layout.height;
        reveal();
      }}
      onScroll={waiting.length ? ({ nativeEvent }) => {
        viewport.current.top = nativeEvent.contentOffset.y;
        reveal();
      } : undefined}
      role="list"
      scrollEventThrottle={80}
      style={styles.scroll}
      // The TVs aren't controls, so the cabinet itself takes the keyboard's focus to scroll.
      tabIndex={0}
      testID="quest-table"
    >
      <View style={{ width, minHeight: layout.minHeight(rows.length), paddingVertical: gap, paddingHorizontal: padding, rowGap: gap }}>
        {rows.map((row, index) => {
          const large = index < lead;
          const pending = row.filter((quest) => waiting.includes(quest.id));
          return (
            <View
              key={row[0].id}
              onLayout={pending.length ? ({ nativeEvent }) => {
                const { y, height } = nativeEvent.layout;
                for (const quest of pending) centers.current.set(quest.id, y + height / 2);
                reveal();
              } : undefined}
              style={[styles.row, { columnGap: gap }]}
            >
              {row.map((quest) => (
                <View key={quest.id} style={[styles.frame, { width: large ? room : tvWidth }]}>
                  <QuestTv
                    inView={reached.includes(quest.id)}
                    justPaid={justPaid}
                    large={large}
                    quest={quest}
                    style={[styles.glass, { minHeight: text * (large ? 11.4 : quest.done || columns === 1 ? 8.5 : 10) }]}
                    text={text}
                  />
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
  scroll: { flex: 1, outlineColor: "#fff0d1", outlineOffset: -3 },
  content: { flexGrow: 1, alignItems: "center" },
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
