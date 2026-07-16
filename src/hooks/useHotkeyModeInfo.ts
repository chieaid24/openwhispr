import { useEffect, useState } from "react";
import logger from "../utils/logger";

export interface HotkeyModeInfo {
  isUsingNativeShortcut: boolean;
  supportsPushToTalk: boolean;
}

const DEFAULT_INFO: HotkeyModeInfo = {
  isUsingNativeShortcut: false,
  supportsPushToTalk: true,
};

/**
 * Resolves how the dictation hotkey is registered for the current session.
 * `scope` tags log output for the calling surface.
 */
export function useHotkeyModeInfo(scope: string): HotkeyModeInfo {
  const [modeInfo, setModeInfo] = useState<HotkeyModeInfo>(DEFAULT_INFO);

  useEffect(() => {
    let cancelled = false;
    const checkHotkeyMode = async () => {
      try {
        const info = await window.electronAPI?.getHotkeyModeInfo?.();
        if (!info || cancelled) return;
        setModeInfo({
          isUsingNativeShortcut: info.isUsingNativeShortcut,
          supportsPushToTalk: info.supportsPushToTalk,
        });
      } catch (error) {
        logger.error("Failed to check hotkey mode", { error }, scope);
      }
    };
    checkHotkeyMode();
    return () => {
      cancelled = true;
    };
  }, [scope]);

  return modeInfo;
}
