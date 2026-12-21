import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { getSpendingInsight } from '../services/aiInsights';
import { parseTransactionFromPrompt } from '../services/aiTransactionParser';
import { dataActions } from '../services/householdApp';
import { selectEnvelopes, selectTransactions } from '../store/selectors';
import AiSignInCard from '../Components/Household/AiSignInCard';
import { describeHouseholdError } from '../utils/householdErrors';

const SUGGESTIONS = [
  'How much did I spend eating out this month?',
  'Where did I overspend this month?',
  'Add: paid 450 for groceries yesterday',
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A message that starts like "Add: …", "paid 450 …", "spent ₹200 on …" is
// logging spending, not asking about it — it goes to the transaction parser
// (and a review card) instead of the insight model. Anything phrased as a
// question stays a question, so "spent how much on food?" is still asked.
export function isQuickAddMessage(text) {
  const trimmed = text.trim();
  return /^(add|log|paid|spent)\b/i.test(trimmed) && !trimmed.endsWith('?');
}

// "2026-12-20" → "20 Dec". Falls back to the raw string for anything odd.
export function formatShortDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) {
    return iso;
  }
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month}` : iso;
}

export function formatRupees(amount) {
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}

// Splits an answer into plain and emphasised pieces so amounts ("₹2,100")
// and percentages ("52%") render bold, as in the chat design.
// split() with one capturing group puts the matches at the odd indexes.
const EMPHASIS = /(₹\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?%)/;
export function splitEmphasis(text) {
  return text
    .split(EMPHASIS)
    .map((part, index) => ({ text: part, bold: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

let nextId = 0;
const makeId = () => {
  nextId += 1;
  return `m${nextId}`;
};

function AskSpendingScreen() {
  const { colors } = useTheme();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const scrollRef = useRef(null);

  const transactions = useSelector(selectTransactions);
  const envelopes = useSelector(selectEnvelopes);
  const categories = useSelector((state) => state.profile.categories);

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // Each message: { id, role: 'user' | 'assistant' | 'quickAdd', text?, error?, transaction?, status? }
  // A quickAdd message's status is 'review' | 'saving' | 'saved'.
  const [messages, setMessages] = useState([]);

  const append = (message) => setMessages((prev) => [...prev, { id: makeId(), ...message }]);
  const updateMessage = (id, changes) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...changes } : m)));

  const send = async (raw) => {
    const text = (raw ?? input).trim();
    if (!text || busy) {
      return;
    }
    setInput('');
    setBusy(true);
    append({ role: 'user', text });

    if (isQuickAddMessage(text)) {
      const result = await parseTransactionFromPrompt(text, categories);
      if (result.success) {
        append({ role: 'quickAdd', transaction: result.transaction, status: 'review' });
      } else {
        append({ role: 'assistant', text: result.error, error: true });
      }
    } else {
      const result = await getSpendingInsight(text, transactions, envelopes);
      append(
        result.success
          ? { role: 'assistant', text: result.text }
          : { role: 'assistant', text: result.error, error: true },
      );
    }
    setBusy(false);
  };

  const handleSave = async (message) => {
    if (message.status !== 'review') {
      return;
    }
    updateMessage(message.id, { status: 'saving', saveError: '' });
    try {
      await dispatch(dataActions.addTransaction(message.transaction));
    } catch (e) {
      updateMessage(message.id, {
        status: 'review',
        saveError: describeHouseholdError(e, 'Couldn’t save that. Please try again.'),
      });
      return;
    }
    updateMessage(message.id, { status: 'saved' });
  };

  // ManageTransaction adds the draft itself on Save, then reports back the
  // fields it saved — so the card shows what was actually stored.
  const handleEdit = (message) => {
    navigation.navigate('ManageTransaction', {
      draftTransaction: message.transaction,
      onSaved: (saved) => updateMessage(message.id, { transaction: saved, status: 'saved' }),
    });
  };

  // The tab bar's + opens Quick Add, which goes straight to the camera and
  // handles a scanned receipt end to end — reuse that rather than a copy.
  const handleCamera = () => navigation.navigate('AIAssistant', { startWith: 'camera' });

  const handleNewChat = () => {
    setMessages([]);
    setInput('');
  };

  const iconFor = (categoryLabel) =>
    categories.find((c) => c.label === categoryLabel)?.icon || '🧾';

  const renderMessage = (message) => {
    if (message.role === 'user') {
      return (
        <LinearGradient
          key={message.id}
          colors={[colors.gradientStart, colors.gradientEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.bubble, styles.userBubble]}
        >
          <Text style={styles.userText}>{message.text}</Text>
        </LinearGradient>
      );
    }

    if (message.role === 'assistant') {
      return (
        <View key={message.id} style={[styles.bubble, styles.assistantBubble]}>
          <Text style={[styles.assistantText, message.error && styles.errorText]}>
            {message.error
              ? message.text
              : splitEmphasis(message.text).map((part, i) =>
                  part.bold ? (
                    <Text key={i} style={styles.bold}>
                      {part.text}
                    </Text>
                  ) : (
                    part.text
                  ),
                )}
          </Text>
        </View>
      );
    }

    const { transaction, status, saveError } = message;
    return (
      <View key={message.id} style={styles.quickAddCard}>
        <Text style={styles.quickAddLabel}>
          {status === 'saved' ? 'QUICK ADD · SAVED' : 'QUICK ADD · REVIEW'}
        </Text>
        <View style={styles.quickAddRow}>
          <View style={styles.categoryTile}>
            <Text style={styles.categoryGlyph}>{iconFor(transaction.category)}</Text>
          </View>
          <View style={styles.quickAddDetails}>
            <Text style={styles.quickAddMerchant} numberOfLines={1}>
              {transaction.merchant}
            </Text>
            <Text style={styles.quickAddMeta}>
              {transaction.category} · {formatShortDate(transaction.date)}
            </Text>
          </View>
          <Text style={styles.quickAddAmount}>−{formatRupees(transaction.amount)}</Text>
        </View>
        {saveError ? <Text style={[styles.errorText, styles.saveError]}>{saveError}</Text> : null}
        {status === 'saved' ? (
          <Text style={styles.savedText}>✓ Added to your spending</Text>
        ) : (
          <View style={styles.quickAddActions}>
            <Pressable
              onPress={() => handleSave(message)}
              disabled={status === 'saving'}
              style={[styles.pillButton, styles.saveButton]}
              accessibilityRole="button"
              accessibilityState={{ disabled: status === 'saving' }}
            >
              <Text style={styles.saveLabel}>{status === 'saving' ? 'Saving…' : 'Save'}</Text>
            </Pressable>
            <Pressable
              onPress={() => handleEdit(message)}
              disabled={status === 'saving'}
              style={[styles.pillButton, styles.editButton]}
              accessibilityRole="button"
            >
              <Text style={styles.editLabel}>Edit</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.roundButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Ask Spending</Text>
        <Pressable
          onPress={handleNewChat}
          style={styles.roundButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="New chat"
        >
          <Text style={styles.sparkGlyph}>✨</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.messages}
        contentContainerStyle={styles.messagesContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: true })}
      >
        <AiSignInCard />
        {messages.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Ask about your spending, or add an expense.</Text>
            {SUGGESTIONS.map((suggestion) => (
              <Pressable
                key={suggestion}
                onPress={() => send(suggestion)}
                style={styles.suggestion}
                accessibilityRole="button"
              >
                <Text style={styles.suggestionText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {messages.map(renderMessage)}
        {busy ? (
          <View style={[styles.bubble, styles.assistantBubble]}>
            <Text style={styles.thinking}>Thinking…</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.inputBar, { paddingBottom: insets.bottom + 12 }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about your spending…"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={() => send()}
        />
        <Pressable
          onPress={handleCamera}
          style={styles.roundButtonLarge}
          accessibilityRole="button"
          accessibilityLabel="Scan a receipt"
        >
          <Text style={styles.inputGlyph}>📷</Text>
        </Pressable>
        <Pressable
          onPress={() => send()}
          disabled={busy || !input.trim()}
          style={[styles.roundButtonLarge, (busy || !input.trim()) && styles.dimmed]}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: busy || !input.trim() }}
        >
          <Text style={styles.sendGlyph}>➤</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    roundButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backGlyph: {
      color: colors.text,
      fontSize: 24,
      lineHeight: 26,
      marginTop: -2,
    },
    sparkGlyph: {
      fontSize: 16,
    },
    title: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
    },
    messages: {
      flex: 1,
    },
    messagesContent: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 16,
      gap: 12,
    },
    bubble: {
      maxWidth: '80%',
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    userBubble: {
      alignSelf: 'flex-end',
      borderBottomRightRadius: 6,
    },
    assistantBubble: {
      alignSelf: 'flex-start',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderBottomLeftRadius: 6,
    },
    userText: {
      color: colors.white,
      fontSize: 14,
      lineHeight: 20,
    },
    assistantText: {
      color: colors.text,
      fontSize: 14,
      lineHeight: 20,
    },
    bold: {
      fontWeight: '800',
    },
    errorText: {
      color: colors.dining,
    },
    thinking: {
      color: colors.textMuted,
      fontSize: 14,
      fontStyle: 'italic',
    },
    quickAddCard: {
      alignSelf: 'flex-start',
      width: '85%',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 18,
      padding: 14,
    },
    quickAddLabel: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.8,
      marginBottom: 10,
    },
    quickAddRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    categoryTile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.trackDark,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    categoryGlyph: {
      fontSize: 18,
    },
    quickAddDetails: {
      flex: 1,
    },
    quickAddMerchant: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '700',
    },
    quickAddMeta: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 2,
    },
    quickAddAmount: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
      marginLeft: 8,
    },
    saveError: {
      fontSize: 13,
      marginTop: 10,
    },
    quickAddActions: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 14,
    },
    pillButton: {
      borderRadius: 16,
      paddingVertical: 7,
      paddingHorizontal: 16,
    },
    saveButton: {
      backgroundColor: colors.gradientStart,
    },
    saveLabel: {
      color: colors.white,
      fontSize: 13,
      fontWeight: '700',
    },
    editButton: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    editLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
    },
    savedText: {
      color: colors.gradientStart,
      fontSize: 13,
      fontWeight: '700',
      marginTop: 12,
    },
    emptyState: {
      gap: 8,
      marginTop: 8,
    },
    emptyTitle: {
      color: colors.textMuted,
      fontSize: 14,
      marginBottom: 4,
    },
    suggestion: {
      alignSelf: 'flex-start',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      paddingVertical: 8,
      paddingHorizontal: 12,
    },
    suggestionText: {
      color: colors.text,
      fontSize: 13,
    },
    inputBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 10,
    },
    input: {
      flex: 1,
      color: colors.text,
      fontSize: 14,
      minHeight: 48,
      maxHeight: 120,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 24,
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 14,
      textAlignVertical: 'center',
    },
    roundButtonLarge: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputGlyph: {
      fontSize: 18,
    },
    sendGlyph: {
      color: colors.text,
      fontSize: 18,
    },
    dimmed: {
      opacity: 0.5,
    },
  });

export default AskSpendingScreen;
