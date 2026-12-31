import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/lib/theme';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';

const BRANDS = ['All brands', 'MRF', 'Apollo', 'CEAT', 'JK Tyre', 'Bridgestone'];
const TYRE_SIZES = [
  { size: '10.00 R20', use: 'Heavy commercial trucks', type: 'Truck' },
  { size: '11.00 R20', use: 'Heavy commercial trucks', type: 'Truck' },
  { size: '12.00 R20', use: 'Heavy commercial trucks', type: 'Truck' },
  { size: '295/90 R20', use: 'Commercial trucks and buses', type: 'Truck / Bus' },
  { size: '315/80 R22.5', use: 'Commercial trucks and buses', type: 'Truck / Bus' },
  { size: '385/65 R22.5', use: 'Trailer applications', type: 'Trailer' },
];

export default function TyresScreen() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [query, setQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('All brands');
  const [selectedSize, setSelectedSize] = useState<string | null>(null);

  const filteredSizes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return TYRE_SIZES.filter((item) => {
      const matchesQuery = !normalized
        || item.size.toLowerCase().includes(normalized)
        || item.use.toLowerCase().includes(normalized)
        || item.type.toLowerCase().includes(normalized);
      const matchesBrand = selectedBrand === 'All brands' || !normalized
        || selectedBrand.toLowerCase().includes(normalized);
      return matchesQuery && matchesBrand;
    });
  }, [query, selectedBrand]);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="TRUCK DESK MARKETPLACE"
          title="Tyres"
          subtitle="Explore commercial tyre sizes and brands."
        />

        <View style={[styles.hero, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <View style={styles.heroTop}>
            <View style={[styles.heroIcon, { backgroundColor: theme.subtle }]}>
              <SymbolView name={{ ios: 'circle.hexagongrid.fill', android: 'tire_repair', web: 'tire_repair' }} tintColor={theme.primary} size={25} />
            </View>
            <View style={[styles.status, { backgroundColor: theme.subtle }]}>
              <View style={[styles.statusDot, { backgroundColor: theme.warning }]} />
              <Text style={[styles.statusText, { color: theme.text }]}>CATALOGUE PREVIEW</Text>
            </View>
          </View>
          <Text style={[styles.heroTitle, { color: theme.heading }]}>Find the right tyre for your truck.</Text>
          <Text style={[styles.heroCopy, { color: theme.muted }]}>
            Browse common commercial tyre sizes. Verified product listings and current prices will be added as the catalogue is onboarded.
          </Text>
        </View>

        <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.line }]}>
          <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={theme.muted} size={18} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search tyre size or application"
            placeholderTextColor={theme.faint}
            style={[styles.searchInput, { color: theme.text }]}
            autoCapitalize="characters"
            returnKeyType="search"
            accessibilityLabel="Search tyre sizes"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <SymbolView name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }} tintColor={theme.faint} size={18} />
            </Pressable>
          ) : null}
        </View>

        <Text style={[styles.sectionTitle, { color: theme.heading }]}>Brands</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {BRANDS.map((brand) => {
            const active = selectedBrand === brand;
            return (
              <Pressable
                key={brand}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedBrand(brand)}
                style={[styles.chip, { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.line }]}
              >
                <Text style={[styles.chipText, { color: active ? theme.primaryText : theme.text }]}>{brand}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: theme.heading }]}>Browse by size</Text>
          <Text style={[styles.sectionMeta, { color: theme.muted }]}>{filteredSizes.length} sizes</Text>
        </View>

        {filteredSizes.length ? filteredSizes.map((item) => {
          const active = selectedSize === item.size;
          return (
            <Pressable
              key={item.size}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedSize(active ? null : item.size)}
              style={[styles.sizeCard, { backgroundColor: theme.surface, borderColor: active ? theme.primary : theme.line }]}
            >
              <View style={[styles.sizeIcon, { backgroundColor: theme.subtle }]}>
                <SymbolView name={{ ios: 'circle.dashed', android: 'tire_repair', web: 'tire_repair' }} tintColor={theme.primary} size={23} />
              </View>
              <View style={styles.sizeCopy}>
                <Text style={[styles.sizeTitle, { color: theme.text }]}>{item.size}</Text>
                <Text style={[styles.sizeSubtitle, { color: theme.muted }]}>{item.use}</Text>
              </View>
              <View style={styles.sizeTrailing}>
                <Text style={[styles.sizeType, { color: theme.muted }]}>{item.type}</Text>
                <SymbolView name={{ ios: active ? 'checkmark.circle.fill' : 'chevron.right', android: active ? 'check_circle' : 'chevron_right', web: active ? 'check_circle' : 'chevron_right' }} tintColor={active ? theme.primary : theme.faint} size={18} />
              </View>
            </Pressable>
          );
        }) : (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No matching sizes</Text>
            <Text style={[styles.emptyCopy, { color: theme.muted }]}>Try another size or application.</Text>
          </View>
        )}

        <View style={[styles.priceCard, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
          <View style={styles.priceHeading}>
            <SymbolView name={{ ios: 'tag.fill', android: 'sell', web: 'sell' }} tintColor={theme.primary} size={19} />
            <Text style={[styles.priceTitle, { color: theme.heading }]}>Current tyre prices</Text>
          </View>
          <Text style={[styles.priceCopy, { color: theme.muted }]}>
            No verified price list is connected yet. We won't display guessed prices. Once the catalogue is verified, each listing will show its price and the date it was last updated.
          </Text>
          <Text style={[styles.priceFootnote, { color: theme.primary }]}>Dealer partnerships can be added later.</Text>
        </View>

        <Text style={[styles.disclaimer, { color: theme.faint }]}>
          Sizes shown are browsing references, not a fitment recommendation. Confirm the correct specification for your vehicle before purchase.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) {
  return StyleSheet.create({
    screen: { flex: 1 },
    content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32, gap: 16 },
    hero: { borderWidth: 1, borderRadius: 18, padding: 17, gap: 10 },
    heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    status: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
    heroTitle: { fontSize: 21, lineHeight: 27, fontWeight: '900', letterSpacing: -0.3 },
    heroCopy: { fontSize: 12, lineHeight: 19 },
    searchBox: { minHeight: 50, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
    searchInput: { flex: 1, minHeight: 48, fontSize: 13 },
    sectionTitle: { fontSize: 15, fontWeight: '900' },
    chips: { gap: 8, paddingRight: 18 },
    chip: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 9 },
    chipText: { fontSize: 11, fontWeight: '800' },
    sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
    sectionMeta: { fontSize: 11, fontWeight: '700' },
    sizeCard: { minHeight: 74, borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
    sizeIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    sizeCopy: { flex: 1, gap: 4 },
    sizeTitle: { fontSize: 14, fontWeight: '900' },
    sizeSubtitle: { fontSize: 11 },
    sizeTrailing: { alignItems: 'flex-end', gap: 5 },
    sizeType: { fontSize: 9, fontWeight: '700' },
    emptyCard: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 5 },
    emptyTitle: { fontSize: 13, fontWeight: '900' },
    emptyCopy: { fontSize: 11, lineHeight: 17 },
    priceCard: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 9 },
    priceHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    priceTitle: { fontSize: 14, fontWeight: '900' },
    priceCopy: { fontSize: 11, lineHeight: 18 },
    priceFootnote: { fontSize: 11, fontWeight: '800' },
    disclaimer: { fontSize: 10, lineHeight: 16, textAlign: 'center', paddingHorizontal: 8 },
  });
}
