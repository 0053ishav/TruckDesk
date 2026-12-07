import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function TabLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#244C75',
        tabBarInactiveTintColor: '#8794A5',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E7EBF0',
          // Preserve the tab bar's usable height while extending its background
          // and touch area above Android's gesture / three-button navigation bar.
          height: 64 + insets.bottom,
          paddingTop: 7,
          paddingBottom: Math.max(insets.bottom, 7),
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }} tintColor={color} size={21} />,
        }}
      />
      <Tabs.Screen
        name="trips"
        options={{
          title: 'Trips',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'point.topleft.down.to.point.bottomright.curvepath', android: 'route', web: 'route' }} tintColor={color} size={21} />,
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{
          title: 'Expenses',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'receipt.fill', android: 'receipt_long', web: 'receipt' }} tintColor={color} size={21} />,
        }}
      />
      <Tabs.Screen
        name="truck"
        options={{
          title: 'Truck',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'truck.box.fill', android: 'local_shipping', web: 'local_shipping' }} tintColor={color} size={21} />,
        }}
      />
    </Tabs>
  );
}
