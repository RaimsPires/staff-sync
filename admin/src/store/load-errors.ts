import { create } from "zustand";

/** Areas of data the dashboard loads from the API. `LoadErrorBanner` names the ones whose last load failed. */
export type LoadKey = "org" | "schedule" | "leaveTypes" | "leave" | "settings" | "billing" | "sessions" | "reports" | "users" | "today" | "history";

interface LoadErrors {
  /** Areas whose last load failed, with a way to run that load again. */
  errors: Partial<Record<LoadKey, { retry: () => Promise<unknown> }>>;
  /** Areas that have loaded successfully at least once. */
  loaded: Partial<Record<LoadKey, boolean>>;
  /** Forget everything: on sign-out and when switching company, since both belong to the previous session. */
  reset: () => void;
}

export const useLoadErrors = create<LoadErrors>()((set) => ({ errors: {}, loaded: {}, reset: () => set({ errors: {}, loaded: {} }) }));

/**
 * Runs `load` for an area and records the outcome: success marks it loaded and clears its error; failure records
 * (replacing any earlier one) an error whose retry runs the same load. Never throws.
 */
export async function track(key: LoadKey, load: () => Promise<unknown>): Promise<void> {
  try {
    await load();
    useLoadErrors.setState((s) => {
      const errors = { ...s.errors };
      delete errors[key];
      return { errors, loaded: { ...s.loaded, [key]: true } };
    });
  } catch {
    useLoadErrors.setState((s) => ({ errors: { ...s.errors, [key]: { retry: () => track(key, load) } } }));
  }
}

/** Whether the area has loaded successfully at least once. */
export function isLoaded(key: LoadKey): boolean {
  return useLoadErrors.getState().loaded[key] ?? false;
}

/** Hook form of `isLoaded`: re-renders when the area finishes loading. */
export function useLoaded(key: LoadKey): boolean {
  return useLoadErrors((s) => s.loaded[key] ?? false);
}
