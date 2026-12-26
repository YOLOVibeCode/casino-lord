import { useState } from "preact/hooks";
import { copyText } from "../copy-text.js";
import { usePrompt } from "./PromptSheet.js";

/** Copies text on tap, or opens it to copy by hand when the browser won't. */
export function CopyButton(props: { text: string; label: string; class: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  const { prompt } = usePrompt();

  const handleCopy = async (): Promise<void> => {
    if (await copyText(props.text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      return;
    }
    await prompt({
      title: props.label,
      label: "Copy this text manually",
      defaultValue: props.text,
      multiline: props.text.includes("\n"),
      confirmLabel: "Done",
    });
  };

  return (
    <button
      type="button"
      class={props.class}
      data-testid={props.testId}
      onClick={() => void handleCopy()}
    >
      {copied ? "Copied" : props.label}
    </button>
  );
}
