import AskSpendingScreen, {
  formatShortDate,
  isQuickAddMessage,
  splitEmphasis,
} from '../src/Screens/AskSpendingScreen';
import HomeHeader from '../src/Components/Home/HomeHeader';
import { dataActions } from '../src/services/householdApp';
import { getSpendingInsight } from '../src/services/aiInsights';
import { parseTransactionFromPrompt } from '../src/services/aiTransactionParser';
import { act, hasText, pressText, pressExactText, renderScreen, typeInto } from '../jest/renderScreen';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));
jest.mock('../src/services/householdApp', () => ({
  dataActions: { addTransaction: jest.fn() },
  householdActions: {},
}));
jest.mock('../src/services/aiInsights', () => ({ getSpendingInsight: jest.fn() }));
jest.mock('../src/services/aiTransactionParser', () => ({ parseTransactionFromPrompt: jest.fn() }));

const categories = [
  { key: 'groceries', label: 'Groceries', icon: '🛒', colorKey: 'groceries' },
  { key: 'dining', label: 'Dining Out', icon: '🍽️', colorKey: 'dining' },
];
const dmart = { merchant: 'DMart', category: 'Groceries', amount: 450, date: '2026-12-20' };
const PLACEHOLDER = 'Ask about your spending…';

beforeEach(() => {
  jest.clearAllMocks();
  dataActions.addTransaction.mockImplementation(() => () => Promise.resolve());
  parseTransactionFromPrompt.mockResolvedValue({ success: true, transaction: dmart });
  getSpendingInsight.mockResolvedValue({ success: true, text: 'You spent ₹2,100 on Dining Out.' });
});

async function say(root, text) {
  await typeInto(root, PLACEHOLDER, text);
  await pressExactText(root, '➤');
}

describe('helpers', () => {
  it('tells logging spending apart from asking about it', () => {
    expect(isQuickAddMessage('Add: paid 450 for groceries at DMart yesterday')).toBe(true);
    expect(isQuickAddMessage('paid 200 for chai')).toBe(true);
    expect(isQuickAddMessage('How much did I spend eating out this month?')).toBe(false);
    expect(isQuickAddMessage('spent how much on food?')).toBe(false);
    expect(isQuickAddMessage('address change')).toBe(false);
  });

  it('formats dates and bolds amounts', () => {
    expect(formatShortDate('2026-12-20')).toBe('20 Dec');
    expect(splitEmphasis('You spent ₹2,100 — 52% of it.')).toEqual([
      { text: 'You spent ', bold: false },
      { text: '₹2,100', bold: true },
      { text: ' — ', bold: false },
      { text: '52%', bold: true },
      { text: ' of it.', bold: false },
    ]);
  });
});

describe('asking a question', () => {
  it('shows the question and the answer as chat bubbles', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'How much did I spend eating out this month?');
    expect(getSpendingInsight).toHaveBeenCalledWith(
      'How much did I spend eating out this month?',
      expect.any(Array),
      expect.any(Array),
    );
    expect(parseTransactionFromPrompt).not.toHaveBeenCalled();
    expect(hasText(root, 'How much did I spend eating out this month?')).toBe(true);
    expect(hasText(root, '₹2,100')).toBe(true);
  });

  it('shows the error in the chat when the answer fails', async () => {
    getSpendingInsight.mockResolvedValue({ success: false, error: 'AI is unavailable right now.' });
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Where did I overspend?');
    expect(hasText(root, 'AI is unavailable right now.')).toBe(true);
  });
});

describe('the quick-add card', () => {
  it('shows the parsed transaction for review without saving it', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Add: paid 450 for groceries at DMart yesterday');
    expect(parseTransactionFromPrompt).toHaveBeenCalledWith(
      'Add: paid 450 for groceries at DMart yesterday',
      categories,
    );
    expect(getSpendingInsight).not.toHaveBeenCalled();
    expect(hasText(root, 'QUICK ADD · REVIEW')).toBe(true);
    expect(hasText(root, 'DMart')).toBe(true);
    expect(hasText(root, 'Groceries · 20 Dec')).toBe(true);
    expect(hasText(root, '−₹450')).toBe(true);
    expect(hasText(root, '🛒')).toBe(true);
    expect(dataActions.addTransaction).not.toHaveBeenCalled();
  });

  it('Save adds the transaction through the data action, once', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Add: paid 450 for groceries at DMart yesterday');
    await pressExactText(root, 'Save');
    expect(dataActions.addTransaction).toHaveBeenCalledTimes(1);
    expect(dataActions.addTransaction).toHaveBeenCalledWith(dmart);
    expect(hasText(root, 'QUICK ADD · SAVED')).toBe(true);
    expect(hasText(root, 'Save')).toBe(false);
  });

  it('keeps the card and says why when saving fails', async () => {
    dataActions.addTransaction.mockImplementation(() => () =>
      Promise.reject(Object.assign(new Error('x'), { status: 0 })),
    );
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Add: paid 450 for groceries at DMart yesterday');
    await pressExactText(root, 'Save');
    expect(hasText(root, 'QUICK ADD · REVIEW')).toBe(true);
    expect(hasText(root, 'internet connection')).toBe(true);
  });

  it('Edit opens the transaction form prefilled, and marks the card saved after', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Add: paid 450 for groceries at DMart yesterday');
    await pressExactText(root, 'Edit');
    expect(mockNavigate).toHaveBeenCalledWith(
      'ManageTransaction',
      expect.objectContaining({ draftTransaction: dmart }),
    );
    const { onSaved } = mockNavigate.mock.calls[0][1];
    await act(async () => onSaved({ ...dmart, amount: 500 }));
    expect(hasText(root, 'QUICK ADD · SAVED')).toBe(true);
    expect(hasText(root, '−₹500')).toBe(true);
    expect(dataActions.addTransaction).not.toHaveBeenCalled();
  });

  it('shows the parser error instead of a card when it cannot understand', async () => {
    parseTransactionFromPrompt.mockResolvedValue({ success: false, error: 'Couldn’t understand that' });
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Add something');
    expect(hasText(root, 'Couldn’t understand that')).toBe(true);
    expect(hasText(root, 'QUICK ADD')).toBe(false);
  });
});

describe('header and input bar', () => {
  it('the camera button opens the existing receipt-scan flow', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await pressText(root, '📷');
    expect(mockNavigate).toHaveBeenCalledWith('AIAssistant', { startWith: 'camera' });
  });

  it('back closes the screen and ✨ starts a new chat', async () => {
    const { root } = await renderScreen(AskSpendingScreen, { profile: { categories } });
    await say(root, 'Am I on track?');
    expect(hasText(root, 'Am I on track?')).toBe(true);
    await pressText(root, '✨');
    expect(hasText(root, 'Am I on track?')).toBe(false);
    await pressText(root, '‹');
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('the home header chat icon opens Ask Spending', async () => {
    const { root } = await renderScreen(HomeHeader);
    await pressText(root, '💬');
    expect(mockNavigate).toHaveBeenCalledWith('AskSpending');
  });
});
