import { StyleSheet, View } from "react-native";

type TruckDeskMarkProps = {
  size?: number;
};

export function TruckDeskMark({ size = 42 }: TruckDeskMarkProps) {
  const scale = size / 42;

  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: 13 * scale, paddingHorizontal: 8 * scale }]}>
      <View style={[styles.trailer, { width: 17 * scale, height: 11 * scale, borderRadius: 2 * scale, marginLeft: scale }]} />
      <View style={[styles.cab, { right: 7 * scale, top: 11 * scale, width: 10 * scale, height: 12 * scale, borderTopLeftRadius: 3 * scale, borderTopRightRadius: 3 * scale }]} />
      <View style={[styles.wheel, { left: 11 * scale, bottom: 9 * scale, width: 5 * scale, height: 5 * scale, borderRadius: 3 * scale }]} />
      <View style={[styles.wheel, { right: 9 * scale, bottom: 9 * scale, width: 5 * scale, height: 5 * scale, borderRadius: 3 * scale }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { backgroundColor: "#173B5E", justifyContent: "center", position: "relative" },
  trailer: { backgroundColor: "#FFFFFF" },
  cab: { position: "absolute", backgroundColor: "#E5AD55" },
  wheel: { position: "absolute", backgroundColor: "#E5AD55" },
});
