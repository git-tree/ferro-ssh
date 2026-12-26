/** Remember whether SSH close confirmation has already been accepted once. */

export const SSH_CLOSE_CONFIRM_STORAGE_KEY = "ferro.sshCloseConfirm.v1";
export const SSH_CLOSE_CONFIRM_SKIPPED = "skipped";

export function shouldConfirmSshClose(): boolean {
  if (typeof localStorage === "undefined") return true;
  try {
    return localStorage.getItem(SSH_CLOSE_CONFIRM_STORAGE_KEY) !== SSH_CLOSE_CONFIRM_SKIPPED;
  } catch {
    return true;
  }
}

export function rememberSshCloseConfirmed(): void {
  try {
    localStorage.setItem(SSH_CLOSE_CONFIRM_STORAGE_KEY, SSH_CLOSE_CONFIRM_SKIPPED);
  } catch {
    // Closing still works for the current session when storage is unavailable.
  }
}

export function resetSshCloseConfirm(): void {
  try {
    localStorage.removeItem(SSH_CLOSE_CONFIRM_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}
