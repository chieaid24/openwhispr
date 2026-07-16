import { getValidationMessage } from "./hotkeyValidator";
import { getPlatform } from "./platform";

export function validateHotkeyForSlot(hotkey: string): string | null {
  const platform = getPlatform();
  const formatError = getValidationMessage(hotkey, platform);
  if (formatError) return formatError;
  return null;
}
