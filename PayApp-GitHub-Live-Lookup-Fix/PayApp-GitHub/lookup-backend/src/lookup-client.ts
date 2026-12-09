import { usernameSchema } from "./username";
import type { LookupResult } from "./paypal.server";

export const DEFAULT_DEBOUNCE_MS = 600;

export type LookupController = {
  /** Called on every keystroke. Looks the handle up after the typing pauses. */
  setType(value: string): void;
  /** Called on submit. Looks the handle up right away, even if it was just checked. */
  submit(value: string): void;
  /** Forget the last result and any pending timer. */
  reset(): void;
  /** Stop any pending lookup and ignore results already in flight. */
  dispose(): void;
};

export type LookupControllerOptions = {
  lookup: (username: string) => Promise<LookupResult>;
  onResult: (result: LookupResult) => void;
  onError: (message: string) => void;
  debounceMs?: number;
};

// The live-search logic from the page, with no UI in it: debounce while typing,
// skip a handle that was already checked, and drop answers that arrive out of order.
export function createLookupController({
  lookup,
  onResult,
  onError,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}: LookupControllerOptions): LookupController {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastChecked = "";
  let generation = 0;

  const cancelPending = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  function run(value: string, force: boolean) {
    if (!value.trim()) {
      cancelPending();
      lastChecked = "";
      return;
    }
    const parsed = usernameSchema.safeParse(value);
    if (!parsed.success) {
      onError(parsed.error.issues[0]?.message ?? "Invalid username");
      return;
    }
    const handle = parsed.data;
    const key = handle.toLowerCase();
    if (!force && key === lastChecked) return;
    lastChecked = key;

    const call = ++generation;
    const deliver = (result: LookupResult) => {
      if (call === generation) onResult(result);
    };
    lookup(handle)
      .then(deliver)
      .catch(() => deliver({ status: "error", username: handle }));
  }

  return {
    setType(value) {
      cancelPending();
      if (!value.trim()) {
        lastChecked = "";
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        run(value, false);
      }, debounceMs);
    },
    submit(value) {
      cancelPending();
      run(value, true);
    },
    reset() {
      cancelPending();
      generation++;
      lastChecked = "";
    },
    dispose() {
      cancelPending();
      generation++;
    },
  };
}
