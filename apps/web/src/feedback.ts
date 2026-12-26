/**
 * The Noctusoft feedback form. index.html loads its script with data-hide-button="true",
 * so it draws no floating button (which covered controls, and showed on the TV); the
 * phone menus and the start page open it with openFeedback() instead.
 */
interface FeedbackWidget {
  open(): void;
}

declare global {
  interface Window {
    NoctusoftFeedback?: FeedbackWidget;
  }
}

/** Opens the form. Returns false, doing nothing, when the script has not loaded. */
export function openFeedback(): boolean {
  const widget = typeof window === "undefined" ? undefined : window.NoctusoftFeedback;
  if (!widget || typeof widget.open !== "function") return false;
  widget.open();
  return true;
}
