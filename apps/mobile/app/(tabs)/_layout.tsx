import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#244C75',
        tabBarInactiveTintColor: '#8794A5',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E7EBF0',
          height: 64,
          paddingTop: 7,
          paddingBottom: 7,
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
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'receipt.fill', android: 'receipt-long', web: 'receipt' }} tintColor={color} size={21} />,
        }}
      />
      <Tabs.Screen
        name="truck"
        options={{
          title: 'Truck',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'truck.box.fill', android: 'local-shipping', web: 'local-shipping' }} tintColor={color} size={21} />,
        }}
      />
    </Tabs>
  );
}
