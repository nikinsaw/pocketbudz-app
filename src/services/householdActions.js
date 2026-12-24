import { toLocalISODate } from '../utils/formatDate';
import { describeHouseholdError } from '../utils/householdErrors';
import { buildSoloData } from '../utils/soloData';
import { syncFailed, syncStarted, syncSucceeded } from '../store/slices/householdDataSlice';
import { dataImported, householdSet, signedIn, signedOut } from '../store/slices/householdSlice';

// The server returns at most this many transactions per request.
const TRANSACTION_LIMIT = 500;

// Redux thunks that keep the household slice in step with the backend. Built from
// injected `api`/`googleAuth` so they are testable without a phone; the app's real
// instances are wired in services/householdApp.js.
export function createHouseholdActions({ api, googleAuth }) {
  // Pull "which household am I in" from the server. v1: at most one.
  const syncHousehold = () => async (dispatch) => {
    const list = await api.request('/households');
    const mine = list[0]
      ? { id: list[0].id, name: list[0].name, role: list[0].role, membershipId: list[0].membershipId }
      : null;
    dispatch(householdSet(mine));
    return mine;
  };

  // Everything the data screens need for one member, in the shape of the householdData slice.
  const loadData = async (current) => {
    const earner = current.role === 'OWNER' || current.role === 'EARNER';
    const base = `/households/${current.id}`;
    const [settings, envelopes, transactions, income, allowances] = await Promise.all([
      api.request(base),
      api.request(`${base}/envelopes`),
      api.request(`${base}/transactions?limit=${TRANSACTION_LIMIT}`),
      earner ? api.request(`${base}/income`) : null,
      earner ? null : api.request(`${base}/allowances`),
    ]);
    return {
      loadedFor: current.id,
      envelopes,
      transactions,
      income,
      allowanceReceived: allowances ? allowances.total : 0,
      cycleStartDay: settings.budgetCycleStartDay,
    };
  };

  // Load the household's budget data for the signed-in member (household mode's data
  // source). One shared in-flight load: several screens asking at once hit the server once.
  // Never throws - a failure is recorded in state and the last good data stays on screen.
  // Resolves true on success.
  let inFlight = null;
  const syncData = () => (dispatch, getState) => {
    const current = getState().household.current;
    if (!current) {
      return Promise.resolve(false);
    }
    if (inFlight) {
      return inFlight;
    }

    dispatch(syncStarted());
    inFlight = (async () => {
      try {
        let data;
        try {
          data = await loadData(current);
        } catch (error) {
          // Refused: the owner may have changed my role or removed me since this phone last
          // asked. Find out, then either load again as what I am now, or stop here -
          // householdSet(null) has already cleared the household's data from the phone.
          if (error.status !== 403 && error.status !== 404) {
            throw error;
          }
          const mine = await dispatch(syncHousehold());
          if (!mine) {
            return false;
          }
          if (mine.id !== current.id || mine.role === current.role) {
            throw error;
          }
          data = await loadData(mine);
        }
        // If they left or switched households while this was loading, drop the result.
        if (getState().household.current?.id !== current.id) {
          return false;
        }
        dispatch(syncSucceeded(data));
        return true;
      } catch (error) {
        dispatch(syncFailed(describeHouseholdError(error)));
        return false;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };

  return {
    syncHousehold,
    syncData,

    // The agreement version the server expects to be accepted.
    fetchConsentVersion: async () => {
      const { version } = await api.request('/consent', { auth: false });
      return version;
    },

    signIn: () => async (dispatch) => {
      const user = await googleAuth.signIn();
      dispatch(signedIn(user));
      try {
        await dispatch(syncHousehold());
      } catch {
        // Signed in but couldn't reach the server for the household; the Household
        // screen retries via restore() when it opens.
      }
      return user;
    },

    // Called when the Household screen opens, and at app start: if there is a saved
    // session, confirm it and refresh the household. Offline keeps the cached state.
    restore: () => async (dispatch) => {
      const session = await api.getSession();
      if (!session) {
        dispatch(signedOut());
        return;
      }
      try {
        const mine = await dispatch(syncHousehold());
        if (mine) {
          await dispatch(syncData());
        }
      } catch (error) {
        if (error.status !== 0) {
          throw error;
        }
      }
    },

    signOut: () => async (dispatch) => {
      await googleAuth.signOut();
      dispatch(signedOut());
    },

    createHousehold:
      ({ name, consentVersion }) =>
      async (dispatch) => {
        await api.request('/households', { method: 'POST', body: { name, consentVersion } });
        const mine = await dispatch(syncHousehold());
        await dispatch(syncData());
        return mine;
      },

    joinHousehold:
      ({ code, consentVersion }) =>
      async (dispatch) => {
        await api.request('/invites/join', {
          method: 'POST',
          body: { code: code.trim(), consentVersion },
        });
        const mine = await dispatch(syncHousehold());
        await dispatch(syncData());
        return mine;
      },

    // The dashboard for the current budget cycle, already filtered by what I may see.
    // Sends my local date so the server puts "today" in the right cycle.
    fetchDashboard:
      ({ today = toLocalISODate() } = {}) =>
      async (dispatch, getState) => {
        const current = getState().household.current;
        if (!current) {
          return null;
        }
        return api.request(`/households/${current.id}/dashboard?today=${today}`);
      },

    // Members of my household: [{ membershipId, role, name, joinedAt }].
    fetchMembers: () => async (dispatch, getState) => {
      const current = getState().household.current;
      if (!current) {
        return [];
      }
      return api.request(`/households/${current.id}/members`);
    },

    // Owner only (the server enforces it): the three ways to change another member. Each
    // reloads the budget data in the background, since it changes what is in it.
    // role: 'EARNER' | 'SPENDER'.
    changeMemberRole:
      ({ membershipId, role }) =>
      async (dispatch, getState) => {
        const current = getState().household.current;
        await api.request(`/households/${current.id}/members/${membershipId}/role`, {
          method: 'PATCH',
          body: { role },
        });
        dispatch(syncData());
      },

    removeMember:
      ({ membershipId }) =>
      async (dispatch, getState) => {
        const current = getState().household.current;
        await api.request(`/households/${current.id}/members/${membershipId}`, { method: 'DELETE' });
        dispatch(syncData());
      },

    // They become the owner and I become an earner. My new role comes from the reply, so it
    // is right on this phone even if the reload fails.
    transferOwnership:
      ({ membershipId }) =>
      async (dispatch, getState) => {
        const current = getState().household.current;
        const { formerOwnerRole } = await api.request(
          `/households/${current.id}/members/${membershipId}/make-owner`,
          { method: 'POST' },
        );
        dispatch(householdSet({ ...current, role: formerOwnerRole }));
        dispatch(syncData());
      },

    // Who is in the household and every allowance set aside in it, for the allowance screen
    // (owners and earners). Amounts are in paise, as the server sends them.
    fetchAllowances: () => async (dispatch, getState) => {
      const current = getState().household.current;
      if (!current) {
        return { members: [], allowances: [] };
      }
      const base = `/households/${current.id}`;
      const [members, { allowances }] = await Promise.all([
        api.request(`${base}/members`),
        api.request(`${base}/allowances`),
      ]);
      return { members, allowances };
    },

    // What each other member can see of my personal spending:
    // { everyone, members: [{ membershipId, name, role, explicit, effective }] }.
    fetchSharing: () => async (dispatch, getState) => {
      const current = getState().household.current;
      if (!current) {
        return { everyone: null, members: [] };
      }
      return api.request(`/households/${current.id}/visibility`);
    },

    // Owner only (the server enforces it). role: 'EARNER' | 'SPENDER'.
    // Resolves { code, role, expiresAt }.
    createInvite:
      ({ role }) =>
      async (dispatch, getState) => {
        const current = getState().household.current;
        return api.request(`/households/${current.id}/invites`, { method: 'POST', body: { role } });
      },

    // One-time upload of this phone's envelopes, transactions and income into the household.
    // scope: 'PERSONAL' (only mine, shared by my sharing choices) or 'SHARED' (everyone sees
    // the envelopes and the spending in them; owners and earners only).
    // Resolves { envelopes, transactions, incomeImported, skipped }. The phone's own data is
    // left untouched.
    importSoloData:
      ({ scope }) =>
      async (dispatch, getState) => {
        const state = getState();
        const current = state.household.current;
        const { payload, skipped } = buildSoloData(
          {
            envelopes: state.budget.envelopes,
            transactions: state.transactions.items,
            monthlyIncome: state.profile.monthlyIncome,
          },
          scope,
        );
        try {
          const result = await api.request(`/households/${current.id}/import`, {
            method: 'POST',
            body: payload,
          });
          dispatch(dataImported(current.membershipId));
          // Bring the uploaded data onto the screens.
          await dispatch(syncData());
          return { ...result, skipped };
        } catch (error) {
          // 409 = this membership already uploaded (e.g. an earlier attempt whose reply
          // was lost). Remember that so the offer disappears instead of failing forever.
          if (error.status === 409) {
            dispatch(dataImported(current.membershipId));
          }
          throw error;
        }
      },

    // Everything the server holds about the signed-in person (profile, agreements, their
    // data in each household), to hand to them as a file.
    exportAccount: () => async () => api.request('/me/export'),

    // Erases the account on the server (a sole owner of a household with other members is
    // refused with a message), then signs this phone out. The budget kept on the phone in
    // solo mode is not touched. The server confirmation word is sent here so a stray call
    // cannot delete anything.
    deleteAccount: () => async (dispatch) => {
      await api.request('/me', { method: 'DELETE', body: { confirm: 'DELETE' } });
      try {
        await googleAuth.signOut();
      } finally {
        // Even if clearing the local session failed, the account is gone: show solo mode.
        dispatch(signedOut());
      }
    },

    leaveHousehold: () => async (dispatch, getState) => {
      const current = getState().household.current;
      if (!current) {
        return;
      }
      await api.request(`/households/${current.id}/leave`, { method: 'POST' });
      dispatch(householdSet(null));
    },
  };
}
