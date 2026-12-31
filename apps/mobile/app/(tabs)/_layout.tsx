import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.faint,
        tabBarButton: (props) => {
          const { ref, ...pressableProps } = props;
          void ref;
          return (
            <Pressable
              {...pressableProps}
              android_ripple={{ color: 'transparent' }}
              style={({ pressed }) => [
                pressableProps.style,
                { opacity: pressed ? 0.68 : 1 },
              ]}
            />
          );
        },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.line,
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
        name="tyres"
        options={{
          title: 'Tyres',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'circle.grid.cross.fill', android: 'tire_repair', web: 'tire_repair' }} tintColor={color} size={21} />,
        }}
      />
      <Tabs.Screen name="expense-form" options={{ href: null }} />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'gearshape.fill', android: 'settings', web: 'settings' }} tintColor={color} size={21} />,
        }}
      />
    </Tabs>
  );
}
