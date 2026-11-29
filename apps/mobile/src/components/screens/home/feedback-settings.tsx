/**
 * feedback-settings.tsx — this device's sound and vibration switches (STO-1111), inside the account
 * sheet. Local and shown to guests too: they gate the turn chime, countdown beeps, button sounds and
 * every haptic. The phone's own silent switch still mutes sound with the switch on.
 */

import { StyleSheet, View } from "react-native";

import { setFeedbackOn, useFeedbackOn } from "@/lib/feedback/feedback-prefs";

import { CardSwitch, Panel, Row, SectionLabel } from "./account-card";

export function FeedbackSettings({ onSaved }: { onSaved: () => void }) {
  const sound = useFeedbackOn("sound");
  const vibration = useFeedbackOn("vibration");
  return (
    <View style={styles.section}>
      <SectionLabel>Sound & vibration</SectionLabel>
      <Panel>
        <Row
          caption="Your-turn chime, countdown beeps and table sounds"
          end={
            <CardSwitch
              label="Sound"
              onChange={(value) => { setFeedbackOn("sound", value); onSaved(); }}
              testID="feedback-sound"
              value={sound}
            />
          }
          title="Sound"
        />
        <Row
          caption="A buzz when it's your turn, and on tile moves"
          end={
            <CardSwitch
              label="Vibration"
              onChange={(value) => { setFeedbackOn("vibration", value); onSaved(); }}
              testID="feedback-vibration"
              value={vibration}
            />
          }
          title="Vibration"
        />
      </Panel>
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: 6 } });
