/**
 * Puts text on the clipboard, and says whether it got there.
 *
 * `navigator.clipboard` exists only on secure pages (https or localhost). A table served from a
 * computer at home is opened as `http://<address>:3000`, where the older copy command still
 * works while the browser is handling a tap. Use this instead of `navigator.clipboard` to copy
 * anywhere in the web app, and show the text when it returns false.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Blocked by the browser: the older command may still be allowed.
    }
  }
  return copySelected(text);
}

function copySelected(text: string): boolean {
  if (typeof document.execCommand !== "function") return false;
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.className = "copy-source";
  field.value = text;
  field.readOnly = true; // keeps a phone's keyboard closed
  document.body.append(field);
  field.focus({ preventScroll: true });
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }
}
