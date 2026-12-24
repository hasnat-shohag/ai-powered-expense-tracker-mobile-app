import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Camera from "lucide-react-native/icons/camera";
import ImageIcon from "lucide-react-native/icons/image";
import Mic from "lucide-react-native/icons/mic";
import Square from "lucide-react-native/icons/square";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useReducedMotion } from "../../design/useReducedMotion";
import { Button, IconButton, Surface, Text } from "../../ui";

export type ComposerProps = {
  text: string;
  onChangeText: (t: string) => void;
  /** Queue the typed text as a capture. */
  onSend: () => void;
  listening: boolean;
  /** Live transcript (committed + interim) while listening. */
  transcript: string;
  /** Start recording, or stop when already listening. */
  onToggleVoice: () => void;
  onCamera: () => void;
  onGallery: () => void;
  /** Admin feature switch; false hides the mic. Default true. */
  voiceEnabled?: boolean;
  /** Admin feature switch; false hides camera and gallery. Default true. */
  receiptsEnabled?: boolean;
};

const MIC_BOX = 44;

/**
 * Pulsing ring behind the mic while recording. Under reduce motion it is a
 * static accent ring.
 */
function PulseRing({ active }: { active: boolean }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const p = useSharedValue(0);

  useEffect(() => {
    if (active && !reduced) {
      p.value = 0;
      p.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1, false);
    } else {
      cancelAnimation(p);
      p.value = 0;
    }
    return () => cancelAnimation(p);
  }, [active, reduced, p]);

  const style = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 0.6 * (1 - p.value),
    transform: [{ scale: reduced ? 1.15 : 1 + 0.6 * p.value }],
  }));

  if (!active) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.ring, { borderColor: c.accent }, style]}
    />
  );
}

/**
 * Bottom-docked capture composer: multiline input, mic / camera / gallery,
 * send. While recording the input is replaced by the live transcript and send
 * becomes Stop.
 */
export function Composer({
  text,
  onChangeText,
  onSend,
  listening,
  transcript,
  onToggleVoice,
  onCamera,
  onGallery,
  voiceEnabled = true,
  receiptsEnabled = true,
}: ComposerProps) {
  const { c } = useTheme();
  const canSend = text.trim().length > 0;
  const transcriptRef = useRef<ScrollView>(null);

  return (
    <Surface raised radius="lg" padded={false} style={styles.box}>
      {listening ? (
        <View style={styles.inputArea} accessibilityLiveRegion="polite">
          <Text variant="label" tone="muted" style={styles.listeningLabel}>
            Listening
          </Text>
          {/* Long dictation scrolls, so the newest words stay reachable. */}
          <ScrollView
            ref={transcriptRef}
            style={styles.transcript}
            onContentSizeChange={() => transcriptRef.current?.scrollToEnd()}
          >
            <Text variant="body" tone={transcript ? "default" : "muted"}>
              {transcript || "Say what you spent, for example lunch 320 cash"}
            </Text>
          </ScrollView>
        </View>
      ) : (
        <TextInput
          value={text}
          onChangeText={onChangeText}
          placeholder="What did you spend on?"
          placeholderTextColor={c.textMuted}
          multiline
          autoFocus
          selectionColor={c.text}
          accessibilityLabel="What did you spend on?"
          style={[
            styles.inputArea,
            styles.input,
            { color: c.text, fontFamily: fontFamily["400"] },
          ]}
        />
      )}

      <View style={styles.toolbar}>
        <View style={styles.tools}>
          {voiceEnabled || listening ? (
            <View style={styles.micWrap}>
              <PulseRing active={listening} />
              <IconButton
                icon={Mic}
                label={listening ? "Stop recording" : "Record voice"}
                onPress={onToggleVoice}
                variant={listening ? "accent" : "plain"}
              />
            </View>
          ) : null}
          {receiptsEnabled ? (
            <>
              <IconButton icon={Camera} label="Take receipt photo" onPress={onCamera} />
              <IconButton icon={ImageIcon} label="Choose from gallery" onPress={onGallery} />
            </>
          ) : null}
        </View>
        {listening ? (
          <Button label="Stop" icon={Square} onPress={onToggleVoice} variant="secondary" />
        ) : (
          <IconButton
            icon={ArrowUp}
            label="Add capture"
            onPress={onSend}
            variant="accent"
            disabled={!canSend}
          />
        )}
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "visible" },
  transcript: { maxHeight: 120 },
  inputArea: {
    minHeight: 56,
    maxHeight: 140,
    paddingHorizontal: tokens.space[4],
    paddingTop: tokens.space[3],
    paddingBottom: tokens.space[2],
  },
  input: {
    fontSize: tokens.type.body.fontSize,
    lineHeight: tokens.type.body.lineHeight,
    textAlignVertical: "top",
  },
  listeningLabel: { marginBottom: tokens.space[1] },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: tokens.space[2],
    paddingBottom: tokens.space[2],
  },
  tools: { flexDirection: "row", alignItems: "center", gap: tokens.space[1] },
  micWrap: { width: MIC_BOX, height: MIC_BOX, alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    width: MIC_BOX,
    height: MIC_BOX,
    borderRadius: MIC_BOX / 2,
    borderWidth: 2,
  },
});
