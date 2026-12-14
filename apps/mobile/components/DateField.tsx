import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useAppTheme } from '@/lib/theme';

function parseDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return new Date();
  const date = new Date(year, month - 1, day, 12);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function toDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function displayDate(value: string): string {
  return parseDate(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const colorScheme = useColorScheme();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const pickerThemeVariant = colorScheme === 'dark' ? 'dark' : 'light';
  const selectedDate = parseDate(value);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.muted }]}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <View style={[styles.iosPicker, { backgroundColor: theme.input, borderColor: theme.line }]}>
          <DateTimePicker
            value={selectedDate}
            mode="date"
            display="compact"
            accentColor={theme.primary}
            themeVariant={pickerThemeVariant}
            onValueChange={(_, date) => {
              if (date) onChange(toDateString(date));
            }}
          />
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${displayDate(value)}. Choose date`}
            onPress={() => setOpen(true)}
            style={[styles.trigger, { backgroundColor: theme.input, borderColor: theme.line }]}
          >
            <SymbolView
              name={{ ios: 'calendar', android: 'event' }}
              tintColor={theme.primary}
              size={18}
            />
            <Text style={[styles.value, { color: theme.text }]}>{displayDate(value)}</Text>
            <Text style={[styles.hint, { color: theme.primary }]}>CHANGE</Text>
          </Pressable>
          {open ? (
            <DateTimePicker
              value={selectedDate}
              mode="date"
              presentation="dialog"
              accentColor={theme.primary}
              themeVariant={pickerThemeVariant}
              onValueChange={(_, date) => {
                setOpen(false);
                if (date) onChange(toDateString(date));
              }}
              onDismiss={() => setOpen(false)}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  field: { gap: 6 },
  label: { color: 'theme.muted', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  trigger: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: 'theme.line',
    borderRadius: 11,
    paddingHorizontal: 13,
    backgroundColor: 'theme.input',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  value: { flex: 1, color: 'theme.text', fontSize: 13, fontWeight: '700' },
  hint: { color: 'theme.primary', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  iosPicker: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: 'theme.line', borderRadius: 11, paddingHorizontal: 12, backgroundColor: 'theme.input' },
});
}
