import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/theme';

export type FinancialFormulaTone = 'positive' | 'cost' | 'neutral' | 'result' | 'warning';

export type FinancialInfoSection = {
  title: string;
  description: string;
  formula?: Array<{
    label: string;
    operator?: '+' | '−' | '=';
    tone: FinancialFormulaTone;
  }>;
  note?: string;
};

type FinancialInfoButtonProps = {
  accessibilityLabel: string;
  title: string;
  subtitle?: string;
  sections: FinancialInfoSection[];
  reminder?: string;
};

export function FinancialInfoButton({
  accessibilityLabel,
  title,
  subtitle = 'A quick guide to these numbers',
  sections,
  reminder,
}: FinancialInfoButtonProps) {
  const theme = useAppTheme();
  const styles = createStyles();
  const [visible, setVisible] = useState(false);

  const toneColor = (tone: FinancialFormulaTone) => {
    switch (tone) {
      case 'positive': return theme.success;
      case 'cost': return theme.danger;
      case 'result': return theme.primary;
      case 'warning': return theme.warning;
      default: return theme.text;
    }
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        hitSlop={8}
        onPress={() => setVisible(true)}
        style={[styles.trigger, { backgroundColor: theme.surface, borderColor: theme.line }]}
      >
        <Text style={[styles.triggerText, { color: theme.primary }]}>i</Text>
      </Pressable>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <View style={[styles.modal, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <View style={styles.header}>
              <View style={styles.titleWrap}>
                <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
                <Text style={[styles.subtitle, { color: theme.muted }]}>{subtitle}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close explanation"
                onPress={() => setVisible(false)}
                style={[styles.close, { backgroundColor: theme.subtle }]}
              >
                <Text style={[styles.closeText, { color: theme.text }]}>×</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
              {sections.map((section, index) => (
                <View key={section.title} style={[styles.section, { backgroundColor: theme.subtle }]}>
                  <Text style={[styles.sectionTitle, { color: theme.primary }]}>{section.title}</Text>
                  <Text style={[styles.description, { color: theme.text }]}>{section.description}</Text>
                  {section.formula?.length ? (
                    <View style={[styles.formula, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                      {section.formula.map((part, partIndex) => (
                        <View key={`${section.title}-${partIndex}`} style={styles.formulaRow}>
                          {part.operator ? (
                            <Text style={[styles.operator, { color: part.operator === '=' ? theme.primary : theme.muted }]}>{part.operator}</Text>
                          ) : <View style={styles.operatorSpacer} />}
                          <Text style={[styles.formulaLabel, { color: toneColor(part.tone), fontWeight: part.tone === 'result' ? '900' : '700' }]}>{part.label}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {section.note ? <Text style={[styles.note, { color: theme.muted }]}>{section.note}</Text> : null}
                </View>
              ))}
              {reminder ? (
                <View style={[styles.reminder, { borderColor: theme.line }]}>
                  <Text style={[styles.reminderTitle, { color: theme.warning }]}>Keep in mind</Text>
                  <Text style={[styles.description, { color: theme.text }]}>{reminder}</Text>
                </View>
              ) : null}
            </ScrollView>

            <Pressable accessibilityRole="button" onPress={() => setVisible(false)}
              style={[styles.done, { backgroundColor: theme.primary }]}>
              <Text style={[styles.doneText, { color: theme.primaryText }]}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

function createStyles() {
  return StyleSheet.create({
    trigger: { width: 26, height: 26, flexGrow: 0, flexShrink: 0, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    triggerText: { fontSize: 14, fontWeight: '900' },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modal: { width: '100%', maxWidth: 440, maxHeight: '82%', borderRadius: 20, borderWidth: 1, padding: 18, gap: 14 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    titleWrap: { flex: 1, gap: 3 },
    title: { fontSize: 18, fontWeight: '900' },
    subtitle: { fontSize: 12 },
    close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    closeText: { fontSize: 22, lineHeight: 25 },
    content: { gap: 10, paddingBottom: 2 },
    section: { borderRadius: 13, padding: 13, gap: 7 },
    sectionTitle: { fontSize: 12, fontWeight: '900' },
    description: { fontSize: 12, lineHeight: 18 },
    formula: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 5 },
    formulaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    operator: { width: 14, fontSize: 14, lineHeight: 19, fontWeight: '900', textAlign: 'center' },
    operatorSpacer: { width: 14 },
    formulaLabel: { flex: 1, fontSize: 12, lineHeight: 19 },
    note: { fontSize: 11, lineHeight: 16 },
    reminder: { borderRadius: 13, borderWidth: 1, padding: 13, gap: 6 },
    reminderTitle: { fontSize: 12, fontWeight: '900' },
    done: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    doneText: { fontSize: 13, fontWeight: '900' },
  });
}
