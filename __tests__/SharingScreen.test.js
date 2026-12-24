import SharingScreen from '../src/Screens/SharingScreen';
import { dataActions, householdActions } from '../src/services/householdApp';
import { act, hasText, pressText, renderScreen } from '../jest/renderScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('../src/services/householdApp', () => ({
  householdActions: { fetchSharing: jest.fn() },
  dataActions: { setSharing: jest.fn() },
}));

const account = {
  household: {
    user: { id: 'u2', email: 'ravi@example.com', name: 'Ravi' },
    current: { id: 'h1', name: 'Sharma family', role: 'SPENDER', membershipId: 'm2' },
  },
};
const overview = {
  everyone: null,
  members: [
    { membershipId: 'm1', name: 'Asha', role: 'OWNER', explicit: null, effective: 'TOTAL' },
    { membershipId: 'm3', name: 'Tara', role: 'SPENDER', explicit: 'FULL', effective: 'FULL' },
  ],
};
const failure = (status) => Object.assign(new Error('x'), { status });
const serve = (data) => householdActions.fetchSharing.mockImplementation(() => async () => data);

const option = (root, name, label) =>
  root.findAll(
    (n) => n.props.accessibilityLabel?.startsWith(`${name}: ${label}.`) && 'onPress' in n.props,
  )[0];
const isSelected = (root, name, label) =>
  option(root, name, label).props.accessibilityState.selected;
const choose = (root, name, label) =>
  act(async () => {
    const target = option(root, name, label);
    if (!target.props.disabled) {
      target.props.onPress();
    }
  });

beforeEach(() => {
  jest.clearAllMocks();
  serve(overview);
  dataActions.setSharing.mockImplementation(() => async () => {});
});

describe('SharingScreen', () => {
  it('shows what each person sees now, including defaults', async () => {
    const { root } = await renderScreen(SharingScreen, account);
    expect(isSelected(root, 'Asha', 'Total only')).toBe(true);
    expect(isSelected(root, 'Asha', 'Full details')).toBe(false);
    expect(isSelected(root, 'Tara', 'Full details')).toBe(true);
  });

  it('never offers to hide totals from an owner or earner', async () => {
    const { root } = await renderScreen(SharingScreen, account);
    expect(option(root, 'Asha', 'Nothing')).toBeUndefined();
    expect(option(root, 'Tara', 'Nothing')).toBeDefined();
  });

  it('is honest that changes only apply to later spending, and that full details include budgets', async () => {
    const { root } = await renderScreen(SharingScreen, account);
    expect(hasText(root, 'applies to spending you add from now on')).toBe(true);
    expect(hasText(root, 'your personal budgets and their limits')).toBe(true);
  });

  it('saves a choice for that person only', async () => {
    const { root } = await renderScreen(SharingScreen, account);
    await choose(root, 'Tara', 'Nothing');
    expect(dataActions.setSharing).toHaveBeenCalledWith({ viewerId: 'm3', level: 'NONE' });
    expect(isSelected(root, 'Tara', 'Nothing')).toBe(true);
    expect(isSelected(root, 'Tara', 'Full details')).toBe(false);
    expect(isSelected(root, 'Asha', 'Total only')).toBe(true);
  });

  it('does not save the choice that is already set', async () => {
    const { root } = await renderScreen(SharingScreen, account);
    await choose(root, 'Asha', 'Total only');
    expect(dataActions.setSharing).not.toHaveBeenCalled();
  });

  it('does not show a new choice as set, or accept another, until the server has it', async () => {
    let finish;
    dataActions.setSharing.mockImplementation(() => () => new Promise((resolve) => { finish = resolve; }));
    const { root } = await renderScreen(SharingScreen, account);
    await choose(root, 'Tara', 'Nothing');
    expect(isSelected(root, 'Tara', 'Full details')).toBe(true);
    await choose(root, 'Tara', 'Total only');
    expect(dataActions.setSharing).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(isSelected(root, 'Tara', 'Nothing')).toBe(true);
  });

  it('when saving fails, says why and keeps showing the real setting', async () => {
    dataActions.setSharing.mockImplementation(() => async () => { throw failure(0); });
    const { root } = await renderScreen(SharingScreen, account);
    await choose(root, 'Tara', 'Nothing');
    expect(hasText(root, 'internet connection')).toBe(true);
    expect(isSelected(root, 'Tara', 'Full details')).toBe(true);
    expect(isSelected(root, 'Tara', 'Nothing')).toBe(false);
  });

  it('shows a load error with retry, and recovers', async () => {
    householdActions.fetchSharing.mockImplementationOnce(() => async () => { throw failure(0); });
    const { root } = await renderScreen(SharingScreen, account);
    expect(hasText(root, 'internet connection')).toBe(true);
    await pressText(root, 'Try again');
    expect(hasText(root, 'internet connection')).toBe(false);
    expect(hasText(root, 'Tara')).toBe(true);
  });

  it('explains when nobody else is in the household', async () => {
    serve({ everyone: null, members: [] });
    const { root } = await renderScreen(SharingScreen, account);
    expect(hasText(root, 'just you so far')).toBe(true);
  });
});
