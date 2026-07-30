import {
  hasPin,
  verifyPin,
  clearPin
} from "./pin.js";

import {
  clearWallet
} from "./persistence.js";

export function needsUnlock() {
  return hasPin();
}

export function unlockWallet(pin) {
  return verifyPin(pin);
}

export function lockWallet() {
  // UI lock logic next patch me add hoga
  return true;
}

export function logoutWallet() {
  clearWallet();
  clearPin();
}

export function openCreatePin() {
  // UI next patch
}

export function openUnlockScreen() {
  // UI next patch
}