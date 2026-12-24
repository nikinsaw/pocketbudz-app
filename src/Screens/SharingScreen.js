import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, StatusBar, ActivityIndicator, ScrollView } from 'react-native';
import { useDispatch } from 'react-redux';
import CustomHeader from '../Components/Common/CustomHeader';
import BaseButton from '../Components/Common/BaseButton';
import BaseCard from '../Components/Common/BaseCard';
import SharingCard from '../Components/Household/SharingCard';
import { useTheme } from '../theme/ThemeContext';
import { dataActions, householdActions } from '../services/householdApp';
import { describeHouseholdError } from '../utils/householdErrors';
import { buildSharingRows } from '../utils/sharing';

// Where every member chooses, person by person, how much of their own personal spending the
// others can see.
function SharingScreen() {
  const { colors, isDark } = useTheme();
  const styles = getStyles(colors);
  const dispatch = useDispatch();

  const [rows, setRows] = useState(null); // null = not loaded
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRows(buildSharingRows(await dispatch(householdActions.fetchSharing())));
    } catch (e) {
      setError(describeHouseholdError(e));
    }
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (viewerId, level) => {
    await dispatch(dataActions.setSharing({ viewerId, level }));
    setRows((current) => current.map((r) => (r.membershipId === viewerId ? { ...r, level } : r)));
  };

  return (
    <View style={styles.screen}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <CustomHeader title="Sharing" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Choose what each person sees of your personal spending. Everyone always sees spending in
          shared budgets.
        </Text>
        <BaseCard style={styles.note}>
          <Text style={styles.noteText}>
            A change applies to spending you add from now on. Spending you already added stays as
            visible, or as private, as it was.
          </Text>
          <Text style={[styles.noteText, styles.noteGap]}>
            Owners and earners always see your total, so the household budget adds up.
          </Text>
        </BaseCard>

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
            <Text style={styles.emptyTitle}>It{'’'}s just you so far</Text>
            <Text style={styles.emptyText}>
              When someone joins your household, you can choose here what they see.
            </Text>
          </BaseCard>
        ) : null}

        {rows?.map((row) => (
          <SharingCard
            key={row.membershipId}
            row={row}
            onChange={(level) => change(row.membershipId, level)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
    intro: { color: colors.textMuted, fontSize: 14, lineHeight: 20, marginBottom: 16 },
    note: { marginBottom: 20 },
    noteText: { color: colors.text, fontSize: 13, lineHeight: 19 },
    noteGap: { marginTop: 8 },
    errorCard: { marginBottom: 16, backgroundColor: colors.warningTint },
    errorText: { color: colors.dining, fontSize: 13, lineHeight: 18 },
    retry: { marginTop: 12, alignSelf: 'flex-start' },
    retryLabel: { color: colors.teal, fontSize: 14, fontWeight: '700' },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 6 },
    emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  });

export default SharingScreen;
