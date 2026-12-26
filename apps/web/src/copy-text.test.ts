/**
 * @vitest-environment jsdom
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./copy-text.js";

const SRC = join(process.cwd(), "apps/web/src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function setClipboard(clipboard: unknown): void {
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
}

/** Stands in for the browser's copy command, and records what was selected when it ran. */
function setCopyCommand(allowed: boolean): string[] {
  const copied: string[] = [];
  document.execCommand = vi.fn((command: string) => {
    const field = document.activeElement;
    if (command !== "copy" || !allowed || !(field instanceof HTMLTextAreaElement)) return false;
    copied.push(field.value.slice(field.selectionStart, field.selectionEnd));
    return true;
  });
  return copied;
}

describe("copyText", () => {
  afterEach(() => {
    setClipboard(undefined);
    Reflect.deleteProperty(document, "execCommand");
    document.body.innerHTML = "";
  });

  it("uses the clipboard on a secure page", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const copied = setCopyCommand(true);
    expect(await copyText("ABCD23")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("ABCD23");
    expect(copied).toEqual([]);
  });

  it("copies on a plain-http page, where the clipboard is missing", async () => {
    setClipboard(undefined);
    const copied = setCopyCommand(true);
    document.body.innerHTML = "<button>Copy</button>";
    const button = document.querySelector("button")!;
    button.focus();

    expect(await copyText("line 1\nline 2")).toBe(true);
    expect(copied).toEqual(["line 1\nline 2"]);
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("falls back when the browser blocks the clipboard", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    const copied = setCopyCommand(true);
    expect(await copyText("ABCD23")).toBe(true);
    expect(copied).toEqual(["ABCD23"]);
  });

  it("says so when nothing could copy", async () => {
    setClipboard(undefined);
    expect(await copyText("ABCD23")).toBe(false);
    setCopyCommand(false);
    expect(await copyText("ABCD23")).toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("is the only place in the web app that writes to the clipboard", () => {
    const writers = sourceFiles(SRC)
      .filter((path) => /clipboard\??\.write/.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path));
    expect(writers).toEqual(["copy-text.ts"]);
  });
});
