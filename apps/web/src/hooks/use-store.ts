import { useLayoutEffect, useState } from "preact/hooks";
import type { TableStore } from "../table/store.js";

/**
 * Redraws the screen whenever the table changes. It has to listen before anything else can
 * happen: `useEffect` waits until the browser has painted, and a change that came in between
 * stayed off the screen until the next one.
 */
export function useStore<Store extends TableStore | null>(store: Store): Store {
  const [, setTick] = useState(0);
  useLayoutEffect(() => store?.subscribe(() => setTick((n) => n + 1)), [store]);
  return store;
}
