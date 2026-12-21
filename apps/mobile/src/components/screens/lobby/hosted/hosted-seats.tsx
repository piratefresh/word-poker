import { MAX_SEATS, type HostedTable } from "@wordpoker/contracts";
import { StyleSheet, Text, View } from "react-native";
import { fonts, nightLobby as night } from "@/constants/theme";
import { s } from "./hosted-layout";

export function HostedSeats({ table, checkIn }: { table: HostedTable; checkIn: boolean }) {
  return (
    <View style={s.card}>
      <Text style={s.label}>{checkIn ? "Who’s in" : `Table · ${MAX_SEATS} seats`}</Text>
      {Array.from({ length: MAX_SEATS }, (_, index) => {
        const seat = table.seats.find((player) => player.seat === index);
        const cpu = table.cpuSeats.includes(index) || (checkIn && !seat);
        const name = seat ? seat.mine ? "You" : seat.name : cpu ? `CPU ${index + 1}` : "Open seat";
        const state = table.status === "open" ? (cpu ? "CPU player" : seat ? "Seated" : "Open between hands")
          : table.status !== "scheduled" ? "Closed"
          : !seat ? (checkIn ? "CPU" : "A CPU plays if nobody joins")
          : seat.pending ? "Payment pending" : seat.checkedIn ? "Checked in" : checkIn ? "Waiting" : "Registered";
        return (
          <View style={s.row} key={index} testID={`hosted-seat-${index}`}>
            <View style={[styles.circle, seat && styles.filled]}>
              <Text style={[styles.initial, seat && s.ink]}>{seat ? Array.from(name)[0]?.toUpperCase() : cpu ? "C" : "+"}</Text>
            </View>
            <View style={[s.flex, checkIn && s.row]}>
              <Text style={[s.text, checkIn && s.flex]} numberOfLines={1}>{name}</Text>
              <Text style={[s.caption, seat?.checkedIn && s.good]}>{state}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { width: 36, height: 36, borderRadius: 18, backgroundColor: night.panel.navy[1],
    borderWidth: 1, borderColor: night.border.row, justifyContent: "center", alignItems: "center" },
  filled: { backgroundColor: night.gold.light, borderColor: night.gold.ring },
  initial: { fontFamily: fonts.arcade, fontSize: 18, color: night.text.muted },
});
