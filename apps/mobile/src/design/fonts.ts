import { useFonts } from "expo-font";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import {
  NotoSansBengali_400Regular,
  NotoSansBengali_500Medium,
  NotoSansBengali_700Bold,
} from "@expo-google-fonts/noto-sans-bengali";
// legacy: remove in Task 4.6
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";

/** Registered family names per weight (Inter for Latin). */
export const fontFamily = {
  "400": "Inter_400Regular",
  "500": "Inter_500Medium",
  "600": "Inter_600SemiBold",
  "700": "Inter_700Bold",
} as const;

/**
 * Load the type system: Inter carries Latin text; Noto Sans Bengali carries
 * the taka sign and any Bangla via platform glyph fallback, so both are
 * registered. Returns `[loaded, error]`; render a splash until `loaded`.
 */
export function useAppFonts(): [boolean, Error | null] {
  return useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    NotoSansBengali_400Regular,
    NotoSansBengali_500Medium,
    NotoSansBengali_700Bold,
    // legacy: remove in Task 4.6
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_700Bold,
  });
}
