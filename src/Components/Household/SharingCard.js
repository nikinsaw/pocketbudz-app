import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import BaseButton from '../Common/BaseButton';
import BaseCard from '../Common/BaseCard';
import { useTheme } from '../../theme/ThemeContext';
import { describeHouseholdError } from '../../utils/householdErrors';
import { sharingOptions } from '../../utils/sharing';

const ROLE_LABEL = { OWNER: 'Owner', EARNER: 'Earner', SPENDER: 'Spender' };

// What one other member may see of my personal spending. Tapping a choice saves it; the
// selection only moves once the server has accepted it, so the screen never shows more
// privacy than there is. onChange(level) rejects with an error for describeHouseholdError.
function SharingCard({ row, onChange }) {
  const { colors } = useTheme();
  const styles = getStyles(colors);

  const [saving, setSaving] = useState(null); // the level being saved
  const [error, setError] = useState('');

  const choose = async (level) => {
    if (level === row.level) {
      return;
    }
    setSaving(level);
    setError('');
    try {
      await onChange(level);
    } catch (e) {
      setError(describeHouseholdError(e, 'Couldn’t save. Please try again.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <BaseCard style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.name}>{row.name}</Text>
        <Text style={styles.role}>{ROLE_LABEL[row.role] ?? row.role}</Text>
      </View>

      {sharingOptions(row.role).map(({ level, label, description }) => {
        const selected = row.level === level;
        return (
          <BaseButton
            key={level}
            onPress={() => choose(level)}
            disabled={saving !== null}
            style={styles.option}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: saving !== null }}
            accessibilityLabel={`${row.name}: ${label}. ${description}`}
          >
            <Text style={styles.radio}>{selected ? '◉' : '○'}</Text>
            <View style={styles.texts}>
              <Text style={styles.label}>{saving === level ? `${label} (saving…)` : label}</Text>
              <Text style={styles.description}>{description}</Text>
            </View>
          </BaseButton>
        );
      })}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </BaseCard>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    card: { marginBottom: 16 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    name: { color: colors.text, fontSize: 17, fontWeight: '800', flexShrink: 1, paddingRight: 12 },
    role: { color: colors.textMuted, fontSize: 13 },
    option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
    radio: { color: colors.gradientStart, fontSize: 22, width: 32 },
    texts: { flex: 1 },
    label: { color: colors.text, fontSize: 15, fontWeight: '700' },
    description: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 2 },
    error: { color: colors.dining, fontSize: 13, lineHeight: 18, marginTop: 8 },
  });

export default SharingCard;
