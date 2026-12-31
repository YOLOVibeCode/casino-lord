/**
 * @vitest-environment jsdom
 */
import { waitFor } from "@testing-library/preact";
import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";
import type { TableStore } from "../table/store.js";
import { useStore } from "./use-store.js";

/** A table that holds one line of text and tells whoever listens when it changes. */
class FakeTable {
  text = "No round yet";
  readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  set(text: string): void {
    this.text = text;
    for (const listener of this.listeners) listener();
  }
}

function Screen({ table }: { table: FakeTable | null }) {
  useStore(table as unknown as TableStore | null);
  return <p>{table?.text ?? "Connecting…"}</p>;
}

describe("useStore", () => {
  const root = document.createElement("div");
  afterEach(() => render(null, root));

  /** Draws with Preact itself: the testing library runs every effect before it returns. */
  function draw(table: FakeTable | null): void {
    render(<Screen table={table} />, root);
  }

  it("shows a change that comes right after the first draw", async () => {
    const table = new FakeTable();
    draw(table);
    table.set("BETS OPEN");
    await waitFor(() => expect(root.textContent).toBe("BETS OPEN"));
  });

  it("follows the table it is given, and leaves the one it had", async () => {
    draw(null);
    expect(root.textContent).toBe("Connecting…");

    const first = new FakeTable();
    draw(first);
    first.set("Table one");
    await waitFor(() => expect(root.textContent).toBe("Table one"));

    const second = new FakeTable();
    draw(second);
    expect(first.listeners.size).toBe(0);
    second.set("Table two");
    await waitFor(() => expect(root.textContent).toBe("Table two"));
  });
});
