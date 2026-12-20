import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/lib/theme';

type ScreenHeaderProps = {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  backHref?: Href;
  backLabel?: string;
  backBehavior?: 'back' | 'replace';
  rightContent?: ReactNode;
};

export function ScreenHeader({ title, eyebrow, subtitle, backHref, backLabel = 'Back', backBehavior = 'back', rightContent }: ScreenHeaderProps) {
  const theme = useAppTheme();
  function handleBack() {
    if (backBehavior === 'replace' && backHref) router.replace(backHref);
    else if (router.canGoBack()) router.back();
    else if (backHref) router.replace(backHref);
  }
  return (
    <View style={styles.container} accessibilityRole="header">
      <View style={styles.copy}>
        {backHref ? (
          <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={handleBack} hitSlop={8} style={styles.back}>
            <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={theme.primary} size={20} />
            <Text style={[styles.backText, { color: theme.primary }]}>{backLabel}</Text>
          </Pressable>
        ) : null}
        {eyebrow ? <Text style={[styles.eyebrow, { color: theme.primary }]}>{eyebrow}</Text> : null}
        <Text style={[styles.title, { color: theme.heading }]} numberOfLines={1} ellipsizeMode="tail">{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: theme.muted }]}>{subtitle}</Text> : null}
      </View>
      {rightContent ? <View style={styles.action}>{rightContent}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  copy: { flex: 1, gap: 4 },
  back: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, paddingRight: 12 },
  backText: { fontSize: 14, fontWeight: '800' },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.35 },
  title: { fontSize: 27, fontWeight: '900', letterSpacing: -0.55 },
  subtitle: { fontSize: 12, lineHeight: 18 },
  action: { alignItems: 'flex-end', justifyContent: 'center', paddingTop: 2 },
});
