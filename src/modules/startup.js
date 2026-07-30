import { hasSavedWallet } from "./persistence.js";
import { hasPin } from "./pin.js";
import {
  openCreatePin,
  openUnlockScreen
} from "./auth.js";

export function getStartupState() {
  if (!hasSavedWallet()) {
    return "NO_WALLET";
  }

  if (!hasPin()) {
    return "CREATE_PIN";
  }

  return "UNLOCK";
}

export function runStartup() {
  const state = getStartupState();

  switch (state) {
    case "NO_WALLET":
      return state;

    case "CREATE_PIN":
      openCreatePin();
      return state;

    case "UNLOCK":
      openUnlockScreen();
      return state;

    default:
      return "NO_WALLET";
  }
}