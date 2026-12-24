import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, StatusBar, ActivityIndicator } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { useDispatch } from 'react-redux';
import CustomHeader from '../Components/Common/CustomHeader';
import BaseButton from '../Components/Common/BaseButton';
import BaseCard from '../Components/Common/BaseCard';
import AllowanceCard from '../Components/Household/AllowanceCard';
import { useTheme } from '../theme/ThemeContext';
import { dataActions, householdActions } from '../services/householdApp';
import { buildAllowanceRows } from '../utils/allowances';
import { describeHouseholdError } from '../utils/householdErrors';

// Where an owner or earner sets aside money each cycle for the household's spenders.
// (The server refuses spenders; they are not offered this screen.)
function AllowancesScreen() {
  const { colors, isDark } = useTheme();
  const styles = getStyles(colors);
  const dispatch = useDispatch();

  const [rows, setRows] = useState(null); // null = not loaded
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRows(buildAllowanceRows(await dispatch(householdActions.fetchAllowances())));
    } catch (e) {
      setError(describeHouseholdError(e));
    }
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  // The write has already succeeded, so update the row here rather than reload everything:
  // a reload could fail and make a saved change look lost.
  const setMine = (spenderId, mine) =>
    setRows((current) => current.map((r) => (r.membershipId === spenderId ? { ...r, mine } : r)));

  const save = async (spenderId, amount) => {
    await dispatch(dataActions.setAllowance({ spenderId, amount }));
    setMine(spenderId, amount);
  };

  const remove = async (spenderId) => {
    await dispatch(dataActions.removeAllowance(spenderId));
    setMine(spenderId, null);
  };

  return (
    <View style={styles.screen}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <CustomHeader title="Allowances" />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        enableOnAndroid
        extraScrollHeight={20}
      >
        <Text style={styles.intro}>
          Set aside spending money for each spender. It repeats every budget cycle until you change
          it. This is only a budget: PocketBudz doesn{'’'}t move any money.
        </Text>

        {error ? (
          <BaseCard style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <BaseButton onPress={load} style={styles.retry}>
              <Text style={styles.retryLabel}>Try again</Text>
            </BaseButton>
          </BaseCard>
        ) : null}

        {rows === null && !error ? <ActivityIndicator color={colors.gradientStart} /> : null}

        {rows?.length === 0 ? (
          <BaseCard>
            <Text style={styles.emptyTitle}>No spenders yet</Text>
            <Text style={styles.emptyText}>
              Allowances are for members who join as a spender. The household owner can invite one
              from the Household screen.
            </Text>
          </BaseCard>
        ) : null}

        {rows?.map((row) => (
          <AllowanceCard
            key={row.membershipId}
            row={row}
            onSave={(amount) => save(row.membershipId, amount)}
            onRemove={() => remove(row.membershipId)}
          />
        ))}
      </KeyboardAwareScrollView>
    </View>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
    intro: { color: colors.textMuted, fontSize: 14, lineHeight: 20, marginBottom: 20 },
    errorCard: { marginBottom: 16, backgroundColor: colors.warningTint },
    errorText: { color: colors.dining, fontSize: 13, lineHeight: 18 },
    retry: { marginTop: 12, alignSelf: 'flex-start' },
    retryLabel: { color: colors.teal, fontSize: 14, fontWeight: '700' },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 6 },
    emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  });

export default AllowancesScreen;
