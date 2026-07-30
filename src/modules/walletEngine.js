// ======================================================
// Veyra Wallet Engine
// Part 1
// ======================================================
import {
    saveWallet,
    loadWallet,
    clearWallet
} from "./storage.js";
import { state } from "./state";
import { TronWeb } from "tronweb";
import { HDKey } from "@scure/bip32";
import {
    generateMnemonic,
    mnemonicToSeedSync,
    validateMnemonic
} from "@scure/bip39";

import { wordlist } from "@scure/bip39/wordlists/english.js";

import {
    bytesToHex,
    normalizeMnemonic
} from "./wallet";

import {
    renderQR
} from "./ui";

// ======================================================
// Engine Context
// ======================================================

let state = {};

export function initWalletEngine(context) {
    state = context;
}

// ======================================================
// Helpers
// ======================================================

function requireContext() {

    if (!state.wallet

    )
        throw new Error("WalletEngine not initialized.");

}

function createChild(seed) {

    const hd = HDKey.fromMasterSeed(seed);

    return hd.derive("m/44'/195'/0'/0/0");

}

function privateKeyFromChild(child) {

    if (!child.privateKey)
        throw new Error("Unable to derive private key.");

    return bytesToHex(child.privateKey);

}

// ======================================================
// Secret Management
// ======================================================

function setActiveSecrets(data = {}) {

    state.activeWalletSecrets = {

        mnemonic: data.mnemonic ?? null,

        privateKey: data.privateKey ?? null

    };

}

function clearActiveSecrets() {

    state.activeWalletSecrets = {

        mnemonic: null,

        privateKey: null

    };

}

// ======================================================
// Address Derivation
// ======================================================

export function deriveTronWalletFromMnemonic(mnemonic) {

    requireContext();

    const cleanMnemonic = normalizeMnemonic(mnemonic);

    if (!validateMnemonic(cleanMnemonic, wordlist)) {

        throw new Error("Invalid recovery phrase.");

    }

    const seed = mnemonicToSeedSync(cleanMnemonic);

    const child = createChild(seed);

    const privateKey = privateKeyFromChild(child);

    const tron = new TronWeb({
        fullHost: state.FULL_HOST,
        headers: state.TRON_HEADERS
    });

    const address = tron.address.fromPrivateKey(privateKey);

    return {

        mnemonic: cleanMnemonic,

        privateKey,

        address

    };

}// ======================================================
// UI Helpers
// ======================================================

export function switchEngineTab(name) {

    const panels = {
        create: "#engineCreatePanel",
        restore: "#engineRestorePanel",
        private: "#enginePrivatePanel"
    };

    document.querySelectorAll(".engine-tab").forEach((button) => {

        button.classList.toggle(
            "active",
            button.dataset.engineTab === name
        );

    });

    Object.entries(panels).forEach(([key, selector]) => {

        state.showElement(
            selector,
            key === name ? "" : "none"
        );

    });

    state.$("#walletEngineError").textContent = "";

}

// ======================================================
// Recovery Backup
// ======================================================

export function renderRecoveryBackup() {

    if (
        !state.wallet ||
        state.wallet.type !== "signer" ||
        !state.activeWalletSecrets.privateKey
    ) {

        state.setStatus(
            "No full-access wallet is available for backup.",
            true
        );

        return;

    }

    const words =
        state.activeWalletSecrets.mnemonic?.split(" ") || [];

    state.$("#mnemonicBackupSection").style.display =
        words.length ? "" : "none";

    state.$("#mnemonicWords").innerHTML =
        words.map((word, index) => `
            <div class="mnemonic-word">
                <span>${index + 1}</span>
                <b>${word}</b>
            </div>
        `).join("");

    state.$("#backupAddress").textContent =
        state.wallet.address;

    state.$("#backupPath").textContent =
        state.activeWalletSecrets.derivationPath ||
        "Private-key import";

    state.$("#backupPrivateKey").textContent =
        state.activeWalletSecrets.privateKey;

    state.$("#backupConfirmed").checked = false;

    state.$("#closeRecoveryBackup").disabled = true;

    state.$("#recoveryBackupModal")
        .classList.add("open");

}

// ======================================================
// Create Wallet
// ======================================================

export async function createHdWallet() {

    try {

        const mnemonic =
            generateMnemonic(wordlist, 128);

        const derived =
            deriveTronWalletFromMnemonic(
                mnemonic,
                state.$("#createAccountIndex").value
            );

        connectSignerWallet(
            derived.privateKey
        );

        saveWallet({
    type: "signer",
    privateKey: derived.privateKey,
    mnemonic: derived.mnemonic,
    derivationPath: derived.derivationPath
});
        setActiveSecrets(derived);

        state.wallet.mnemonic =
            derived.mnemonic;

        state.wallet.derivationPath =
            derived.derivationPath;

        state.$("#walletEngineModal")
            .classList.remove("open");

        renderRecoveryBackup();

        state.setStatus(
            "New HD wallet created."
        );

    }
    catch (err) {

        state.$("#walletEngineError").textContent =
            err.message;

    }

}

// ======================================================
// Restore Wallet
// ======================================================

export async function restoreHdWallet() {

    try {

        const derived =
            deriveTronWalletFromMnemonic(

                state.$("#restoreMnemonic").value,

                state.$("#restoreAccountIndex").value

            );

        // FIXED
        connectSignerWallet(
            derived.privateKey
        );

        setActiveSecrets(derived);

        state.wallet.mnemonic =
            derived.mnemonic;

        state.wallet.derivationPath =
            derived.derivationPath;

        state.$("#restoreMnemonic").value = "";

        state.$("#walletEngineModal")
            .classList.remove("open");

        state.setStatus(
            "Wallet restored successfully."
        );

    }
    catch (err) {

        state.$("#walletEngineError").textContent =
            err.message;

    }

}

// ======================================================
// Import Private Key
// ======================================================

export function importEnginePrivateKey() {

    try {

        const privateKey =
            state.$("#enginePrivateKey")
                .value
                .trim()
                .replace(/^0x/, "");

        if (!/^[0-9a-fA-F]{64}$/.test(privateKey)) {

            throw new Error(
                "Private key must contain exactly 64 hexadecimal characters."
            );

        }

        connectSignerWallet(
            privateKey
        );

        setActiveSecrets({

            privateKey,

            derivationPath:
                "Private-key import"

        });

        state.$("#enginePrivateKey").value = "";

        state.$("#walletEngineModal")
            .classList.remove("open");

        state.setStatus(
            "Private-key wallet imported."
        );

    }
    catch (err) {

        state.$("#walletEngineError").textContent =
            err.message;

    }

}// ======================================================
// Wallet Connection
// ======================================================

export function connectSignerWallet(privateKey) {

    state.tronWeb = new TronWeb({

        fullHost: state.FULL_HOST,

        privateKey,

        headers: state.TRON_HEADERS

    });

    const address =
        state.tronWeb.address.fromPrivateKey(privateKey);

    state.wallet = {

        type: "signer",

        address,

        name: "Signer Wallet"

    };

    finishConnection();

}

export function connectWatchWallet(address, name = "") {

    state.tronWeb = new TronWeb({

        fullHost: state.FULL_HOST,

        headers: state.TRON_HEADERS

    });

    state.wallet = {

        type: "watch",

        address,

        name

    };

    finishConnection();

}

// ======================================================
// Finish Connection
// ======================================================

function finishConnection() {

    state.$("#address").textContent =
        state.wallet.address;

    state.$("#receiveAddress").textContent =
        state.wallet.address;

    state.$("#refreshBtn").disabled = false;

    state.$("#refreshResourcesBtn").disabled = false;

    state.$("#lockBtn").disabled = false;

    state.$("#copyBtn").disabled = false;

    state.updateModeUi();

    renderQR("#qr", state.wallet.address);

    state.refreshBalances();

    state.refreshResources();

    state.loadTransactionHistoryPanel();

    if (state.resetAutoLockTimer) {

        state.resetAutoLockTimer();

    }

}

// ======================================================
// Disconnect
// ======================================================

export function disconnectWallet() {

    clearActiveSecrets();

    state.wallet = null;

    state.tronWeb = new TronWeb({

        fullHost: state.FULL_HOST,

        headers: state.TRON_HEADERS

    });

    state.balances.trx = 0;

    state.balances.usdt = 0;

    state.$("#address").textContent =
        "No wallet connected";

    state.$("#receiveAddress").textContent =
        "Create, import or watch a wallet first.";

    state.$("#trxBalance").textContent =
        "0.000000 TRX";

    state.$("#usdtBalance").textContent =
        "0.00 USDT";

    state.$("#bandwidthAvailable").textContent =
        "0";

    state.$("#energyAvailable").textContent =
        "0";

    state.$("#stakedTrx").textContent =
        "0 TRX";

    state.$("#resourcesUpdated").textContent =
        "—";

    state.$("#resourceStatus").textContent =
        "Connect wallet";

    state.$("#qr").innerHTML = "";

    state.$("#refreshBtn").disabled = true;

    state.$("#refreshResourcesBtn").disabled = true;

    state.$("#lockBtn").disabled = true;

    state.$("#copyBtn").disabled = true;

    state.updateModeUi();

    if (state.updatePortfolio) {

        state.updatePortfolio();

    }

    state.setStatus("Wallet disconnected.");

}