import { router } from "expo-router";

import { LongGameScreen } from "@/components/screens/long-game/long-game-screen";

/** The Long Game (STO-1151): a run against the rival, from the home menu's slab. */
export default function LongGameRoute() {
  return <LongGameScreen onLeave={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
