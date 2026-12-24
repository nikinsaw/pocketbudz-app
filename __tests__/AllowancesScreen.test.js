import AllowancesScreen from '../src/Screens/AllowancesScreen';
import { dataActions, householdActions } from '../src/services/householdApp';
import { act, hasText, pressText, renderScreen } from '../jest/renderScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('../src/services/householdApp', () => ({
  householdActions: { fetchAllowances: jest.fn() },
  dataActions: { setAllowance: jest.fn(), removeAllowance: jest.fn() },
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
  { membershipId: 'm3', role: 'SPENDER', name: 'Tara' },
  { membershipId: 'm4', role: 'EARNER', name: 'Meera' },
];
const allowances = [
  { fromId: 'm1', from: 'Asha', toId: 'm2', to: 'Ravi', amount: 300000, mine: true },
  { fromId: 'm4', from: 'Meera', toId: 'm2', to: 'Ravi', amount: 150050, mine: false },
];
const failure = (status, message) => Object.assign(new Error(message ?? 'x'), { status });
const serve = (data) => householdActions.fetchAllowances.mockImplementation(() => async () => data);

const input = (root, name) =>
  root.findAll((n) => n.props.accessibilityLabel === `Allowance for ${name}` && n.props.onChangeText)[0];
const type = (root, name, text) => act(async () => input(root, name).props.onChangeText(text));
const button = (root, label) =>
  root.findAll((n) => n.props.accessibilityLabel === label && 'onPress' in n.props)[0];
const press = (root, label) =>
  act(async () => {
    const target = button(root, label);
    if (!target.props.disabled) {
      target.props.onPress();
    }
  });

beforeEach(() => {
  jest.clearAllMocks();
  serve({ members, allowances });
  dataActions.setAllowance.mockImplementation(() => async () => {});
  dataActions.removeAllowance.mockImplementation(() => async () => {});
});

describe('AllowancesScreen', () => {
  it('lists only spenders, with my allowance and what other earners give', async () => {
    const { root } = await renderScreen(AllowancesScreen, account);
    expect(hasText(root, '₹3,000 from you each cycle')).toBe(true);
    expect(hasText(root, '₹1,500.50 from Meera')).toBe(true);
    expect(hasText(root, 'You haven’t set an allowance yet')).toBe(true); // Tara
    expect(input(root, 'Ravi').props.value).toBe('3000');
    expect(input(root, 'Tara').props.value).toBe('');
    expect(input(root, 'Meera')).toBeUndefined();
    expect(input(root, 'Asha')).toBeUndefined();
  });

  it('sets a first allowance for the right spender and shows it', async () => {
    const { root } = await renderScreen(AllowancesScreen, account);
    await type(root, 'Tara', '2,500');
    await press(root, 'Save allowance for Tara');
    expect(dataActions.setAllowance).toHaveBeenCalledWith({ spenderId: 'm3', amount: 2500 });
    expect(hasText(root, '₹2,500 from you each cycle')).toBe(true);
    expect(hasText(root, '₹3,000 from you each cycle')).toBe(true); // Ravi's is unchanged
    expect(button(root, 'Save allowance for Tara').props.disabled).toBe(true); // nothing left to save
  });

  it('does not save when nothing changed', async () => {
    const { root } = await renderScreen(AllowancesScreen, account);
    await press(root, 'Save allowance for Ravi');
    expect(dataActions.setAllowance).not.toHaveBeenCalled();
  });

  it('removes an allowance, and offers Remove only where there is one', async () => {
    const { root } = await renderScreen(AllowancesScreen, account);
    expect(button(root, 'Remove allowance for Tara')).toBeUndefined();
    await press(root, 'Remove allowance for Ravi');
    expect(dataActions.removeAllowance).toHaveBeenCalledWith('m2');
    expect(input(root, 'Ravi').props.value).toBe('');
    expect(hasText(root, 'from you each cycle')).toBe(false);
    expect(hasText(root, '₹1,500.50 from Meera')).toBe(true);
  });

  it('when a save fails, says why, keeps what was typed and does not show it as set', async () => {
    dataActions.setAllowance.mockImplementation(() => async () => { throw failure(0); });
    const { root } = await renderScreen(AllowancesScreen, account);
    await type(root, 'Tara', '900');
    await press(root, 'Save allowance for Tara');
    expect(hasText(root, 'internet connection')).toBe(true);
    expect(input(root, 'Tara').props.value).toBe('900');
    expect(hasText(root, '₹900 from you')).toBe(false);
    expect(button(root, 'Save allowance for Tara').props.disabled).toBe(false);
  });

  it('shows a load error with retry, and recovers', async () => {
    householdActions.fetchAllowances.mockImplementationOnce(() => async () => { throw failure(0); });
    const { root } = await renderScreen(AllowancesScreen, account);
    expect(hasText(root, 'internet connection')).toBe(true);
    await pressText(root, 'Try again');
    expect(hasText(root, 'internet connection')).toBe(false);
    expect(hasText(root, 'Ravi')).toBe(true);
  });

  it('explains when there are no spenders', async () => {
    serve({ members: [members[0], members[3]], allowances: [] });
    const { root } = await renderScreen(AllowancesScreen, account);
    expect(hasText(root, 'No spenders yet')).toBe(true);
  });
});
