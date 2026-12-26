import { Icon } from "@casino-lord/ui";
import { useState } from "preact/hooks";
import { CopyButton } from "../ui/CopyButton.js";
import { formatJoinDiagnostics, type JoinDiagnosticReport } from "./join-diagnostics.js";

export function JoinDiagnosticsPanel({
  report,
  defaultOpen = true,
}: {
  report: JoinDiagnosticReport;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const text = formatJoinDiagnostics(report);

  return (
    <section class="join-diag" data-testid="join-diagnostics">
      <button
        type="button"
        class="join-diag__toggle"
        data-testid="join-diagnostics-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span class="with-icon">
          <span>Join diagnostics</span>
          <Icon name={open ? "chevron-down" : "chevron-right"} />
        </span>
      </button>
      {open && (
        <div class="join-diag__body">
          <pre class="join-diag__pre" data-testid="join-diagnostics-text">
            {text}
          </pre>
          <CopyButton
            class="join-diag__copy"
            text={text}
            label="Copy diagnostics"
            testId="join-diagnostics-copy"
          />
        </div>
      )}
    </section>
  );
}
