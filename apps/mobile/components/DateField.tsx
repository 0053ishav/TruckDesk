import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import DateTimePicker from '@expo/ui/community/datetime-picker';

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
  const selectedDate = parseDate(value);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <View style={styles.iosPicker}>
          <DateTimePicker
            value={selectedDate}
            mode="date"
            display="compact"
            accentColor="#315F91"
            themeVariant="light"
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
            style={styles.trigger}
          >
            <SymbolView
              name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar' }}
              tintColor="#315F91"
              size={18}
            />
            <Text style={styles.value}>{displayDate(value)}</Text>
            <Text style={styles.hint}>CHANGE</Text>
          </Pressable>
          {open ? (
            <DateTimePicker
              value={selectedDate}
              mode="date"
              presentation="dialog"
              accentColor="#315F91"
              themeVariant="light"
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

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: '#53657A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  trigger: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#DCE5EF',
    borderRadius: 11,
    paddingHorizontal: 13,
    backgroundColor: '#F7FAFD',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  value: { flex: 1, color: '#1D3048', fontSize: 13, fontWeight: '700' },
  hint: { color: '#315F91', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  iosPicker: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: '#DCE5EF', borderRadius: 11, paddingHorizontal: 12, backgroundColor: '#F7FAFD' },
});
