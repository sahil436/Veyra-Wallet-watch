import {
  saveWallet as encryptAndSave,
  loadWallet as decryptAndLoad,
  clearWallet as clearEncryptedWallet
} from "./security.js";

export function saveWallet(walletData, pin) {
  encryptAndSave(walletData, pin);
}

export function loadWallet(pin) {
  return decryptAndLoad(pin);
}

export function clearWallet() {
  clearEncryptedWallet();
}

export function hasSavedWallet() {
  return localStorage.getItem("veyra_wallet") !== null;
}