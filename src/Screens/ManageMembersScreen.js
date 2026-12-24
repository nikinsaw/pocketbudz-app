import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, StatusBar, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import CustomHeader from '../Components/Common/CustomHeader';
import BaseButton from '../Components/Common/BaseButton';
import BaseCard from '../Components/Common/BaseCard';
import MemberCard from '../Components/Household/MemberCard';
import { useTheme } from '../theme/ThemeContext';
import { householdActions } from '../services/householdApp';
import { describeHouseholdError } from '../utils/householdErrors';
import { confirmMakeOwner, confirmRemove, confirmRoleChange } from '../utils/memberActions';

// Owner only: change roles, remove members, hand over the household. (The server refuses
// everyone else; they are not offered this screen.) Every change asks first, because each
// one deletes something or gives someone access.
function ManageMembersScreen() {
  const { colors, isDark } = useTheme();
  const styles = getStyles(colors);
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const myMembershipId = useSelector((state) => state.household.current?.membershipId);

  const [members, setMembers] = useState(null); // null = not loaded
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false); // one change at a time
  const [failure, setFailure] = useState(null); // { membershipId, message }

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setMembers(await dispatch(householdActions.fetchMembers()));
    } catch (e) {
      setLoadError(describeHouseholdError(e));
    }
  }, [dispatch]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (membershipId, thunk, onDone) => {
    setBusy(true);
    setFailure(null);
    try {
      await dispatch(thunk);
      onDone();
    } catch (e) {
      setFailure({ membershipId, message: describeHouseholdError(e) });
    } finally {
      setBusy(false);
    }
  };

  const ask = ({ title, message, action }, onConfirm, destructive = false) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
    ]);

  const changeRole = ({ membershipId, name }, role) =>
    ask(confirmRoleChange(name, role), () =>
      run(membershipId, householdActions.changeMemberRole({ membershipId, role }), () =>
        setMembers((list) => list.map((m) => (m.membershipId === membershipId ? { ...m, role } : m))),
      ),
    );

  // Afterwards I am an earner, so this screen is no longer mine to use.
  const makeOwner = ({ membershipId, name }) =>
    ask(confirmMakeOwner(name), () =>
      run(membershipId, householdActions.transferOwnership({ membershipId }), () => navigation.goBack()),
    );

  const remove = ({ membershipId, name }) =>
    ask(
      confirmRemove(name),
      () =>
        run(membershipId, householdActions.removeMember({ membershipId }), () =>
          setMembers((list) => list.filter((m) => m.membershipId !== membershipId)),
        ),
      true,
    );

  const others = members?.filter((m) => m.membershipId !== myMembershipId);

  return (
    <View style={styles.screen}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <CustomHeader title="Manage members" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Earners add income, manage shared budgets and see household totals. Spenders spend from
          shared budgets and their own.
        </Text>

        {loadError ? (
          <BaseCard style={styles.errorCard}>
            <Text style={styles.errorText}>{loadError}</Text>
            <BaseButton onPress={load} style={styles.retry}>
              <Text style={styles.retryLabel}>Try again</Text>
            </BaseButton>
          </BaseCard>
        ) : null}

        {members === null && !loadError ? <ActivityIndicator color={colors.gradientStart} /> : null}

        {others?.length === 0 ? (
          <BaseCard>
            <Text style={styles.emptyTitle}>It{'’'}s just you so far</Text>
            <Text style={styles.emptyText}>Invite someone from the Household screen.</Text>
          </BaseCard>
        ) : null}

        {others?.map((member) => (
          <MemberCard
            key={member.membershipId}
            member={member}
            busy={busy}
            error={failure?.membershipId === member.membershipId ? failure.message : ''}
            onChangeRole={(role) => changeRole(member, role)}
            onMakeOwner={() => makeOwner(member)}
            onRemove={() => remove(member)}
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
    intro: { color: colors.textMuted, fontSize: 14, lineHeight: 20, marginBottom: 20 },
    errorCard: { marginBottom: 16, backgroundColor: colors.warningTint },
    errorText: { color: colors.dining, fontSize: 13, lineHeight: 18 },
    retry: { marginTop: 12, alignSelf: 'flex-start' },
    retryLabel: { color: colors.teal, fontSize: 14, fontWeight: '700' },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 6 },
    emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  });

export default ManageMembersScreen;
