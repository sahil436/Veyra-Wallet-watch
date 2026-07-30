import CryptoJS from "crypto-js";

const STORAGE_KEY = "veyra_wallet";

export function encryptWallet(data, pin) {
  return CryptoJS.AES.encrypt(
    JSON.stringify(data),
    pin
  ).toString();
}

export function decryptWallet(cipher, pin) {
  const bytes = CryptoJS.AES.decrypt(cipher, pin);

  const text = bytes.toString(CryptoJS.enc.Utf8);

  if (!text) {
    throw new Error("Invalid PIN");
  }

  return JSON.parse(text);
}

export function saveWallet(data, pin) {
  const encrypted = encryptWallet(data, pin);
  localStorage.setItem(STORAGE_KEY, encrypted);
}

export function loadWallet(pin) {
  const encrypted = localStorage.getItem(STORAGE_KEY);

  if (!encrypted) {
    return null;
  }

  return decryptWallet(encrypted, pin);
}

export function clearWallet() {
  localStorage.removeItem(STORAGE_KEY);
}