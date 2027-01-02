import type { QuestId } from "@wordpoker/contracts";
import { StyleSheet, View } from "react-native";

import type { QuestTvData } from "../quest-tvs";
import { WALL_LARGE, type QuestsWall } from "../quests-wall";
import { QuestTv } from "./quest-tv";

/** The quests on the painted wall's screens, in reading order: the large row, then the two below. */
export function QuestWall({ quests, wall, justPaid = [] }: { quests: readonly QuestTvData[]; wall: QuestsWall; justPaid?: readonly QuestId[] }) {
  return (
    <View accessibilityLabel="Quest TVs" role="list" style={styles.wall} testID="quest-wall">
      {quests.map((quest, index) => {
        const { frame, screen, text } = wall.tvs[index];
        return (
          <View key={quest.id} style={[styles.frame, frame]}>
            <QuestTv
              justPaid={justPaid.includes(quest.id)}
              large={index < WALL_LARGE}
              quest={quest}
              style={[styles.tv, screen]}
              text={text}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { ...StyleSheet.absoluteFill, pointerEvents: "box-none" },
  frame: { position: "absolute", overflow: "hidden" },
  tv: { position: "absolute", left: "50%", top: "50%", transformOrigin: "top left" },
});
