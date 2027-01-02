import type { QuestId } from "@wordpoker/contracts";
import { StyleSheet, View } from "react-native";

import type { QuestTvData } from "../quest-tvs";
import { WALL_LARGE, type QuestsWall } from "../quests-wall";
import { QuestTv } from "./quest-tv";

/** The quests on the painted wall's screens, in reading order: the large row, then the two below. */
export function QuestWall({ quests, wall, justPaid = [] }: { quests: readonly QuestTvData[]; wall: QuestsWall; justPaid?: readonly QuestId[] }) {
  return (
    <View style={styles.wall} testID="quest-wall">
      {quests.map((quest, index) => (
        <QuestTv
          justPaid={justPaid.includes(quest.id)}
          key={quest.id}
          large={index < WALL_LARGE}
          quest={quest}
          style={[styles.tv, wall.tvs[index]]}
          text={16 * wall.scale}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { ...StyleSheet.absoluteFill, pointerEvents: "box-none" },
  tv: { position: "absolute", left: 0, top: 0, transformOrigin: "top left" },
});
