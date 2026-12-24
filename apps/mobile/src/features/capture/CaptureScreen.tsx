import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Inbox from "lucide-react-native/icons/inbox";
import WifiOff from "lucide-react-native/icons/wifi-off";
import X from "lucide-react-native/icons/x";
import { useAppConfig } from "../../api/appConfig";
import { ApiError } from "../../api/client";
import {
  captureReceiptFromLibrary,
  captureReceiptPhoto,
  captureText,
  deleteCaptureFile,
  requestVoicePermission,
  startVoiceCapture,
  stopVoiceCapture,
  useVoiceEnd,
  useVoiceError,
  useVoiceResult,
} from "../../capture";
import {
  listPendingCaptures,
  removePendingCaptures,
  updatePendingCaptureText,
  type PendingCapture,
} from "../../db";
import { drainAndParse, type Draft } from "../../drain";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { Button, EmptyState, IconButton, Surface, Text } from "../../ui";
import {
  accumulateTranscript,
  appendToComposer,
  classifyParseError,
  readingLabel,
  reviewLabel,
  type ParseFailure,
} from "./captureModel";
import { Composer } from "./Composer";
import { QueuedList } from "./QueuedList";

export type CaptureScreenProps = {
  onClose: () => void;
  onDraftReady: (draft: Draft) => void;
};

/**
 * Capture: type, speak or photograph, each written to the local pending queue
 * (works offline). "Review N" drains everything through /parse into one
 * editable draft. Only that step needs the network; a failure leaves every
 * capture queued so a retry is safe.
 */
export function CaptureScreen({ onClose, onDraftReady }: CaptureScreenProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { features } = useAppConfig();
  const [text, setText] = useState("");
  const [captures, setCaptures] = useState<PendingCapture[]>([]);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [failure, setFailure] = useState<ParseFailure | null>(null);
  const pending = captures.length;

  // Committed final segments + the latest shown text (committed + interim), so
  // something is still captured if only interim results ever arrive. Capture
  // happens on the `end` event, not on the stop tap: the recognizer emits its
  // most accurate final result slightly AFTER stop().
  const committedRef = useRef("");
  const lastShownRef = useRef("");
  const listeningRef = useRef(false);
  listeningRef.current = listening;

  const refresh = useCallback(async () => setCaptures(await listPendingCaptures()), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Leaving the screen mid-recording stops the recognizer.
  useEffect(
    () => () => {
      if (listeningRef.current) stopVoiceCapture();
    },
    [],
  );

  useVoiceResult((t, isFinal) => {
    const next = accumulateTranscript(committedRef.current, t, isFinal);
    committedRef.current = next.committed;
    lastShownRef.current = next.shown;
    setTranscript(next.shown);
  });
  useVoiceEnd(() => {
    setListening(false);
    const said = (committedRef.current || lastShownRef.current).trim();
    committedRef.current = "";
    lastShownRef.current = "";
    setTranscript("");
    // The transcript goes into the composer rather than straight to the queue:
    // the recognizer mishears amounts and names, so the user corrects it first.
    if (said) setText((prev) => appendToComposer(prev, said));
  });
  useVoiceError((code, message) => {
    setListening(false);
    // "no-speech" just means silence: not worth an alert.
    if (code === "no-speech") return;
    Alert.alert("Voice unavailable", `${message} (${code})`);
  });

  const addText = async () => {
    const raw = text.trim();
    if (!raw) return;
    await captureText(raw);
    setText("");
    void refresh();
  };

  const toggleVoice = async () => {
    if (listening) {
      // Stop only. The final transcript arrives on `end` (see useVoiceEnd).
      stopVoiceCapture();
      setListening(false);
      return;
    }
    const ok = await requestVoicePermission();
    if (!ok) {
      Alert.alert("Microphone needed", "Allow microphone access to capture by voice.");
      return;
    }
    committedRef.current = "";
    lastShownRef.current = "";
    setTranscript("");
    setListening(true);
    startVoiceCapture();
  };

  const addImage = async (fromCamera: boolean) => {
    try {
      const id = fromCamera ? await captureReceiptPhoto() : await captureReceiptFromLibrary();
      if (id) void refresh();
    } catch {
      Alert.alert("Could not add image", "Try again or pick another image.");
    }
  };

  const removeCapture = async (cap: PendingCapture) => {
    await removePendingCaptures([cap.id]);
    if (cap.imagePath) await deleteCaptureFile(cap.imagePath);
    void refresh();
  };

  const updateCaptureText = async (id: string, newText: string) => {
    if (!newText.trim()) return;
    await updatePendingCaptureText(id, newText.trim());
    void refresh();
  };

  // Set synchronously before any await so a double tap cannot start two parses.
  const reviewingRef = useRef(false);
  const review = async () => {
    if (reviewing || reviewingRef.current) return;
    reviewingRef.current = true;
    setFailure(null);
    setReviewing(true);
    try {
      const draft = await drainAndParse();
      onDraftReady(draft);
    } catch (e) {
      setFailure(
        classifyParseError(e instanceof ApiError ? e.status : null, e instanceof ApiError ? e.body : null),
      );
    } finally {
      reviewingRef.current = false;
      setReviewing(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header">
          Add expense
        </Text>
        <IconButton icon={X} label="Close" onPress={onClose} variant="filled" />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {pending === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Nothing waiting"
              body="Type, speak or snap a receipt. Each capture waits here until you review it."
            />
          ) : (
            <QueuedList
              captures={captures}
              onRemove={(cap) => void removeCapture(cap)}
              onUpdateText={(id, t) => void updateCaptureText(id, t)}
            />
          )}

          {failure ? (
            <Surface style={styles.failure} accessibilityLiveRegion="polite">
              <View style={styles.failureText}>
                {failure.kind === "offline" ? (
                  <WifiOff size={20} color={c.textMuted} strokeWidth={1.75} />
                ) : null}
                <Text variant="body" style={styles.flex}>
                  {failure.kind === "offline"
                    ? "Parsing needs a connection. Your captures are saved."
                    : `${failure.message} Your captures are saved.`}
                </Text>
              </View>
              <Button label="Retry" variant="secondary" onPress={() => void review()} />
            </Surface>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.dock,
            { paddingBottom: insets.bottom + tokens.space[3], borderTopColor: c.line },
          ]}
        >
          {pending > 0 ? (
            <View style={styles.reviewRow}>
              {reviewing ? (
                <Text
                  variant="label"
                  tone="muted"
                  accessibilityLiveRegion="polite"
                  style={styles.reading}
                >
                  {readingLabel(pending)}
                </Text>
              ) : null}
              <Button
                label={reviewLabel(pending)}
                onPress={() => void review()}
                loading={reviewing}
                fullWidth
                accessibilityHint="Reads your captures into expenses you can check before saving"
              />
            </View>
          ) : null}
          <Composer
            text={text}
            onChangeText={setText}
            onSend={() => void addText()}
            listening={listening}
            transcript={transcript}
            onToggleVoice={() => void toggleVoice()}
            onCamera={() => void addImage(true)}
            onGallery={() => void addImage(false)}
            voiceEnabled={features.voice}
            receiptsEnabled={features.receipts}
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    paddingBottom: tokens.space[2],
  },
  body: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[2],
    paddingBottom: tokens.space[6],
    gap: tokens.space[4],
  },
  failure: { gap: tokens.space[3] },
  failureText: { flexDirection: "row", alignItems: "flex-start", gap: tokens.space[3] },
  dock: {
    paddingHorizontal: tokens.space[3],
    paddingTop: tokens.space[3],
    gap: tokens.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reviewRow: { gap: tokens.space[2], paddingHorizontal: tokens.space[2] },
  reading: { textAlign: "center" },
});
