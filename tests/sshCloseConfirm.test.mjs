import assert from "node:assert/strict";
import {
  rememberSshCloseConfirmed,
  resetSshCloseConfirm,
  shouldConfirmSshClose,
  SSH_CLOSE_CONFIRM_SKIPPED,
  SSH_CLOSE_CONFIRM_STORAGE_KEY,
} from "../src/lib/sshCloseConfirm.ts";

const store = new Map();
globalThis.localStorage = {
  getItem(key) {
    return store.has(key) ? store.get(key) : null;
  },
  setItem(key, value) {
    store.set(key, String(value));
  },
  removeItem(key) {
    store.delete(key);
  },
};

resetSshCloseConfirm();
assert.equal(shouldConfirmSshClose(), true);

rememberSshCloseConfirmed();
assert.equal(store.get(SSH_CLOSE_CONFIRM_STORAGE_KEY), SSH_CLOSE_CONFIRM_SKIPPED);
assert.equal(shouldConfirmSshClose(), false);

resetSshCloseConfirm();
assert.equal(shouldConfirmSshClose(), true);
