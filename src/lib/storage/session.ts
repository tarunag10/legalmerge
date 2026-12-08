export const SESSION_ONLY_KEY = 'legalmerge_session_only';

/**
 * The switch lives in session storage, not in the database. It is a setting,
 * not saved work, and it belongs to this tab only.
 */
function store(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** True when the user asked the app to skip writes to the database. */
export function isSessionOnly(): boolean {
  try {
    return store()?.getItem(SESSION_ONLY_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSessionOnly(on: boolean): void {
  try {
    if (on) store()?.setItem(SESSION_ONLY_KEY, 'true');
    else store()?.removeItem(SESSION_ONLY_KEY);
  } catch {
    // The switch still holds for this page; the next reload just forgets it.
  }
}
