import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Alert } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import {
  pick,
  keepLocalCopy,
  types as DocumentType,
  isErrorWithCode,
  errorCodes,
} from '@react-native-documents/picker';
import { launchCamera } from 'react-native-image-picker';
import LinearGradient from 'react-native-linear-gradient';
import CustomHeader from '../Components/Common/CustomHeader';
import BaseButton from '../Components/Common/BaseButton';
import { useTheme } from '../theme/ThemeContext';
import { parseTransactionFromPrompt } from '../services/aiTransactionParser';
import { parseTransactionsFromFile } from '../services/aiDocumentImport';
import { dataActions } from '../services/householdApp';
import AiSignInCard from '../Components/Household/AiSignInCard';
import { describeHouseholdError } from '../utils/householdErrors';
import useVoiceInput from '../hooks/useVoiceInput';

// .flat() because DocumentType.csv is a 2-element array on Android (both
// "text/csv" and "text/comma-separated-values" mime variants) but a single
// string elsewhere — flat() normalizes both into one flat type list.
const IMPORT_FILE_TYPES = [
  DocumentType.csv,
  DocumentType.plainText,
  DocumentType.images,
  DocumentType.pdf,
].flat();

// Tap one to fill the box: shows what kind of sentence the AI understands.
const EXAMPLES = ['₹500 groceries yesterday', 'Paid 120 for chai', 'Uber 340 today'];

// route.params.startWith === 'camera' opens the camera straight away (Ask
// Spending's 📷 button). The tab bar's + opens the screen as it is, so the
// person can type, speak or pick another way to add.
function AIAssistantScreen({ route }) {
  const { colors } = useTheme();
  const styles = getStyles(colors);
  const dispatch = useDispatch();
  const navigation = useNavigation();

  const categories = useSelector((state) => state.profile.categories);

  const [entryText, setEntryText] = useState('');
  const [entryStatus, setEntryStatus] = useState('idle'); // idle | loading | error | success
  const [entryError, setEntryError] = useState('');
  const [addedTransaction, setAddedTransaction] = useState(null);

  const [importStatus, setImportStatus] = useState('idle'); // idle | loading | review | error | success
  const [importSource, setImportSource] = useState(null); // 'camera' | 'file' — which button triggered the current import
  const [importError, setImportError] = useState('');
  const [importCandidates, setImportCandidates] = useState([]);
  const [importedCount, setImportedCount] = useState(0);

  const handleQuickAdd = async () => {
    if (!entryText.trim() || entryStatus === 'loading') {
      return;
    }
    setEntryStatus('loading');
    setEntryError('');
    setAddedTransaction(null);

    const result = await parseTransactionFromPrompt(entryText.trim(), categories);
    if (result.success) {
      try {
        await dispatch(dataActions.addTransaction(result.transaction));
      } catch (e) {
        // Parsed fine but couldn't be saved (e.g. offline in a household): keep their
        // text so they can send it again.
        setEntryError(describeHouseholdError(e, 'Couldn’t save that. Please try again.'));
        setEntryStatus('error');
        return;
      }
      setAddedTransaction(result.transaction);
      setEntryStatus('success');
      setEntryText('');
    } else {
      setEntryError(result.error);
      setEntryStatus('error');
    }
  };

  const runImport = async ({ uri, name, type, size }) => {
    setImportStatus('loading');
    setImportError('');
    setImportCandidates([]);

    const result = await parseTransactionsFromFile({ uri, name, type, size, categories });

    if (!result.success) {
      setImportError(result.error);
      setImportStatus('error');
      return;
    }

    // A single extracted transaction — whether from a scanned photo or a
    // single-row file — goes to the same Add/Edit screen used for manual
    // entries, prefilled, so the user can fix anything Gemini misread
    // before it touches their budget. Multiple rows (a CSV/PDF statement)
    // still go through the bulk checkbox review below.
    if (result.transactions.length === 1) {
      setImportStatus('idle');
      navigation.navigate('ManageTransaction', {
        draftTransaction: result.transactions[0],
        onSaved: () => {
          setImportStatus('success');
          setImportedCount(1);
        },
      });
      return;
    }

    setImportCandidates(result.transactions.map((t) => ({ ...t, selected: true })));
    setImportStatus('review');
  };

  const handlePickFile = async () => {
    setImportSource('file');
    let picked;
    try {
      const [result] = await pick({ type: IMPORT_FILE_TYPES });
      picked = result;
    } catch (error) {
      if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      setImportStatus('error');
      setImportError("Couldn't open that file — try again.");
      return;
    }

    // pick() may hand back a content:// uri (Android) that isn't safe to
    // assume a plain filesystem reader can open — keepLocalCopy guarantees
    // a real local path first, same guarantee the old copyTo option gave.
    const [copy] = await keepLocalCopy({
      files: [{ uri: picked.uri, fileName: picked.name || 'import' }],
      destination: 'cachesDirectory',
    });
    if (copy.status !== 'success') {
      setImportError("Couldn't read that file — try again.");
      setImportStatus('error');
      return;
    }

    await runImport({ uri: copy.localUri, name: picked.name, type: picked.type, size: picked.size });
  };

  const handleScanBill = async () => {
    setImportSource('camera');
    let response;
    try {
      response = await launchCamera({
        mediaType: 'photo',
        saveToPhotos: false,
        quality: 0.8,
      });
    } catch (error) {
      setImportStatus('error');
      setImportError("Couldn't open the camera — try again.");
      return;
    }

    if (response.didCancel || response.errorCode) {
      if (response.errorCode === 'camera_unavailable') {
        setImportStatus('error');
        setImportError('No camera available on this device.');
      } else if (response.errorCode === 'permission') {
        setImportStatus('error');
        setImportError('Camera permission is required to scan a bill — enable it in Settings.');
      }
      return;
    }

    const asset = response.assets?.[0];
    if (!asset?.uri) {
      setImportStatus('error');
      setImportError("Couldn't capture that photo — try again.");
      return;
    }

    await runImport({
      uri: asset.uri,
      name: asset.fileName || 'receipt.jpg',
      type: asset.type || 'image/jpeg',
      size: asset.fileSize,
    });
  };

  const startWith = route?.params?.startWith;
  useEffect(() => {
    if (startWith === 'camera') {
      handleScanBill();
    }
    // Once per visit (a fresh push of this screen), not on every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // What was heard goes into the box rather than straight to the AI, so the
  // person can fix a misheard word before tapping Add.
  const voice = useVoiceInput({ onFinal: (text) => setEntryText(text) });
  useEffect(() => {
    if (voice.listening && voice.transcript) {
      setEntryText(voice.transcript);
    }
  }, [voice.listening, voice.transcript]);

  const toggleCandidate = (index) => {
    setImportCandidates((prev) =>
      prev.map((candidate, i) =>
        i === index ? { ...candidate, selected: !candidate.selected } : candidate,
      ),
    );
  };

  const handleEditCandidate = (index) => {
    const { selected, ...draftTransaction } = importCandidates[index];
    navigation.navigate('ManageTransaction', {
      draftTransaction,
      localOnly: true,
      onSaved: (updated) => {
        setImportCandidates((prev) =>
          prev.map((candidate, i) => (i === index ? { ...updated, selected: true } : candidate)),
        );
      },
    });
  };

  const handleConfirmImport = async () => {
    const selected = importCandidates.filter((candidate) => candidate.selected);
    const transactions = selected.map(({ selected: _selected, ...transaction }) => transaction);
    try {
      // One all-or-nothing add in a household, so a failure never leaves half a receipt.
      await dispatch(dataActions.addTransactions(transactions));
    } catch (e) {
      // Stay on the review list with everything still selected, ready to try again.
      Alert.alert('Couldn’t add these', describeHouseholdError(e));
      return;
    }
    setImportedCount(selected.length);
    setImportCandidates([]);
    setImportStatus('success');
  };

  const handleCancelImport = () => {
    setImportCandidates([]);
    setImportStatus('idle');
  };

  const selectedCount = importCandidates.filter((c) => c.selected).length;

  const busy = entryStatus === 'loading';
  const importBusy = importStatus === 'loading';
  const canAdd = !!entryText.trim() && !busy && !voice.listening;

  const handleMicPress = () => {
    if (voice.listening) {
      voice.stop();
    } else {
      setEntryError('');
      voice.start();
    }
  };

  const handleAddAnother = () => {
    setAddedTransaction(null);
    setEntryStatus('idle');
  };

  const moreWays = [
    {
      key: 'scan',
      glyph: '📷',
      label: importBusy && importSource === 'camera' ? 'Reading…' : 'Scan a bill',
      hint: 'Receipt photo',
      onPress: handleScanBill,
      disabled: importBusy,
    },
    {
      key: 'file',
      glyph: '📄',
      label: importBusy && importSource === 'file' ? 'Reading…' : 'Choose file',
      hint: 'CSV, PDF, image',
      onPress: handlePickFile,
      disabled: importBusy,
    },
    {
      key: 'manual',
      glyph: '✍️',
      label: 'Enter manually',
      hint: 'Fill in a form',
      onPress: () => navigation.navigate('ManageTransaction'),
      disabled: false,
    },
  ];

  return (
    <View style={styles.screen}>
      <CustomHeader title="Quick Add" leftAction="close" />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        enableOnAndroid
        extraScrollHeight={20}
      >
        <AiSignInCard />

        <Text style={styles.heading}>What did you spend?</Text>
        <Text style={styles.subheading}>Type it or say it. We’ll fill in the details.</Text>

        {addedTransaction ? (
          <View style={styles.successCard}>
            <View style={styles.successRow}>
              <View style={styles.successIcon}>
                <Text style={styles.successGlyph}>✓</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.successTitle}>
                  Added ₹{addedTransaction.amount} to {addedTransaction.category}
                </Text>
                <Text style={styles.successMeta}>
                  {addedTransaction.merchant} · {addedTransaction.date}
                </Text>
              </View>
            </View>
            <View style={styles.successActions}>
              <Pressable
                onPress={handleAddAnother}
                style={[styles.pill, styles.pillOutline]}
                accessibilityRole="button"
              >
                <Text style={styles.pillOutlineLabel}>Add another</Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.goBack()}
                style={[styles.pill, styles.pillFilled]}
                accessibilityRole="button"
              >
                <Text style={styles.pillFilledLabel}>Done</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={[styles.composer, voice.listening && styles.composerListening]}>
            <TextInput
              value={entryText}
              onChangeText={setEntryText}
              placeholder="e.g. ₹500 groceries yesterday"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              multiline
              editable={!voice.listening}
            />

            {voice.listening ? (
              <Text style={styles.listeningText}>🎙️ Listening… tap ■ when you’re done</Text>
            ) : null}

            <View style={styles.composerActions}>
              <Pressable
                onPress={handleMicPress}
                disabled={busy}
                style={[styles.micButton, voice.listening && styles.micButtonActive]}
                accessibilityRole="button"
                accessibilityLabel={voice.listening ? 'Stop listening' : 'Add by voice'}
              >
                <Text style={[styles.micGlyph, voice.listening && styles.micGlyphActive]}>
                  {voice.listening ? '■' : '🎤'}
                </Text>
              </Pressable>
              <Text style={styles.composerHint} numberOfLines={2}>
                {voice.listening ? '' : 'Say something like “450 for groceries at DMart yesterday”'}
              </Text>
              <Pressable
                onPress={handleQuickAdd}
                disabled={!canAdd}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canAdd }}
                style={!canAdd && styles.dimmed}
              >
                <LinearGradient
                  colors={[colors.gradientStart, colors.gradientEnd]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.addButton}
                >
                  <Text style={styles.addLabel}>{busy ? 'Adding…' : 'Add'}</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        )}

        {voice.error ? <Text style={styles.errorText}>{voice.error}</Text> : null}
        {entryError ? <Text style={styles.errorText}>{entryError}</Text> : null}

        {!addedTransaction && !entryText ? (
          <View style={styles.chips}>
            {EXAMPLES.map((example) => (
              <Pressable
                key={example}
                onPress={() => setEntryText(example)}
                style={styles.chip}
                accessibilityRole="button"
              >
                <Text style={styles.chipText}>{example}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>More ways to add</Text>
        <View style={styles.tiles}>
          {moreWays.map((way) => (
            <Pressable
              key={way.key}
              onPress={way.onPress}
              disabled={way.disabled}
              style={[styles.tile, way.disabled && styles.dimmed]}
              accessibilityRole="button"
            >
              <View style={styles.tileIcon}>
                <Text style={styles.tileGlyph}>{way.glyph}</Text>
              </View>
              <Text style={styles.tileLabel}>{way.label}</Text>
              <Text style={styles.tileHint}>{way.hint}</Text>
            </Pressable>
          ))}
        </View>

        {importStatus === 'error' && importError ? (
          <Text style={styles.errorText}>{importError}</Text>
        ) : null}

        {importStatus === 'success' ? (
          <Text style={styles.successInline}>
            ✓ Added {importedCount} transaction{importedCount === 1 ? '' : 's'}.
          </Text>
        ) : null}

        {importStatus === 'review' ? (
          <View style={styles.reviewCard}>
            <Text style={styles.reviewTitle}>
              Found {importCandidates.length} transactions. Untick any you don’t want.
            </Text>
            {importCandidates.map((candidate, index) => (
              <Pressable
                key={`${candidate.merchant}-${candidate.date}-${index}`}
                onPress={() => toggleCandidate(index)}
                style={[styles.reviewRow, !candidate.selected && styles.reviewRowUnselected]}
              >
                <View style={[styles.checkbox, candidate.selected && styles.checkboxOn]}>
                  {candidate.selected ? <Text style={styles.checkboxTick}>✓</Text> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.reviewMerchant}>{candidate.merchant}</Text>
                  <Text style={styles.reviewMeta}>
                    {candidate.category} · {candidate.date}
                  </Text>
                </View>
                <Text style={styles.reviewAmount}>₹{candidate.amount}</Text>
                <Pressable
                  onPress={() => handleEditCandidate(index)}
                  hitSlop={10}
                  style={styles.reviewEditButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${candidate.merchant}`}
                >
                  <Text style={styles.reviewEditGlyph}>✏️</Text>
                </Pressable>
              </Pressable>
            ))}

            <View style={styles.reviewActions}>
              <BaseButton onPress={handleCancelImport} style={[styles.pill, styles.pillOutline]}>
                <Text style={styles.pillOutlineLabel}>Cancel</Text>
              </BaseButton>
              <BaseButton
                onPress={handleConfirmImport}
                disabled={selectedCount === 0}
                style={[styles.pill, styles.pillFilled, selectedCount === 0 && styles.dimmed]}
              >
                <Text style={styles.pillFilledLabel}>Add {selectedCount} selected</Text>
              </BaseButton>
            </View>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
    </View>
  );
}

const getStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 40,
    },
    flex: {
      flex: 1,
    },
    heading: {
      color: colors.text,
      fontSize: 24,
      fontWeight: '800',
    },
    subheading: {
      color: colors.textMuted,
      fontSize: 14,
      marginTop: 4,
      marginBottom: 16,
    },
    composer: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 20,
      padding: 14,
    },
    composerListening: {
      borderColor: colors.gradientStart,
    },
    input: {
      color: colors.text,
      fontSize: 17,
      minHeight: 64,
      textAlignVertical: 'top',
      padding: 0,
    },
    listeningText: {
      color: colors.gradientStart,
      fontSize: 13,
      fontWeight: '700',
      marginTop: 8,
    },
    composerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
    },
    micButton: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.successTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micButtonActive: {
      backgroundColor: colors.gradientStart,
    },
    micGlyph: {
      fontSize: 20,
    },
    micGlyphActive: {
      color: colors.white,
      fontSize: 16,
    },
    composerHint: {
      flex: 1,
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 16,
    },
    addButton: {
      borderRadius: 24,
      paddingVertical: 12,
      paddingHorizontal: 24,
    },
    addLabel: {
      color: colors.white,
      fontSize: 15,
      fontWeight: '800',
    },
    dimmed: {
      opacity: 0.5,
    },
    errorText: {
      color: colors.dining,
      fontSize: 13,
      marginTop: 10,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 12,
    },
    chip: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      paddingVertical: 7,
      paddingHorizontal: 12,
    },
    chipText: {
      color: colors.text,
      fontSize: 13,
    },
    successCard: {
      backgroundColor: colors.successTint,
      borderWidth: 1,
      borderColor: colors.gradientStart,
      borderRadius: 20,
      padding: 16,
    },
    successRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    successIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.successIconBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    successGlyph: {
      color: colors.white,
      fontSize: 18,
      fontWeight: '800',
    },
    successTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '800',
    },
    successMeta: {
      color: colors.textMuted,
      fontSize: 13,
      marginTop: 2,
    },
    successActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 8,
      marginTop: 14,
    },
    successInline: {
      color: colors.gradientStart,
      fontSize: 14,
      fontWeight: '700',
      marginTop: 12,
    },
    pill: {
      borderRadius: 18,
      paddingVertical: 9,
      paddingHorizontal: 18,
    },
    pillFilled: {
      backgroundColor: colors.gradientStart,
    },
    pillFilledLabel: {
      color: colors.white,
      fontSize: 14,
      fontWeight: '700',
    },
    pillOutline: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    pillOutlineLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
    },
    sectionTitle: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      marginTop: 28,
      marginBottom: 10,
    },
    tiles: {
      flexDirection: 'row',
      gap: 10,
    },
    tile: {
      flex: 1,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      paddingVertical: 14,
      paddingHorizontal: 10,
      alignItems: 'center',
    },
    tileIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: colors.trackDark,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 8,
    },
    tileGlyph: {
      fontSize: 20,
    },
    tileLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
    },
    tileHint: {
      color: colors.textMuted,
      fontSize: 11,
      marginTop: 2,
      textAlign: 'center',
    },
    reviewCard: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 20,
      padding: 14,
      marginTop: 16,
    },
    reviewTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
      marginBottom: 6,
    },
    reviewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
    },
    reviewRowUnselected: {
      opacity: 0.4,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.cardBorder,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    checkboxOn: {
      backgroundColor: colors.gradientStart,
      borderColor: colors.gradientStart,
    },
    checkboxTick: {
      color: colors.white,
      fontSize: 13,
      fontWeight: '800',
    },
    reviewMerchant: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    reviewMeta: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 2,
    },
    reviewAmount: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
    },
    reviewEditButton: {
      marginLeft: 12,
      padding: 4,
    },
    reviewEditGlyph: {
      fontSize: 15,
    },
    reviewActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 8,
      marginTop: 16,
    },
  });

export default AIAssistantScreen;
