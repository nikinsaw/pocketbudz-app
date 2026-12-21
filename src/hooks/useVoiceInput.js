import { useMemo, useRef, useState } from 'react';
import { useRecognizer, SpeechRecognitionError } from 'react-native-nitro-speech';

// Indian English by default, so "₹500 at DMart" and Indian merchant names
// come through as written rather than Americanised.
const LOCALE = 'en-IN';

// Stop on its own after this much silence, so "450 for chai" needs no extra tap.
const SILENCE_MS = 2500;

// Speech-to-text on the phone's own recogniser (react-native-nitro-speech).
// `transcript` updates live while the person speaks; `onFinal(text)` gets what
// was heard once the recogniser stops. The library asks for microphone and
// speech permission itself.
export default function useVoiceInput({ onFinal } = {}) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const latest = useRef('');
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  // useRecognizer re-binds whenever this object changes, so keep it stable.
  const callbacks = useMemo(
    () => ({
      onReadyForSpeech: () => setListening(true),
      onResult: (batches) => {
        const text = batches.join(' ').trim();
        latest.current = text;
        setTranscript(text);
      },
      onRecordingStopped: () => {
        setListening(false);
        if (latest.current && onFinalRef.current) {
          onFinalRef.current(latest.current);
        }
      },
      onError: (code) => {
        setListening(false);
        if (code === SpeechRecognitionError.RecognitionTaskFailed) {
          setError('Didn’t catch that. Tap the mic and try again.');
        } else if (
          code === SpeechRecognitionError.LocaleNotSupported ||
          code === SpeechRecognitionError.OnDeviceNotSupported
        ) {
          setError('Speech recognition isn’t available on this phone.');
        } else {
          setError('Voice input isn’t working right now. Try typing instead.');
        }
      },
      onPermissionDenied: () => {
        setListening(false);
        setError('Microphone permission is needed to add by voice. You can enable it in Settings.');
      },
    }),
    [],
  );

  const recognizer = useRecognizer(callbacks);

  const start = () => {
    setError('');
    setTranscript('');
    latest.current = '';
    setListening(true);
    recognizer.startListening({
      locale: LOCALE,
      autoFinishRecognitionMs: SILENCE_MS,
      startHapticFeedbackStyle: 'light',
      stopHapticFeedbackStyle: 'light',
    });
  };

  const stop = () => {
    recognizer.stopListening();
    setListening(false);
  };

  return { listening, transcript, error, start, stop };
}
