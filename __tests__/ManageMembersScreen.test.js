import { Alert } from 'react-native';
import ManageMembersScreen from '../src/Screens/ManageMembersScreen';
import { householdActions } from '../src/services/householdApp';
import { act, hasText, pressText, renderScreen } from '../jest/renderScreen';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
}));
jest.mock('../src/services/householdApp', () => ({
  householdActions: {
    fetchMembers: jest.fn(),
    changeMemberRole: jest.fn(),
    removeMember: jest.fn(),
    transferOwnership: jest.fn(),
  },
}));

const account = {
  household: {
    user: { id: 'u1', email: 'asha@example.com', name: 'Asha' },
    current: { id: 'h1', name: 'Sharma family', role: 'OWNER', membershipId: 'm1' },
  },
};
const members = [
  { membershipId: 'm1', role: 'OWNER', name: 'Asha' },
  { membershipId: 'm2', role: 'SPENDER', name: 'Ravi' },
  { membershipId: 'm3', role: 'EARNER', name: 'Meera' },
];
const failure = (status, message) => Object.assign(new Error(message ?? 'x'), { status });

const button = (root, label) =>
  root.findAll((n) => n.props.accessibilityLabel === label && 'onPress' in n.props)[0];
const press = (root, label) => act(async () => button(root, label).props.onPress());
const alertText = () => Alert.alert.mock.calls.at(-1).slice(0, 2).join(' ');
const answer = (label) =>
  act(async () => {
    const choice = Alert.alert.mock.calls.at(-1)[2].find((b) => b.text === label);
    choice.onPress?.();
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  householdActions.fetchMembers.mockImplementation(() => async () => members);
  householdActions.changeMemberRole.mockImplementation(() => async () => {});
  householdActions.removeMember.mockImplementation(() => async () => {});
  householdActions.transferOwnership.mockImplementation(() => async () => {});
});
afterEach(() => Alert.alert.mockRestore());

describe('ManageMembersScreen', () => {
  it('lists everyone but me, offering the role they don’t have', async () => {
    const { root } = await renderScreen(ManageMembersScreen, account);
    expect(button(root, 'Make earner: Ravi')).toBeDefined();
    expect(button(root, 'Make spender: Ravi')).toBeUndefined();
    expect(button(root, 'Make spender: Meera')).toBeDefined();
    expect(button(root, 'Remove: Asha')).toBeUndefined();
  });

  it.each(['Make earner: Ravi', 'Make owner: Ravi', 'Remove: Ravi'])(
    '"%s" does nothing until confirmed',
    async (label) => {
      const { root } = await renderScreen(ManageMembersScreen, account);
      await press(root, label);
      expect(Alert.alert).toHaveBeenCalledTimes(1);
      await answer('Cancel');
      expect(householdActions.changeMemberRole).not.toHaveBeenCalled();
      expect(householdActions.transferOwnership).not.toHaveBeenCalled();
      expect(householdActions.removeMember).not.toHaveBeenCalled();
    },
  );

  it('makes a spender an earner, saying they will see income', async () => {
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Make earner: Ravi');
    expect(alertText()).toMatch(/Ravi an earner.*see household income.*allowance/s);
    await answer('Make earner');
    expect(householdActions.changeMemberRole).toHaveBeenCalledWith({ membershipId: 'm2', role: 'EARNER' });
    expect(button(root, 'Make spender: Ravi')).toBeDefined();
  });

  it('makes an earner a spender, saying what is deleted', async () => {
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Make spender: Meera');
    expect(alertText()).toMatch(/income they entered.*deleted/s);
    await answer('Make spender');
    expect(householdActions.changeMemberRole).toHaveBeenCalledWith({ membershipId: 'm3', role: 'SPENDER' });
  });

  it('removes a member, saying it can’t be undone', async () => {
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Remove: Ravi');
    expect(alertText()).toMatch(/can’t be undone/);
    await answer('Remove');
    expect(householdActions.removeMember).toHaveBeenCalledWith({ membershipId: 'm2' });
    expect(hasText(root, 'Ravi')).toBe(false);
    expect(hasText(root, 'Meera')).toBe(true);
  });

  it('hands over the household, saying I become an earner, then leaves the screen', async () => {
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Make owner: Meera');
    expect(alertText()).toMatch(/You’ll become an earner/);
    await answer('Make owner');
    expect(householdActions.transferOwnership).toHaveBeenCalledWith({ membershipId: 'm3' });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('when a change fails, says why and leaves the member as they were', async () => {
    householdActions.removeMember.mockImplementation(() => async () => { throw failure(0); });
    householdActions.transferOwnership.mockImplementation(() => async () => { throw failure(409, 'Ownership has already changed'); });
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Remove: Ravi');
    await answer('Remove');
    expect(hasText(root, 'internet connection')).toBe(true);
    expect(hasText(root, 'Ravi')).toBe(true);
    await press(root, 'Make owner: Ravi');
    await answer('Make owner');
    expect(hasText(root, 'Ownership has already changed')).toBe(true);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('allows one change at a time', async () => {
    let finish;
    householdActions.removeMember.mockImplementation(() => () => new Promise((resolve) => { finish = resolve; }));
    const { root } = await renderScreen(ManageMembersScreen, account);
    await press(root, 'Remove: Ravi');
    await answer('Remove');
    expect(button(root, 'Remove: Meera').props.disabled).toBe(true);
    await act(async () => finish());
    expect(button(root, 'Remove: Meera').props.disabled).toBe(false);
  });

  it('shows a load error with retry, and recovers', async () => {
    householdActions.fetchMembers.mockImplementationOnce(() => async () => { throw failure(0); });
    const { root } = await renderScreen(ManageMembersScreen, account);
    expect(hasText(root, 'internet connection')).toBe(true);
    await pressText(root, 'Try again');
    expect(hasText(root, 'Ravi')).toBe(true);
  });

  it('explains when nobody else is in the household', async () => {
    householdActions.fetchMembers.mockImplementation(() => async () => [members[0]]);
    const { root } = await renderScreen(ManageMembersScreen, account);
    expect(hasText(root, 'just you so far')).toBe(true);
  });
});
