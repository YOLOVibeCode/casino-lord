import { useCallback, useRef } from "preact/hooks";

export const LONG_PRESS_MS = 500;

export interface UseLongPressOptions {
  onTap: () => void;
  onLongPress: () => void;
  disabled?: boolean;
}

/**
 * Tap or hold, for pointer events. A phone sends a touch and then mouse events that stand in for
 * it, so listening to both would count one tap twice.
 */
export function useLongPress({ onTap, onLongPress, disabled = false }: UseLongPressOptions) {
  /** Runs from the start of a press until it ends or becomes a long one. */
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPress = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const startPress = useCallback(() => {
    if (disabled) return;
    cancelPress();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onLongPress();
    }, LONG_PRESS_MS);
  }, [cancelPress, disabled, onLongPress]);

  const endPress = useCallback(() => {
    if (!timerRef.current) return;
    cancelPress();
    if (!disabled) onTap();
  }, [cancelPress, disabled, onTap]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (disabled) return;
      if (e.key === "Enter") {
        e.preventDefault();
        onTap();
      } else if (e.shiftKey && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        onLongPress();
      }
    },
    [disabled, onLongPress, onTap],
  );

  return { startPress, endPress, cancelPress, handleKeyDown };
}
