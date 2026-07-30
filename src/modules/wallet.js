/**
 * ============================================================
 * VEYRA WALLET V4
 * Wallet Module
 * ============================================================
 *
 * Purpose:
 * - Wallet Create
 * - Wallet Import
 * - Wallet Connection
 * - Wallet Manager
 * - Wallet Backup
 * - Watch Wallet
 *
 * NOTE:
 * Migration is in progress.
 * Do not remove anything from main.js yet.
 */

 {}export function bytesToHex(bytes) {
  return Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

export function normalizeMnemonic(value) {
  return value.trim().toLowerCase().split(/\s+/).join(" ");
}