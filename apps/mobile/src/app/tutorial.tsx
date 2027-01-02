import { useLocalSearchParams } from "expo-router";

import { TutorialScreen } from "@/components/screens/tutorial/tutorial-screen";

export default function TutorialRoute() {
  const { stage } = useLocalSearchParams<{ stage?: string }>();
  return <TutorialScreen startAtHand={stage === "hand"} />;
}
