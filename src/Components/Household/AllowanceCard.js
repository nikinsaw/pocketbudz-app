import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import BaseButton from '../Common/BaseButton';
import BaseCard from '../Common/BaseCard';
import { useTheme } from '../../theme/ThemeContext';
import { formatMoney } from '../../utils/householdDashboard';
import { describeHouseholdError } from '../../utils/householdErrors';
import { toPaise } from '../../utils/householdDataMapping';

const money = (rupees) => formatMoney(toPaise(rupees));
const asInput = (rupees) => (rupees === null ? '' : String(rupees));

// One spender's allowance from the signed-in earner: see it, set or change it, remove it.
// onSave(rupees) and onRemove() reject with an error fit for describeHouseholdError.
function AllowanceCard({ row, onSave, onRemove }) {
  const { colors } = useTheme();
  const styles = getStyles(colors);

  const [amount, setAmount] = useState(asInput(row.mine));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const unchanged = amount.trim() === asInput(row.mine);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(describeHouseholdError(e, 'Couldn’t save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () =>
    run(async () => {
      const rupees = Number(amount.replace(/,/g, ''));
      await onSave(rupees);
      setAmount(asInput(rupees));
    });

  const handleRemove = () =>
    run(async () => {
      await onRemove();
      setAmount('');
    });

  return (
    <BaseCard style={styles.card}>
      <Text style={styles.name}>{row.name}</Text>
      <Text style={styles.status}>
        {row.mine === null
          ? 'You haven’t set an allowance yet'
          : `${money(row.mine)} from you each cycle`}
      </Text>
      {row.others.map((other) => (
        <Text key={other.fromId} style={styles.status}>
          {`${money(other.amount)} from ${other.from}`}
        </Text>
      ))}

      <View style={styles.amountRow}>
        <Text style={styles.prefix}>₹</Text>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          editable={!busy}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          keyboardType="numeric"
          accessibilityLabel={`Allowance for ${row.name}`}
          style={styles.input}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        {row.mine !== null ? (
          <BaseButton
            onPress={handleRemove}
            disabled={busy}
            style={styles.remove}
            accessibilityLabel={`Remove allowance for ${row.name}`}
          >
            <Text style={styles.removeLabel}>Remove</Text>
          </BaseButton>
        ) : null}
        <BaseButton
          onPress={handleSave}
          disabled={busy || unchanged}
          style={[styles.save, (busy || unchanged) && styles.disabled]}
          accessibilityLabel={`Save allowance for ${row.name}`}
        >
          <Text style={styles.saveLabel}>{busy ? 'Saving…' : 'Save'}</Text>
        </BaseButton>
      </View>
    </BaseCard>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    card: { marginBottom: 16 },
    name: { color: colors.text, fontSize: 17, fontWeight: '800' },
    status: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 2 },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: 12,
      paddingHorizontal: 14,
      marginTop: 12,
    },
    prefix: { color: colors.textMuted, fontSize: 18, fontWeight: '700', marginRight: 6 },
    input: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700', paddingVertical: 12 },
    error: { color: colors.dining, fontSize: 13, lineHeight: 18, marginTop: 10 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 12 },
    remove: { paddingVertical: 12, paddingHorizontal: 16, marginRight: 8 },
    removeLabel: { color: colors.dining, fontSize: 14, fontWeight: '700' },
    save: {
      backgroundColor: colors.gradientStart,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 24,
    },
    saveLabel: { color: colors.white, fontSize: 14, fontWeight: '700' },
    disabled: { opacity: 0.45 },
  });

export default AllowanceCard;
