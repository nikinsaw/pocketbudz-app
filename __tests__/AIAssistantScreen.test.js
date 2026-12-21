import { launchCamera } from 'react-native-image-picker';
import { __recognizer as recognizer, SpeechRecognitionError } from 'react-native-nitro-speech';
import AIAssistantScreen from '../src/Screens/AIAssistantScreen';
import { dataActions } from '../src/services/householdApp';
import { parseTransactionFromPrompt } from '../src/services/aiTransactionParser';
import { act, hasText, pressExactText, pressText, renderScreen, typeInto } from '../jest/renderScreen';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));
jest.mock('../src/services/householdApp', () => ({
  dataActions: { addTransaction: jest.fn(), addTransactions: jest.fn() },
  householdActions: {},
}));
jest.mock('../src/services/aiTransactionParser', () => ({ parseTransactionFromPrompt: jest.fn() }));

const PLACEHOLDER = 'e.g. ₹500 groceries yesterday';
const parsed = { merchant: 'DMart', category: 'Groceries', amount: 450, date: '2026-12-20' };
const inputValue = (root) =>
  root.findAll((n) => n.props.placeholder === PLACEHOLDER && n.props.onChangeText)[0].props.value;

// Renders the screen as the stack would, with an optional route.
const withRoute = (params) =>
  function Routed() {
    return <AIAssistantScreen route={{ params }} />;
  };

beforeEach(() => {
  jest.clearAllMocks();
  dataActions.addTransaction.mockImplementation(() => () => Promise.resolve());
  parseTransactionFromPrompt.mockResolvedValue({ success: true, transaction: parsed });
  launchCamera.mockResolvedValue({ didCancel: true });
});

describe('opening Quick Add', () => {
  it('from the + button shows the screen without opening the camera', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    expect(launchCamera).not.toHaveBeenCalled();
    expect(hasText(root, 'What did you spend?')).toBe(true);
  });

  it('with startWith camera goes straight to the camera', async () => {
    await renderScreen(withRoute({ startWith: 'camera' }));
    expect(launchCamera).toHaveBeenCalledTimes(1);
  });
});

describe('typing', () => {
  it('an example chip fills the box', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, 'Paid 120 for chai');
    expect(inputValue(root)).toBe('Paid 120 for chai');
  });

  it('after adding, shows what was added, and Add another clears it', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await typeInto(root, PLACEHOLDER, '450 groceries at DMart');
    await pressExactText(root, 'Add');
    expect(dataActions.addTransaction).toHaveBeenCalledWith(parsed);
    expect(hasText(root, 'Added ₹450 to Groceries')).toBe(true);
    await pressText(root, 'Add another');
    expect(hasText(root, 'Added ₹450')).toBe(false);
    expect(inputValue(root)).toBe('');
  });

  it('Add does nothing while the box is empty', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressExactText(root, 'Add');
    expect(parseTransactionFromPrompt).not.toHaveBeenCalled();
  });
});

describe('voice', () => {
  const speak = (callback, ...args) => act(async () => recognizer.callbacks[callback](...args));

  it('fills the box live with what was heard, without saving until Add', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, '🎤');
    expect(recognizer.startListening).toHaveBeenCalledWith(expect.objectContaining({ locale: 'en-IN' }));
    expect(hasText(root, 'Listening')).toBe(true);

    await speak('onReadyForSpeech');
    await speak('onResult', ['450 for groceries']);
    expect(inputValue(root)).toBe('450 for groceries');

    await speak('onResult', ['450 for groceries', 'at DMart yesterday']);
    await speak('onRecordingStopped');
    expect(inputValue(root)).toBe('450 for groceries at DMart yesterday');
    expect(hasText(root, 'Listening')).toBe(false);
    expect(parseTransactionFromPrompt).not.toHaveBeenCalled();

    await pressExactText(root, 'Add');
    expect(parseTransactionFromPrompt).toHaveBeenCalledWith(
      '450 for groceries at DMart yesterday',
      expect.any(Array),
    );
  });

  it('tapping the mic again stops listening and keeps what was heard', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, '🎤');
    await speak('onResult', ['chai 40']);
    await pressText(root, '■');
    expect(recognizer.stopListening).toHaveBeenCalled();
    await speak('onRecordingStopped');
    expect(hasText(root, 'Listening')).toBe(false);
    expect(inputValue(root)).toBe('chai 40');
  });

  it('says so when nothing was heard', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, '🎤');
    await speak('onError', SpeechRecognitionError.RecognitionTaskFailed);
    expect(hasText(root, 'Didn’t catch that')).toBe(true);
  });

  it('says so when microphone permission is refused', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, '🎤');
    await speak('onPermissionDenied');
    expect(hasText(root, 'Microphone permission is needed')).toBe(true);
    expect(hasText(root, 'Listening')).toBe(false);
  });
});

describe('more ways to add', () => {
  it('Enter manually opens the transaction form', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, 'Enter manually');
    expect(mockNavigate).toHaveBeenCalledWith('ManageTransaction');
  });

  it('Scan a bill opens the camera', async () => {
    const { root } = await renderScreen(AIAssistantScreen);
    await pressText(root, 'Scan a bill');
    expect(launchCamera).toHaveBeenCalledTimes(1);
  });
});
