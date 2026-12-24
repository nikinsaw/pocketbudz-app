import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import BaseButton from '../Common/BaseButton';
import BaseCard from '../Common/BaseCard';
import { useTheme } from '../../theme/ThemeContext';

const ROLE_LABEL = { EARNER: 'Earner', SPENDER: 'Spender' };

// One other member, as the owner sees them, with what can be done. The screen asks for
// confirmation and does the work.
function MemberCard({ member, busy, error, onChangeRole, onMakeOwner, onRemove }) {
  const { colors } = useTheme();
  const styles = getStyles(colors);
  const otherRole = member.role === 'EARNER' ? 'SPENDER' : 'EARNER';

  const actions = [
    {
      label: otherRole === 'EARNER' ? 'Make earner' : 'Make spender',
      onPress: () => onChangeRole(otherRole),
    },
    { label: 'Make owner', onPress: onMakeOwner },
    { label: 'Remove', onPress: onRemove, danger: true },
  ];

  return (
    <BaseCard style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.name}>{member.name}</Text>
        <Text style={styles.role}>{ROLE_LABEL[member.role] ?? member.role}</Text>
      </View>
      <View style={styles.actions}>
        {actions.map(({ label, onPress, danger }) => (
          <BaseButton
            key={label}
            onPress={onPress}
            disabled={busy}
            style={[styles.action, danger && styles.dangerAction, busy && styles.disabled]}
            accessibilityLabel={`${label}: ${member.name}`}
          >
            <Text style={[styles.actionLabel, danger && styles.dangerLabel]}>{label}</Text>
          </BaseButton>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </BaseCard>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    card: { marginBottom: 16 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    name: { color: colors.text, fontSize: 17, fontWeight: '800', flexShrink: 1, paddingRight: 12 },
    role: { color: colors.textMuted, fontSize: 13 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
    action: {
      borderWidth: 1,
      borderColor: colors.teal,
      borderRadius: 10,
      paddingVertical: 9,
      paddingHorizontal: 12,
      marginRight: 8,
      marginTop: 8,
    },
    actionLabel: { color: colors.teal, fontSize: 13, fontWeight: '700' },
    dangerAction: { borderColor: colors.dining },
    dangerLabel: { color: colors.dining },
    disabled: { opacity: 0.45 },
    error: { color: colors.dining, fontSize: 13, lineHeight: 18, marginTop: 12 },
  });

export default MemberCard;
