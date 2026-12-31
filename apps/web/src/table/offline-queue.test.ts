import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearOfflineQueue,
  enqueueOfflineEvent,
  peekOfflineQueue,
  shiftOfflineQueue,
} from "./offline-queue.js";

const CODE = "K7X2PQ";
const add = (clientId: string) =>
  enqueueOfflineEvent(CODE, { clientId, event: { type: "RESULT_RECORDED" } });
const queued = async () => (await peekOfflineQueue(CODE)).map((item) => item.clientId);

describe("offline queue", () => {
  beforeEach(() => clearOfflineQueue(CODE));

  // One tap can save several events at once: a seven-out is a result and a new shooter.
  it("keeps every event saved at the same moment, in order", async () => {
    const ids = ["a", "b", "c", "d", "e"];
    await Promise.all(ids.map(add));
    expect(await queued()).toEqual(ids);
  });

  it("keeps an event saved while an earlier one is being taken off", async () => {
    await add("sent");
    const [first] = await Promise.all([shiftOfflineQueue(CODE), add("new")]);
    expect(first?.clientId).toBe("sent");
    expect(await queued()).toEqual(["new"]);
  });

  it("has nothing to take off when it is empty", async () => {
    expect(await shiftOfflineQueue(CODE)).toBeNull();
  });
});
