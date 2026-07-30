import {
    showTransaction,
    setProgress
} from "./modules/transactionFlow.js";
import {
  hasPin,
  savePin,
  verifyPin,
  changePin,
  clearPin
} from "./modules/pin.js";
import {
  encryptWallet,
  decryptWallet,
  saveWallet,
  loadWallet,
  clearWallet
} from "./modules/security.js";
import { renderQR } from "./modules/ui.js";
import {
  bytesToHex,
  normalizeMnemonic
 } from "./modules/wallet.js"

import { TronWeb } from "tronweb"
import { HDKey } from "@scure/bip32"
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import QRCode from 'qrcode'
import { Capacitor, registerPlugin } from '@capacitor/core'

const NativeBiometric = registerPlugin('NativeBiometric')
import './style.css'

const FULL_HOST = 'https://api.trongrid.io'
const TRON_API_KEY = localStorage.getItem('veyra.trongridApiKey') || ''
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
const USDT_DECIMALS = 6
const TRON_HEADERS = { 'Content-Type': 'application/json', ...(TRON_API_KEY ? { 'TRON-PRO-API-KEY': TRON_API_KEY } : {}) }

let wallet = null
let tronWeb = new TronWeb({ fullHost: FULL_HOST, headers: TRON_HEADERS })
let balances = { trx: 0, usdt: 0 }
let prices = { trx: 0, usdt: 1 }
let pendingTx = null
let activeWalletSecrets = { mnemonic: null, privateKey: null, derivationPath: null }
const TRON_DERIVATION_BASE = "m/44'/195'/0'/0"
let marketCoins = []
let selectedCoin = null
let selectedChartDays = 1
let portfolioSnapshots = []
let priceAlerts = []

const $ = (selector) => document.querySelector(selector)
const showElement = (selector, display = '') => {
  const element = $(selector)
  if (element) element.style.display = display
}
const money = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
const token = (value, digits = 6) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: digits })

const STORAGE = {
  wallets: 'veyra.wallets.v2',
  contacts: 'veyra.contacts.v1',
  recent: 'veyra.recent.v1',
  theme: 'veyra.theme',
  pinHash: 'veyra.pinHash',
  deviceCredential: 'veyra.deviceCredential',
  pinFailures: 'veyra.pinFailures',
  pinBlockedUntil: 'veyra.pinBlockedUntil',
  settings: 'veyra.settings.v3'
}
const readJson = (key, fallback = []) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }
const writeJson = (key, value) => localStorage.setItem(key, JSON.stringify(value))
const bytesToB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const b64ToBytes = (value) => Uint8Array.from(atob(value), c => c.charCodeAt(0))
async function sha256Text(text) { const data = new TextEncoder().encode(text); return bytesToB64(await crypto.subtle.digest('SHA-256', data)) }
async function deriveKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function encryptText(text, pin) { const salt=crypto.getRandomValues(new Uint8Array(16)); const iv=crypto.getRandomValues(new Uint8Array(12)); const key=await deriveKey(pin,salt); const enc=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(text)); return {salt:bytesToB64(salt),iv:bytesToB64(iv),data:bytesToB64(enc)} }
async function decryptText(payload, pin) { const key=await deriveKey(pin,b64ToBytes(payload.salt)); const dec=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64ToBytes(payload.iv)},key,b64ToBytes(payload.data)); return new TextDecoder().decode(dec) }
function safeText(value='') { return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])) }

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...options, signal: controller.signal })
    if (!response.ok) throw new Error(`Network request failed (${response.status}).`)
    return response
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Network timeout. Check internet and try again.')
    throw error
  } finally { clearTimeout(timer) }
}

function normalizePin(value) { return String(value || '').replace(/\D/g, '').slice(0, 12) }
function remainingPinBlockMs() { return Math.max(0, Number(localStorage.getItem(STORAGE.pinBlockedUntil) || 0) - Date.now()) }
function clearPinFailures() { localStorage.removeItem(STORAGE.pinFailures); localStorage.removeItem(STORAGE.pinBlockedUntil) }
function registerPinFailure() {
  const failures = Number(localStorage.getItem(STORAGE.pinFailures) || 0) + 1
  localStorage.setItem(STORAGE.pinFailures, String(failures))
  if (failures >= 5) {
    const blockedUntil = Date.now() + 30_000
    localStorage.setItem(STORAGE.pinBlockedUntil, String(blockedUntil))
    localStorage.setItem(STORAGE.pinFailures, '0')
    return blockedUntil
  }
  return 0
}
console.log("HTML injected");
console.log("STEP 1");
console.log("STEP 2");
$('#app').innerHTML = `
<div class="app">
  <header class="topbar">
    <div class="brand">
      <div class="logo">V</div>
      <div><h1>VEYRA WALLET</h1><p>TRON Mainnet wallet · V3 Phase 1</p></div>
    </div>
    <div class="toolbar header-tools">
      <button class="icon-btn" id="walletsBtn" title="Wallets">Wallets</button>
      <button class="icon-btn" id="historyBtn" title="Transaction History">History</button>
      <button class="icon-btn" id="addressBookBtn" title="Address Book">Addresses</button>
      <button class="icon-btn" id="settingsBtn" title="Settings">Settings</button>
      <button class="icon-btn" id="appLockBtn" title="Lock App">Lock</button>
      <span class="api-badge" id="apiBadge">PUBLIC RPC</span><button class="network">TRON MAINNET</button>
    </div>
  </header>

  <div class="grid">
    <section>
      <div class="card portfolio">
        <div class="muted">Total Portfolio</div>
        <h2 id="portfolio">$0.00</h2>
        <div class="muted" id="portfolioInr">₹0.00</div>
        <div class="address" id="address">No wallet connected</div>
      </div>

      <div class="actions">
        <button class="action" id="sendTabBtn"><span>↑</span>Send</button>
        <button class="action" id="receiveTabBtn"><span>↓</span>Receive</button>
        <button class="action" id="createBtn"><span>＋</span>Create</button>
        <button class="action" id="importBtn"><span>↳</span>Import</button>
        <button class="action watch-action" id="watchBtn"><span>👁</span>Watch</button>
        <button class="action" id="buyBtn"><span>💳</span>Buy</button>
      </div>

      <div class="card">
        <div class="panel-title">
          <h3>Assets</h3>
          <div class="toolbar">
            <button class="btn secondary" id="backupBtn" disabled>Backup</button>
            <button class="btn secondary" id="refreshBtn" disabled>Refresh</button>
            <button class="btn danger" id="lockBtn" disabled>Disconnect</button>
          </div>
        </div>

        <div class="assets">
          <div class="asset">
            <div class="asset-left"><div class="coin trx"><img src="/logos/trx.svg" alt="TRX logo"></div><div><h4>TRX</h4><p>TRON</p></div></div>
            <div class="asset-right"><h4 id="trxBalance">0.000000 TRX</h4><p id="trxValue">$0.00</p></div>
          </div>
          <div class="asset">
            <div class="asset-left"><div class="coin usdt"><img src="/logos/usdt.svg" alt="USDT logo"></div><div><h4>USDT</h4><p>Tether USD · TRC20</p></div></div>
            <div class="asset-right"><h4 id="usdtBalance">0.00 USDT</h4><p id="usdtValue">$0.00</p></div>
          </div>
        </div>
      </div>

      <div class="card resources-card">
        <div class="panel-title">
          <div><h3>TRON Resources</h3><div class="muted">Live Energy & Bandwidth</div></div>
          <button class="btn secondary" id="refreshResourcesBtn" disabled>Refresh</button>
        </div>
        <div class="resource-grid">
          <div class="resource-item"><small>Available Bandwidth</small><b id="bandwidthAvailable">0</b><span id="bandwidthDetail">Free + staked</span></div>
          <div class="resource-item"><small>Available Energy</small><b id="energyAvailable">0</b><span id="energyDetail">Staked resource</span></div>
          <div class="resource-item"><small>Staked TRX</small><b id="stakedTrx">0 TRX</b><span>Resources / voting</span></div>
          <div class="resource-item"><small>Last Updated</small><b id="resourcesUpdated">—</b><span id="resourceStatus">Connect wallet</span></div>
        </div>
      </div>

      <div class="card market">
        <div class="panel-title">
          <div><h3>Live Crypto Market</h3><div class="muted">Top 25 coins · auto refresh</div></div>
          <div class="market-controls"><input id="marketSearch" placeholder="Search coin"><button class="btn secondary" id="marketRefresh">Refresh</button></div>
        </div>
        <div class="market-list" id="marketList"><div class="muted">Loading market…</div></div>
      </div>

      <div class="card v4-grid-card">
        <div class="panel-title"><h3>Portfolio Analytics</h3><span class="muted">Local snapshots</span></div>
        <div class="analytics-grid">
          <div class="metric-card-custom"><small>Portfolio</small><b id="analyticsPortfolio">$0.00</b></div>
          <div class="metric-card-custom"><small>24h Change</small><b id="analytics24h">$0.00</b></div>
          <div class="metric-card-custom"><small>Total Transactions</small><b id="analyticsTxCount">0</b></div>
          <div class="metric-card-custom"><small>Estimated Fees Paid</small><b id="analyticsFees">0 TRX</b></div>
        </div>
        <div class="allocation-bars">
          <div><span>TRX</span><div class="allocation-track"><i id="trxAllocation"></i></div><b id="trxAllocationLabel">0%</b></div>
          <div><span>USDT</span><div class="allocation-track"><i id="usdtAllocation"></i></div><b id="usdtAllocationLabel">0%</b></div>
        </div>
      </div>

      <div class="card">
        <div class="panel-title"><h3>Top Gainers & Losers</h3><button class="btn secondary" id="refreshMovers">Refresh</button></div>
        <div class="movers-grid">
          <div><h4 class="green">Top Gainers</h4><div id="gainersList" class="compact-list"></div></div>
          <div><h4 class="red">Top Losers</h4><div id="losersList" class="compact-list"></div></div>
        </div>
      </div>

      <div class="card">
        <div class="panel-title"><h3>Price Alerts</h3><button class="btn secondary" id="addAlertBtn">+ Add Alert</button></div>
        <div id="alertsList" class="compact-list"><div class="muted">No alerts yet.</div></div>
      </div>

      <div class="card">
        <div class="panel-title"><h3>Crypto News</h3><button class="btn secondary" id="refreshNews">Refresh</button></div>
        <div id="newsList" class="compact-list"><div class="muted">Loading news…</div></div>
      </div>

    </section>

    <section>
      <div class="card">
        <div class="tabs tabs-wrap">
          <button class="tab active" data-tab="send">Send</button>
          <button class="tab" data-tab="receive">Receive</button>
          <button class="tab" data-tab="swap">Swap</button>
          <button class="tab" data-tab="history">History</button>
          <button class="tab" data-tab="addressBook">Address Book</button>
        </div>

        <div id="sendPanel">
          <div class="form">
            <div><label>Asset</label><select id="asset"><option>TRX</option><option>USDT</option></select></div>
            <div><label>Recipient address</label><div class="input-with-btn"><input id="recipient" list="recentAddressList" placeholder="T..."><button class="btn secondary compact" id="scanQrBtn" type="button">Scan QR</button></div><datalist id="recentAddressList"></datalist></div>
            <div><label>Amount</label><input id="amount" type="number" min="0" step="any" placeholder="0.00"></div>
            <button class="btn" id="reviewBtn" disabled>Review & Send</button>
          </div>
          <div class="status" id="status"></div>
        </div>

        <div id="receivePanel" style="display:none">
          <div class="qr" id="qr"></div>
          <div class="address" id="receiveAddress">Create, import or watch a wallet first.</div>
          <div class="toolbar" style="margin-top:14px"><button class="btn secondary" id="copyBtn" disabled>Copy Address</button></div>
        </div>

        <div id="swapPanel" style="display:none">
          <h3>Swap Preview</h3>
          <div class="form">
            <div><label>From</label><select id="swapFrom"><option>TRX</option><option>USDT</option></select></div>
            <div><label>Amount</label><input id="swapAmount" type="number" min="0" step="any" placeholder="0.00"></div>
            <div><label>To</label><select id="swapTo"><option>USDT</option><option>TRX</option></select></div>
            <button class="btn" id="getSwapQuote">Get Quote</button>
          </div>

          <div class="swap-quote" id="swapQuote">Enter an amount to preview the swap.</div>

          <div class="swap-review-card" id="swapReviewCard" style="display:none">
            <div class="swap-review-row"><span>You Pay</span><b id="swapYouPay">—</b></div>
            <div class="swap-review-row"><span>You Receive</span><b id="swapYouReceive">—</b></div>
            <div class="swap-review-row"><span>Exchange Rate</span><b id="swapRate">—</b></div>
            <div class="swap-review-row"><span>Minimum Received</span><b id="swapMinimum">—</b></div>
            <div class="swap-review-row"><span>Liquidity Fee</span><b id="swapLiquidityFee">0.30%</b></div>
            <div class="swap-review-row"><span>Price Impact</span><b id="swapPriceImpact">≈ 0.08%</b></div>
            <div class="swap-review-row"><span>Estimated Network Fee</span><b id="swapNetworkFee">Calculating…</b></div>
            <div class="swap-review-row"><span>Route</span><b id="swapRoute">—</b></div>
            <div class="swap-review-row"><span>Estimated Time</span><b>≈ 5 Seconds</b></div>

            <div class="veyra-authorization-preview">
              <b>🟢 Secure Preview Complete</b>
              <span>Quote Generated</span>
              <span>Route Optimized</span>
              <span>Fees Calculated</span>
              <span>Network Verified</span>
              <div class="auth-divider"></div>
              <strong>Waiting for Wallet Approval...</strong>
            </div>

            <button class="btn" id="confirmSwapBtn">Confirm Swap</button>
            <div id="swapAuthorizationResult"></div>
          </div>
        </div>

        <div id="historyPanel" style="display:none">
          <div class="panel-title"><h3>Transaction History</h3><button class="btn secondary" id="refreshHistory">Refresh</button></div>
          <div id="historyList" class="compact-list"><div class="muted">Connect a wallet first.</div></div>
        </div>

        <div id="addressBookPanel" style="display:none">
          <div class="panel-title"><h3>Address Book</h3><button class="btn secondary" id="addContactBtn">+ Add</button></div>
          <div id="addressBookList" class="compact-list"><div class="muted">No saved contacts.</div></div>
        </div>

      </div>
    </section>
  </div>
</div>


<div class="modal" id="walletEngineModal">
  <div class="modal-box wallet-engine-modal">
    <div class="modal-head">
      <div>
        <h2>Veyra Wallet Engine</h2>
        <p class="muted">Create or restore a TRON wallet using the standard TRON HD path.</p>
      </div>
      <button class="close-x" data-close="#walletEngineModal">×</button>
    </div>

    <div class="engine-tabs">
      <button class="engine-tab active" data-engine-tab="create">Create Wallet</button>
      <button class="engine-tab" data-engine-tab="restore">Restore Phrase</button>
      <button class="engine-tab" data-engine-tab="private">Private Key</button>
    </div>

    <div id="engineCreatePanel">
      <div class="engine-callout">
        <b>12-word Recovery Phrase</b>
        <span>A new phrase will be generated locally on this device.</span>
      </div>
      <div class="form">
        <label>Account index
          <input id="createAccountIndex" type="number" min="0" max="99" value="0">
        </label>
        <button class="btn" id="engineCreateWallet">Generate Secure Wallet</button>
      </div>
    </div>

    <div id="engineRestorePanel" style="display:none">
      <div class="form">
        <label>12-word recovery phrase
          <textarea id="restoreMnemonic" rows="4" placeholder="word1 word2 word3 ..."></textarea>
        </label>
        <label>Account index
          <input id="restoreAccountIndex" type="number" min="0" max="99" value="0">
        </label>
        <button class="btn" id="engineRestoreWallet">Restore Wallet</button>
      </div>
    </div>

    <div id="enginePrivatePanel" style="display:none">
      <div class="form">
        <label>64-character TRON private key
          <textarea id="enginePrivateKey" rows="3" placeholder="Private key"></textarea>
        </label>
        <button class="btn" id="engineImportPrivate">Import Private Key</button>
      </div>
    </div>

    <div class="status error" id="walletEngineError"></div>
  </div>
</div>

<div class="modal" id="recoveryBackupModal">
  <div class="modal-box recovery-modal">
    <h2>Recovery Backup</h2>
    <div class="danger-callout">
      <b>Keep this private</b>
      <span>Anyone with these details can control the wallet. Never share screenshots or paste them into messages.</span>
    </div>

    <div id="mnemonicBackupSection">
      <label class="muted">12-word recovery phrase</label>
      <div class="mnemonic-grid" id="mnemonicWords"></div>
    </div>

    <label class="muted">TRON address</label>
    <div class="secret" id="backupAddress"></div>

    <label class="muted">Derivation path</label>
    <div class="secret" id="backupPath"></div>

    <details class="private-key-details">
      <summary>Show private key</summary>
      <div class="secret" id="backupPrivateKey"></div>
    </details>

    <label class="backup-check">
      <input type="checkbox" id="backupConfirmed">
      I saved the recovery information offline.
    </label>

    <div class="toolbar">
      <button class="btn" id="closeRecoveryBackup" disabled>Finish</button>
    </div>
  </div>
</div>

<div class="modal" id="secretModal">
  <div class="modal-box">
    <h2>Wallet Created</h2>
    <p class="muted">Save this private key offline. Anyone with it controls the wallet.</p>
    <div class="secret" id="secretValue"></div>
    <div class="toolbar" style="margin-top:14px"><button class="btn" id="secretDone">I saved it</button></div>
  </div>
</div>

<div class="modal" id="importModal">
  <div class="modal-box">
    <h2>Import Private Key</h2>
    <div class="form">
      <textarea id="privateKeyInput" rows="3" placeholder="64-character TRON private key"></textarea>
      <button class="btn" id="doImport">Import</button>
      <button class="btn secondary" id="cancelImport">Cancel</button>
    </div>
    <div class="status error" id="importError"></div>
  </div>
</div>

<div class="modal" id="watchModal">
  <div class="modal-box">
    <h2>Add Watch-Only Wallet</h2>
    <p class="muted">Enter a public TRON address. No private key is required or stored.</p>
    <div class="form">
      <input id="watchName" placeholder="Wallet name (optional)">
      <input id="watchAddress" placeholder="TRON address starting with T">
      <button class="btn" id="doWatch">Add Watch Wallet</button>
      <button class="btn secondary" id="cancelWatch">Cancel</button>
    </div>
    <div class="status error" id="watchError"></div>
  </div>
</div>


<div class="modal" id="buyModal">
  <div class="modal-box">
    <h2>Buy Crypto</h2>
    <p class="muted">Choose an asset and an external provider. Veyra does not process payments or receive your card/bank details.</p>

    <div class="form">
      <div>
        <label>Asset</label>
        <select id="buyAsset">
          <option value="TRX">TRX</option>
          <option value="USDT">USDT</option>
          <option value="BTC">BTC</option>
          <option value="ETH">ETH</option>
        </select>
      </div>
    </div>

    <div class="provider-list">
      <button class="provider-card" data-provider="moonpay">
        <b>MoonPay</b>
        <span>Card, bank and supported payment methods</span>
      </button>
      <button class="provider-card" data-provider="transak">
        <b>Transak</b>
        <span>Fiat-to-crypto on-ramp</span>
      </button>
      <button class="provider-card" data-provider="ramp">
        <b>Ramp Network</b>
        <span>Buy supported crypto to your wallet</span>
      </button>
      <button class="provider-card" data-provider="binance">
        <b>Binance</b>
        <span>Exchange buy page for India</span>
      </button>
    </div>

    <div class="warning">
      You are leaving Veyra and using a third-party service. Check the provider's fees, supported assets, KYC requirements and availability before paying.
    </div>

    <div class="toolbar" style="margin-top:14px">
      <button class="btn secondary" id="cancelBuy">Close</button>
    </div>
    <div class="status" id="buyStatus"></div>
  </div>
</div>


<div class="modal" id="walletsModal"><div class="modal-box wide-modal">
  <div class="modal-head"><h2>My Wallets</h2><button class="close-x" data-close="#walletsModal">×</button></div>
  <div class="wallet-save-box">
    <input id="saveWalletName" placeholder="Wallet name">
    <input id="saveWalletPin" type="password" inputmode="numeric" placeholder="PIN to encrypt signer wallet">
    <button class="btn" id="saveCurrentWalletBtn">Save Current Wallet</button>
  </div>
  <div id="walletList" class="wallet-list"></div>
  <div class="status" id="walletManagerStatus"></div>
</div></div>

<div class="modal" id="historyModal"><div class="modal-box wide-modal">
  <div class="modal-head"><h2>Transaction History</h2><button class="close-x" data-close="#historyModal">×</button></div>
  <div class="toolbar"><button class="btn secondary" id="historyRefreshBtn">Refresh</button></div>
  <div id="historyModalList" class="history-list"><div class="muted">Connect a wallet first.</div></div>
</div></div>

<div class="modal" id="addressBookModal"><div class="modal-box wide-modal">
  <div class="modal-head"><h2>Address Book</h2><button class="close-x" data-close="#addressBookModal">×</button></div>
  <div class="form address-form"><input id="contactName" placeholder="Name"><input id="contactAddress" placeholder="TRON address"><button class="btn" id="addContactBtn">Add Address</button></div>
  <div id="addressBookList" class="address-list"></div>
  <div class="status error" id="addressBookError"></div>
</div></div>


<div class="modal" id="settingsModal"><div class="modal-box small-modal">
  <div class="modal-head"><h2>Settings</h2><button class="close-x" data-close="#settingsModal">×</button></div>
  <div class="settings-list">
    <label class="setting-row"><span><b>Currency</b><small>Portfolio display currency</small></span><select id="settingCurrency"><option value="USD">USD ($)</option><option value="INR">INR (₹)</option></select></label>
    <label class="setting-row"><span><b>Appearance</b><small>Choose app theme</small></span><select id="settingTheme"><option value="dark">Dark</option><option value="light">Light</option></select></label>
    <label class="setting-row"><span><b>Language</b><small>Interface language</small></span><select id="settingLanguage"><option value="en">English</option><option value="hi">हिन्दी</option></select></label>
    <label class="setting-row"><span><b>Auto Lock</b><small>Lock app after inactivity</small></span><select id="settingAutoLock"><option value="30000">30 seconds</option><option value="60000">1 minute</option><option value="300000">5 minutes</option><option value="900000">15 minutes</option><option value="0">Never</option></select></label>
    <div class="setting-row"><span><b>Biometric Unlock</b><small id="biometricAvailability">Checking device support…</small></span><button class="btn secondary compact" id="settingsBiometricBtn">Enable</button></div>
  </div>
  <div class="toolbar settings-actions"><button class="btn" id="saveSettingsBtn">Save Settings</button><button class="btn secondary" id="testBiometricBtn">Test Biometric</button></div>
  <div class="status" id="settingsStatus"></div>
</div></div>

<div class="modal" id="lockModal"><div class="modal-box small-modal">
  <div class="modal-head"><h2>Wallet Lock</h2><button class="close-x" data-close="#lockModal">×</button></div>
  <div class="form">
    <input id="lockPin" type="password" inputmode="numeric" placeholder="Set or enter PIN">
    <button class="btn" id="enablePinBtn">Set PIN Lock</button>
    <button class="btn secondary" id="enableDeviceBtn">Enable Device Unlock</button>
  </div>
  <div class="status" id="lockStatus"></div>
</div></div>

<div id="lockScreen" class="lock-screen" style="display:none"><div class="lock-card">
  <div class="logo">V</div><h2>Veyra Wallet Locked</h2><input id="unlockPin" type="password" inputmode="numeric" placeholder="Enter PIN"><button class="btn" id="unlockPinBtn">Unlock</button><button class="btn secondary" id="unlockDeviceBtn">Unlock with Device</button><div class="status error" id="unlockError"></div>
</div></div>

<div class="modal" id="scannerModal"><div class="modal-box small-modal">
  <div class="modal-head"><h2>Scan TRON QR</h2><button class="close-x" data-close="#scannerModal">×</button></div>
  <video id="scannerVideo" autoplay playsinline></video><div class="status" id="scannerStatus"></div>
</div></div>


<div class="modal" id="coinDetailModal">
  <div class="modal-box coin-detail-modal">
    <div class="modal-head">
      <div class="coin-detail-heading">
        <img id="detailCoinImage" alt="">
        <div>
          <h2 id="detailCoinName">Coin</h2>
          <div class="muted" id="detailCoinSymbol">—</div>
        </div>
      </div>
      <button class="close-x" data-close="#coinDetailModal">×</button>
    </div>

    <div class="coin-price-line">
      <div>
        <small class="muted">Current Price</small>
        <div class="coin-main-price" id="detailCoinPrice">$0.00</div>
      </div>
      <div id="detailCoinChange" class="price-change-pill">0.00%</div>
    </div>

    <div class="chart-range-tabs">
      <button class="chart-range active" data-days="1">1D</button>
      <button class="chart-range" data-days="7">7D</button>
      <button class="chart-range" data-days="30">30D</button>
      <button class="chart-range" data-days="365">1Y</button>
    </div>

    <div class="coin-chart-wrap">
      <svg id="coinChart" viewBox="0 0 760 280" role="img" aria-label="Coin price chart">
        <text x="380" y="140" text-anchor="middle" class="chart-placeholder">Loading chart…</text>
      </svg>
      <div class="chart-tooltip" id="chartTooltip" style="display:none"></div>
    </div>

    <div class="coin-stats-grid">
      <div class="coin-stat"><small>Market Rank</small><b id="detailRank">—</b></div>
      <div class="coin-stat"><small>Market Cap</small><b id="detailMarketCap">—</b></div>
      <div class="coin-stat"><small>24h Volume</small><b id="detailVolume">—</b></div>
      <div class="coin-stat"><small>24h High</small><b id="detailHigh">$0.00</b></div>
      <div class="coin-stat"><small>24h Low</small><b id="detailLow">$0.00</b></div>
      <div class="coin-stat"><small>Circulating Supply</small><b id="detailSupply">—</b></div>
      <div class="coin-stat"><small>All-Time High</small><b id="detailAth">$0.00</b></div>
      <div class="coin-stat"><small>All-Time Low</small><b id="detailAtl">$0.00</b></div>
    </div>

    <div class="coin-detail-actions">
      <button class="btn" id="detailBuyBtn">Buy</button>
      <button class="btn secondary" id="detailSendBtn">Send</button>
      <button class="btn secondary" id="detailReceiveBtn">Receive</button>
      <button class="btn secondary" id="favoriteCoinBtn">☆ Watchlist</button>
    </div>

    <div class="status" id="coinDetailStatus"></div>
  </div>
</div>


<div class="modal" id="alertModal">
  <div class="modal-box">
    <h2>Add Price Alert</h2>
    <div class="form">
      <select id="alertCoin"></select>
      <select id="alertDirection"><option value="above">Price above</option><option value="below">Price below</option></select>
      <input id="alertPrice" type="number" min="0" step="any" placeholder="Target price in USD">
      <button class="btn" id="saveAlert">Save Alert</button>
      <button class="btn secondary" data-close="#alertModal">Cancel</button>
    </div>
  </div>
</div>

<div class="modal" id="contactModal">
  <div class="modal-box">
    <h2>Add Address</h2>
    <div class="form">
      <input id="contactName" placeholder="Name">
      <input id="contactAddress" placeholder="TRON address starting with T">
      <button class="btn" id="saveContact">Save</button>
      <button class="btn secondary" data-close="#contactModal">Cancel</button>
    </div>
    <div class="status error" id="contactError"></div>
  </div>
</div>

<div class="modal" id="pinModal">
  <div class="modal-box">
    <h2>App Lock</h2>
    <div class="form">
      <input id="pinInput" type="password" inputmode="numeric" maxlength="6" placeholder="Enter 4–6 digit PIN">
      <button class="btn" id="unlockPin">Unlock</button>
    </div>
    <div class="status error" id="pinError"></div>
  </div>
</div>

<div class="modal" id="reviewModal">
  <div class="modal-box">
    <h2>Review Transaction</h2>
    <div class="review-row"><span class="muted">Asset</span><b id="rAsset"></b></div>
    <div class="review-row"><span class="muted">Amount</span><b id="rAmount"></b></div>
    <div class="review-row"><span class="muted">Recipient</span><span class="address" id="rRecipient"></span></div>
    <div class="review-row"><span class="muted">Network</span><b id="rNetwork">TRON Mainnet</b></div>
    <div class="review-row"><span class="muted">Signature Status</span><span id="signatureStatus" class="signature-status neutral">Wallet not connected</span></div>
    <div class="review-row"><span class="muted">Estimated Bandwidth</span><span id="rBandwidth">Calculating…</span></div>
    <div class="review-row"><span class="muted">Estimated Energy</span><span id="rEnergy">Calculating…</span></div>
    <div class="review-row"><span class="muted">Available Bandwidth</span><span id="rAvailableBandwidth">Calculating…</span></div>
    <div class="review-row"><span class="muted">Available Energy</span><span id="rAvailableEnergy">Calculating…</span></div>
    <div class="review-row"><span class="muted">Estimated network fee</span><b id="rFee">Calculating…</b></div>
    <div class="review-row"><span class="muted">Fee limit</span><span id="rFeeLimit">100 TRX</span></div>

    <div class="premium-summary">
      <div class="summary-item">
        <span class="summary-icon">💰</span>
        <div><small>You Send</small><b id="summarySend">—</b></div>
      </div>

      <div class="summary-item">
        <span class="summary-icon">📥</span>
        <div><small>Recipient Receives</small><b id="summaryReceive">—</b></div>
      </div>

      <div class="summary-item">
        <span class="summary-icon">⚡</span>
        <div><small>Network Fee</small><b id="summaryFee">Calculating…</b></div>
      </div>

      <div class="summary-item">
        <span class="summary-icon">💵</span>
        <div><small>Total Cost</small><b id="summaryTotal">—</b></div>
      </div>

      <div class="summary-item">
        <span class="summary-icon">⏱</span>
        <div><small>Estimated Confirmation</small><b>≈ 3 Seconds</b></div>
      </div>

      <div class="security-box">
        <div class="security-title">🔒 Security Check</div>
        <div id="checkAddress">✅ Recipient Address Verified</div>
        <div id="checkContract">✅ TRC20 Contract Verified</div>
        <div id="checkFee">✅ Network Fee Calculated</div>
       <div id="checkResources">
⏳ Checking Resources...
<div id="checkSignature">⏳ Checking Signature...</div>
</div>
      </div>
    </div>
    <div class="toolbar" style="margin-top:16px">
      <button class="btn" id="confirmSend">Confirm Send</button>
      <button class="btn secondary" id="cancelSend">Cancel</button>
    </div>
    <div class="status" id="confirmStatus"></div>
  </div>
</div>
`;


async function verifyTronApiKey() {
  try {
    const response = await fetch(`${FULL_HOST}/wallet/getnowblock`, {
      method: 'POST',
      headers: TRON_HEADERS,
      body: '{}'
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const block = await response.json()
    if (!block?.block_header) {
      throw new Error('Invalid TRON API response')
    }

    const badge = $('#apiBadge'); if (badge) badge.textContent = TRON_API_KEY ? 'PRIVATE RPC' : 'PUBLIC RPC'
    console.info('TRON network connected successfully.')
  } catch (error) {
    console.error('TRON network verification failed:', error)
    setStatus(`TRON network connection failed: ${error.message}`, true)
  }
}

function setStatus(message, isError = false) {
  const statusElement = $('#status');
  if (statusElement) {
    statusElement.textContent = message;
    statusElement.className = `status${isError ? ' error' : ''}`;
  }
}

function updateModeUi() {
  const isWatch = wallet?.type === 'watch'
  const hasWallet = Boolean(wallet)

  // Watch-only users can prepare and review a transfer,
  // but cannot sign or broadcast it.
  const reviewBtn = $('#reviewBtn')
  if (reviewBtn) reviewBtn.disabled = !hasWallet
  const recipientInput = $('#recipient')
  if (recipientInput) recipientInput.disabled = false
  const amountInput = $('#amount')
  if (amountInput) amountInput.disabled = false
  const assetSelect = $('#asset')
  if (assetSelect) assetSelect.disabled = false

  const signatureStatus = document.querySelector('#signatureStatus')
  if (signatureStatus) {
    if (!wallet) {
      signatureStatus.textContent = 'Wallet not connected'
      signatureStatus.className = 'signature-status neutral'
    } else if (isWatch) {
      signatureStatus.textContent = 'Signature Required'
      signatureStatus.className = 'signature-status required'
    } else {
      signatureStatus.textContent = 'Signing Key Available'
      signatureStatus.className = 'signature-status available'
    }
  }
}

function updatePortfolio() {
  const totalUsd = balances.trx * prices.trx + balances.usdt * prices.usdt
  $('#portfolio').textContent = `$${money(totalUsd)}`
  $('#portfolioInr').textContent = `₹${money(totalUsd * 83)}`
  $('#trxValue').textContent = `$${money(balances.trx * prices.trx)}`
  $('#usdtValue').textContent = `$${money(balances.usdt * prices.usdt)}`
  updateAnalytics()
}

function deriveTronWalletFromMnemonic(mnemonic, accountIndex = 0) {
  const normalized = normalizeMnemonic(mnemonic)

  if (!validateMnemonic(normalized, wordlist)) {
    throw new Error('Recovery phrase is invalid. Check all words and their order.')
  }

  const index = Number(accountIndex)
  if (!Number.isInteger(index) || index < 0 || index > 99) {
    throw new Error('Account index must be between 0 and 99.')
  }

  const path = `${TRON_DERIVATION_BASE}/${index}`
  const seed = mnemonicToSeedSync(normalized)
  const child = HDKey.fromMasterSeed(seed).derive(path)

  if (!child.privateKey) {
    throw new Error('Could not derive the wallet private key.')
  }

  const privateKey = bytesToHex(child.privateKey)
  const address = tronWeb.address.fromPrivateKey(privateKey)

  if (!address) {
    throw new Error('Could not derive a valid TRON address.')
  }

  return { mnemonic: normalized, privateKey, address, derivationPath: path }
}

function setActiveSecrets({ mnemonic = null, privateKey, derivationPath = 'Private-key import' }) {
  activeWalletSecrets = { mnemonic, privateKey, derivationPath }
  $('#backupBtn').disabled = false
  resetAutoLockTimer()
}

function clearActiveSecrets() {
  activeWalletSecrets = { mnemonic: null, privateKey: null, derivationPath: null }
  const backupButton = $('#backupBtn')
  if (backupButton) backupButton.disabled = true
}

function renderRecoveryBackup() {
  if (!wallet || wallet.type !== 'signer' || !activeWalletSecrets.privateKey) {
    setStatus('No full-access wallet is available for backup.', true)
    return
  }

  const words = activeWalletSecrets.mnemonic?.split(' ') || []
  $('#mnemonicBackupSection').style.display = words.length ? '' : 'none'
  $('#mnemonicWords').innerHTML = words.map((word, index) =>
    `<div class="mnemonic-word"><span>${index + 1}</span><b>${word}</b></div>`
  ).join('')

  $('#backupAddress').textContent = wallet.address
  $('#backupPath').textContent = activeWalletSecrets.derivationPath || 'Private-key import'
  $('#backupPrivateKey').textContent = activeWalletSecrets.privateKey
  $('#backupConfirmed').checked = false
  $('#closeRecoveryBackup').disabled = true
  $('#recoveryBackupModal').classList.add('open')
}

function switchEngineTab(name) {
  const panels = {
    create: '#engineCreatePanel',
    restore: '#engineRestorePanel',
    private: '#enginePrivatePanel'
  }


 document.querySelectorAll('.engine-tab').forEach((button) => {
  button.classList.toggle(
    'active',
    button.dataset.engineTab === name
  )
})

Object.entries(panels).forEach(([key, selector]) => {
  showElement(selector, key === name ? '' : 'none')
})

  $('#walletEngineError').textContent = ''
}

async function createHdWallet() {
  try {
    const mnemonic = generateMnemonic(wordlist, 128)
    const derived = deriveTronWalletFromMnemonic(mnemonic, $('#createAccountIndex').value)
    connectSignerWallet(derived.privateKey)
    setActiveSecrets(derived)
    wallet.mnemonic = derived.mnemonic
    wallet.derivationPath = derived.derivationPath
    $('#walletEngineModal').classList.remove('open')
    renderRecoveryBackup()
    setStatus('New HD wallet created.')
  } catch (error) {
    $('#walletEngineError').textContent = error.message
  }
}

async function restoreHdWallet() {
  try {
    const derived = deriveTronWalletFromMnemonic(
      $('#restoreMnemonic').value,
      $('#restoreAccountIndex').value
    )
    (derived.privateKey)
    setActiveSecrets(derived)
    wallet.mnemonic = derived.mnemonic
    wallet.derivationPath = derived.derivationPath
    $('#restoreMnemonic').value = ''
    $('#walletEngineModal').classList.remove('open')
    setStatus('Wallet restored from recovery phrase.')
  } catch (error) {
    $('#walletEngineError').textContent = error.message
  }
}

function importEnginePrivateKey() {
  try {
    const privateKey = $('#enginePrivateKey').value.trim().replace(/^0x/, '')
    if (!/^[0-9a-fA-F]{64}$/.test(privateKey)) {
      throw new Error('Private key must contain exactly 64 hexadecimal characters.')
    }

    connectSignerWallet(privateKey)
    setActiveSecrets({ privateKey, derivationPath: 'Private-key import' })
    $('#enginePrivateKey').value = ''
    $('#walletEngineModal').classList.remove('open')
    setStatus('Private-key wallet imported.')
  } catch (error) {
    $('#walletEngineError').textContent = error.message
  }
}

function connectSignerWallet(privateKey) {
  tronWeb = new TronWeb({ fullHost: FULL_HOST, privateKey, headers: TRON_HEADERS })
  const address = tronWeb.address.fromPrivateKey(privateKey)
  wallet = { type: 'signer', address, name: 'Signer Wallet' }
  finishConnection()
}

function connectWatchWallet(address, name = '') {
  tronWeb = new TronWeb({ fullHost: FULL_HOST, headers: TRON_HEADERS })
  wallet = { type: 'watch', address, name }
  finishConnection()
}

function finishConnection() {
  $('#address').textContent = wallet.address
  $('#receiveAddress').textContent = wallet.address
  $('#refreshBtn').disabled = false
  $('#refreshResourcesBtn').disabled = false
  $('#lockBtn').disabled = false
  $('#copyBtn').disabled = false
  updateModeUi()
  renderQR('#qr', wallet.address)
  refreshBalances()
  refreshResources()
  loadTransactionHistoryPanel()
}

function disconnectWallet() {
  clearActiveSecrets()
  wallet = null
  tronWeb = new TronWeb({ fullHost: FULL_HOST, headers: TRON_HEADERS })
  balances = { trx: 0, usdt: 0 }
  $('#address').textContent = 'No wallet connected'
  $('#receiveAddress').textContent = 'Create, import or watch a wallet first.'
  $('#trxBalance').textContent = '0.000000 TRX'
  $('#usdtBalance').textContent = '0.00 USDT'
  $('#bandwidthAvailable').textContent = '0'
  $('#energyAvailable').textContent = '0'
  $('#stakedTrx').textContent = '0 TRX'
  $('#resourcesUpdated').textContent = '—'
  $('#resourceStatus').textContent = 'Connect wallet'
  $('#qr').innerHTML = ''
  $('#refreshBtn').disabled = true
  $('#refreshResourcesBtn').disabled = true
  $('#lockBtn').disabled = true
  $('#copyBtn').disabled = true
  updateModeUi()
  updatePortfolio()
  setStatus('Wallet disconnected.')
}


async function getTrc20Balance(ownerAddress, contractAddress, decimals = 6) {
  const ownerHex = tronWeb.address.toHex(ownerAddress)
  const parameter = ownerHex.padStart(64, '0')

  const response = await fetch(`${FULL_HOST}/wallet/triggerconstantcontract`, {
    method: 'POST',
    headers: TRON_HEADERS,
    body: JSON.stringify({
      owner_address: ownerAddress,
      contract_address: contractAddress,
      function_selector: 'balanceOf(address)',
      parameter,
      visible: true
    })
  })

  if (!response.ok) {
    throw new Error(`TRON API HTTP ${response.status}`)
  }

  const result = await response.json()

  if (result?.result?.result === false) {
    const messageHex = result.result.message || ''
    let message = 'TRC20 contract call failed'
    try {
      if (messageHex) {
        message = new TextDecoder().decode(
          new Uint8Array(messageHex.match(/.{1,2}/g).map((byte) => parseInt(byte, 16)))
        )
      }
    } catch {
      // Keep the fallback message.
    }
    throw new Error(message)
  }

  const valueHex = result?.constant_result?.[0]
  if (!valueHex) {
    throw new Error('USDT contract returned no balance data')
  }

  const raw = BigInt(`0x${valueHex}`)
  const divisor = 10n ** BigInt(decimals)
  const whole = raw / divisor
  const fraction = raw % divisor

  return Number(whole) + Number(fraction) / Number(divisor)
}

async function refreshBalances() {
  if (!wallet) return

  setStatus('Refreshing TRX and USDT balances…')
  try {
    const balanceInSun = await tronWeb.trx.getBalance(wallet.address)
    balances.trx = Number(tronWeb.fromSun(balanceInSun))

    try {
      balances.usdt = await getTrc20Balance(wallet.address, USDT_CONTRACT, USDT_DECIMALS)
    } catch (error) {
      console.error('USDT balance unavailable:', error)
      balances.usdt = 0
      setStatus(`TRX loaded, but USDT balance failed: ${error.message}`, true)
    }

    $('#trxBalance').textContent = `${token(balances.trx)} TRX`
    $('#usdtBalance').textContent = `${token(balances.usdt, 6)} USDT`
    updatePortfolio()
    savePortfolioSnapshot()

    if (!$('#status').classList.contains('error')) {
      setStatus('TRX and USDT balances updated.')
    }
  } catch (error) {
    console.error(error)
    setStatus(error.message || 'Balance refresh failed.', true)
  }
}



async function refreshResources() {
  if (!wallet) return
  $('#resourceStatus').textContent = 'Refreshing…'
  try {
    const [resources, account] = await Promise.all([
      tronWeb.trx.getAccountResources(wallet.address),
      tronWeb.trx.getAccount(wallet.address)
    ])

    const bandwidth = availableBandwidth(resources)
    const energy = availableEnergy(resources)
    const frozenV2 = Array.isArray(account?.frozenV2)
      ? account.frozenV2.reduce((sum, item) => sum + Number(item.amount || 0), 0)
      : 0
    const legacyFrozen = Array.isArray(account?.frozen)
      ? account.frozen.reduce((sum, item) => sum + Number(item.frozen_balance || 0), 0)
      : 0
    const staked = Number(tronWeb.fromSun(frozenV2 + legacyFrozen))

    $('#bandwidthAvailable').textContent = token(bandwidth, 0)
    $('#energyAvailable').textContent = token(energy, 0)
    $('#bandwidthDetail').textContent = `Used ${token(Number(resources.freeNetUsed || 0) + Number(resources.NetUsed || 0), 0)}`
    $('#energyDetail').textContent = `Used ${token(resources.EnergyUsed || 0, 0)}`
    $('#stakedTrx').textContent = `${token(staked, 6)} TRX`
    $('#resourcesUpdated').textContent = new Date().toLocaleTimeString()
    $('#resourceStatus').textContent = 'Live from TRON Mainnet'
  } catch (error) {
    console.error('Resource refresh failed:', error)
    $('#resourceStatus').textContent = error.message || 'Resource refresh failed'
  }
}

function normalizeTronAddress(value) {
  if (!value) return ''
  try {
    if (String(value).startsWith('T')) return String(value)
    const hex = String(value).replace(/^0x/i, '')
    if (/^41[0-9a-f]{40}$/i.test(hex)) return tronWeb.address.fromHex(hex)
  } catch {}
  return String(value)
}

function getChainParameter(parameters, key, fallback = 0) {
  const item = parameters.find((entry) => entry.key === key)
  return Number(item?.value ?? fallback)
}

async function postTron(path, body) {
  const response = await fetch(`${FULL_HOST}${path}`, {
    method: 'POST',
    headers: TRON_HEADERS,
    body: JSON.stringify(body)
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(data?.Error || data?.message || `TRON API HTTP ${response.status}`)
  }

  return data
}

function decodeHexMessage(hexValue) {
  if (!hexValue) return ''
  try {
    const pairs = hexValue.match(/.{1,2}/g) || []
    return new TextDecoder().decode(
      new Uint8Array(pairs.map((pair) => parseInt(pair, 16)))
    )
  } catch {
    return ''
  }
}

function encodeUsdtTransferParameters(recipient, amount) {
  // ABI address is 20 bytes, so remove TRON's leading 41 network byte.
  const recipientHex = tronWeb.address.toHex(recipient).replace(/^41/i, '')
  const addressWord = recipientHex.padStart(64, '0')
  const rawAmount = BigInt(Math.round(amount * (10 ** USDT_DECIMALS)))
  const amountWord = rawAmount.toString(16).padStart(64, '0')
  return `${addressWord}${amountWord}`
}

function availableBandwidth(resources = {}) {
  const free = Math.max(
    0,
    Number(resources.freeNetLimit || 0) - Number(resources.freeNetUsed || 0)
  )
  const staked = Math.max(
    0,
    Number(resources.NetLimit || 0) - Number(resources.NetUsed || 0)
  )
  return free + staked
}

function availableEnergy(resources = {}) {
  return Math.max(
    0,
    Number(resources.EnergyLimit || 0) - Number(resources.EnergyUsed || 0)
  )
}

async function estimateUsdtEnergy(tx) {
  const request = {
    owner_address: wallet.address,
    contract_address: USDT_CONTRACT,
    function_selector: 'transfer(address,uint256)',
    parameter: encodeUsdtTransferParameters(tx.recipient, tx.amount),
    visible: true
  }

  // More accurate endpoint when enabled by the FullNode.
  try {
    const estimated = await postTron('/wallet/estimateenergy', request)
    const value = Number(estimated.energy_required || estimated.energy_used || 0)
    if (value > 0) return { energy: value, source: 'estimateEnergy' }
  } catch (error) {
    console.warn('estimateenergy unavailable, using simulation fallback:', error)
  }

  // Official fallback for common contracts such as USDT.
  const simulated = await postTron('/wallet/triggerconstantcontract', request)

  if (simulated?.result?.result === false) {
    const decoded = decodeHexMessage(simulated?.result?.message)
    throw new Error(decoded || 'USDT transfer simulation failed')
  }

  const value = Number(
    simulated.energy_used ||
    simulated.energy_required ||
    simulated.energy_penalty_total ||
    0
  )

  if (value <= 0) {
    throw new Error('TRON node returned no Energy estimate')
  }

  return { energy: value, source: 'triggerConstantContract' }
}

async function estimateTrxBandwidth(tx) {
  const unsigned = await tronWeb.transactionBuilder.sendTrx(
    tx.recipient,
    tronWeb.toSun(tx.amount),
    wallet.address
  )

  // Serialized raw_data plus a normal secp256k1 signature envelope.
  const rawBytes = Math.ceil((unsigned.raw_data_hex?.length || 0) / 2)
  return Math.max(270, rawBytes + 70)
}

async function estimateTransactionFee(tx) {
  if (!wallet) throw new Error('Wallet not connected.')

  const [chainParameters, resources] = await Promise.all([
    postTron('/wallet/getchainparameters', {}),
    postTron('/wallet/getaccountresource', {
      address: wallet.address,
      visible: true
    })
  ])

  const parameters = chainParameters.chainParameter || []
  const bandwidthPriceSun = getChainParameter(parameters, 'getTransactionFee', 1000)
  const energyPriceSun = getChainParameter(parameters, 'getEnergyFee', 100)

  const freeBandwidth = availableBandwidth(resources)
  const freeEnergy = availableEnergy(resources)

  let estimatedBandwidth = 0
  let estimatedEnergy = 0
  let energySource = 'not required'

  if (tx.asset === 'TRX') {
    estimatedBandwidth = await estimateTrxBandwidth(tx)
  } else {
    estimatedBandwidth = 380
    const estimate = await estimateUsdtEnergy(tx)
    estimatedEnergy = estimate.energy
    energySource = estimate.source
  }

  const paidBandwidth = Math.max(0, estimatedBandwidth - freeBandwidth)
  const paidEnergy = Math.max(0, estimatedEnergy - freeEnergy)

  const bandwidthFeeSun = paidBandwidth * bandwidthPriceSun
  const energyFeeSun = paidEnergy * energyPriceSun
  const totalFeeSun = bandwidthFeeSun + energyFeeSun

  return {
    estimatedBandwidth,
    estimatedEnergy,
    availableBandwidth: freeBandwidth,
    availableEnergy: freeEnergy,
    bandwidthPriceSun,
    energyPriceSun,
    paidBandwidth,
    paidEnergy,
    bandwidthFeeTrx: bandwidthFeeSun / 1_000_000,
    energyFeeTrx: energyFeeSun / 1_000_000,
    totalFeeTrx: totalFeeSun / 1_000_000,
    energySource
  }
}

async function showFeeEstimate(tx) {
  $('#rNetwork').textContent =
    tx.asset === 'USDT' ? 'TRON (TRC20)' : 'TRON Mainnet'

  $('#rBandwidth').textContent = 'Calculating…'
  $('#rEnergy').textContent = 'Calculating…'
  $('#rAvailableBandwidth').textContent = 'Calculating…'
  $('#rAvailableEnergy').textContent = 'Calculating…'
  $('#rFee').textContent = 'Calculating…'
  $('#rFeeLimit').textContent = tx.asset === 'USDT' ? '100 TRX' : 'Not applicable'

  try {
    const estimate = await estimateTransactionFee(tx)

    $('#rBandwidth').textContent =
      `≈ ${token(estimate.estimatedBandwidth, 0)} units`

    $('#rEnergy').textContent =
      tx.asset === 'USDT'
        ? `≈ ${token(estimate.estimatedEnergy, 0)} units`
        : 'Not required'

    $('#rAvailableBandwidth').textContent =
      `${token(estimate.availableBandwidth, 0)} units`

    $('#rAvailableEnergy').textContent =
      `${token(estimate.availableEnergy, 0)} units`

    const feeBreakdown =
      `Bandwidth: ${token(estimate.bandwidthFeeTrx, 6)} TRX` +
      (tx.asset === 'USDT'
        ? ` · Energy: ${token(estimate.energyFeeTrx, 6)} TRX`
        : '')

    $('#rFee').innerHTML =
      `<span>≈ ${token(estimate.totalFeeTrx, 6)} TRX</span>` +
      `<div class="muted" style="font-size:11px;margin-top:4px">${feeBreakdown}</div>`

    $('#summaryFee').textContent = `≈ ${token(estimate.totalFeeTrx, 6)} TRX`
    $('#summaryTotal').textContent =
      `${token(tx.amount, 6)} ${tx.asset} + ${token(estimate.totalFeeTrx, 6)} TRX`
  } catch (error) {
    console.error('Live fee estimate failed:', error)

    $('#rBandwidth').textContent =
      tx.asset === 'USDT' ? '≈ 380 units' : '≈ 270 units'
    $('#rEnergy').textContent =
      tx.asset === 'USDT' ? 'Live simulation failed' : 'Not required'
    $('#rAvailableBandwidth').textContent = 'Unavailable'
    $('#rAvailableEnergy').textContent = 'Unavailable'
    $('#rFee').innerHTML =
      `<span>Live estimate unavailable</span>` +
      `<div class="error" style="font-size:11px;margin-top:4px">${error.message}</div>`

    $('#summaryFee').textContent = 'Estimate unavailable'
    $('#summaryTotal').textContent = `${token(tx.amount, 6)} ${tx.asset} + fee`
  }
}

async function loadActualTransactionFee(txid) {
  if (!txid) return

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000))

    try {
      const info = await tronWeb.trx.getTransactionInfo(txid)
      if (info && Object.keys(info).length) {
        const actualFeeTrx = Number(info.fee || 0) / 1_000_000
        const receipt = info.receipt || {}
        const energyUsage = Number(
          receipt.energy_usage_total || receipt.energy_usage || 0
        )
        const bandwidthUsage = Number(receipt.net_usage || 0)
        const energyFeeTrx = Number(receipt.energy_fee || 0) / 1_000_000
        const bandwidthFeeTrx = Number(receipt.net_fee || 0) / 1_000_000

        $('#confirmStatus').innerHTML +=
          `<br>Actual fee deducted: <b>${token(actualFeeTrx, 6)} TRX</b>` +
          `<br>Energy fee: ${token(energyFeeTrx, 6)} TRX` +
          ` · Bandwidth fee: ${token(bandwidthFeeTrx, 6)} TRX` +
          `<br>Used: ${token(energyUsage, 0)} Energy, ` +
          `${token(bandwidthUsage, 0)} Bandwidth`
        return
      }
    } catch (error) {
      console.warn('Actual fee not available yet:', error)
    }
  }
}

function validateSend() {
  if (!wallet) throw new Error('Create or import a wallet first.')
  const asset = $('#asset').value
  const recipient = $('#recipient').value.trim()
  const amount = Number($('#amount').value)

  if (!tronWeb.isAddress(recipient)) throw new Error('Invalid TRON address.')
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount.')

  return { asset, recipient, amount }
}

async function sendPendingTransaction() {
  if (!wallet || wallet.type !== 'signer' || !pendingTx) return

  $('#confirmSend').disabled = true
  $('#confirmStatus').textContent = 'Signing and broadcasting…'
  $('#confirmStatus').className = 'status'

  try {
    let txid

    if (pendingTx.asset === 'TRX') {
      const result = await tronWeb.trx.sendTransaction(
        pendingTx.recipient,
        tronWeb.toSun(pendingTx.amount),
        activeWalletSecrets.privateKey
      )
      if (!result?.result) throw new Error(result?.message || 'TRX transaction rejected.')
      txid = result.txid || result.transaction?.txID
    } else {
      const contract = await tronWeb.contract().at(USDT_CONTRACT)
      const rawAmount = Math.round(pendingTx.amount * (10 ** USDT_DECIMALS))
      txid = await contract.transfer(pendingTx.recipient, rawAmount).send({
        feeLimit: 100_000_000,
        callValue: 0,
        shouldPollResponse: false
      })
    }

    $('#confirmStatus').innerHTML = `Broadcast successfully. <a target="_blank" rel="noreferrer" href="https://tronscan.org/#/transaction/${txid}">Open transaction</a>`
    setStatus('Transaction broadcast successfully.')
    addRecentAddress(pendingTx.recipient)
    loadActualTransactionFee(txid)
    setTimeout(refreshBalances, 4000)
  } catch (error) {
    console.error(error)
    $('#confirmStatus').textContent = error.message || String(error)
    $('#confirmStatus').className = 'status error'
  } finally {
    $('#confirmSend').disabled = false
  }
}

function renderMarket() {
  const query = $('#marketSearch').value.trim().toLowerCase()
  const filtered = marketCoins.filter((coin) =>
    coin.name.toLowerCase().includes(query) || coin.symbol.toLowerCase().includes(query)
  )

  $('#marketList').innerHTML = filtered.map((coin) => `
    <button type="button" class="market-row market-row-button" data-coin-id="${coin.id}">
      <img src="${coin.image}" alt="${coin.name} logo">
      <div><b>${coin.name}</b><div class="muted">${coin.symbol.toUpperCase()}</div></div>
      <div style="text-align:right">$${token(coin.current_price, coin.current_price < 1 ? 6 : 2)}</div>
      <div style="text-align:right" class="${coin.price_change_percentage_24h >= 0 ? 'green' : 'red'}">${token(coin.price_change_percentage_24h, 2)}%</div>
    </button>
  `).join('')

  document.querySelectorAll('.market-row-button').forEach((row) => {
    row.addEventListener('click', () => openCoinDetails(row.dataset.coinId))
  })
}


const COIN_WATCHLIST_KEY = 'veyra_coin_watchlist_v1'

function formatLargeUsd(value) {
  if (!Number.isFinite(Number(value))) return '—'
  return `$${Number(value).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 2 })}`
}

function formatSupply(value, symbol = '') {
  if (!Number.isFinite(Number(value))) return '—'
  return `${Number(value).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 2 })} ${symbol.toUpperCase()}`
}

function getCoinWatchlist() {
  try {
    return JSON.parse(localStorage.getItem(COIN_WATCHLIST_KEY) || '[]')
  } catch {
    return []
  }
}

function updateFavoriteCoinButton() {
  if (!selectedCoin) return
  const isFavorite = getCoinWatchlist().includes(selectedCoin.id)
  $('#favoriteCoinBtn').textContent = isFavorite ? '★ In Watchlist' : '☆ Watchlist'
}

function toggleFavoriteCoin() {
  if (!selectedCoin) return
  let items = getCoinWatchlist()
  if (items.includes(selectedCoin.id)) {
    items = items.filter((id) => id !== selectedCoin.id)
  } else {
    items.unshift(selectedCoin.id)
  }
  localStorage.setItem(COIN_WATCHLIST_KEY, JSON.stringify(items.slice(0, 100)))
  updateFavoriteCoinButton()
}

async function openCoinDetails(coinId) {
  const basic = marketCoins.find((coin) => coin.id === coinId)
  if (!basic) return

  selectedCoin = basic
  selectedChartDays = 1

  $('#detailCoinImage').src = basic.image
  $('#detailCoinImage').alt = `${basic.name} logo`
  $('#detailCoinName').textContent = basic.name
  $('#detailCoinSymbol').textContent = basic.symbol.toUpperCase()
  $('#detailCoinPrice').textContent = `$${token(basic.current_price, basic.current_price < 1 ? 8 : 2)}`

  const change = Number(basic.price_change_percentage_24h || 0)
  $('#detailCoinChange').textContent = `${change >= 0 ? '+' : ''}${token(change, 2)}%`
  $('#detailCoinChange').className = `price-change-pill ${change >= 0 ? 'positive' : 'negative'}`

  $('#detailRank').textContent = basic.market_cap_rank ? `#${basic.market_cap_rank}` : '—'
  $('#detailMarketCap').textContent = formatLargeUsd(basic.market_cap)
  $('#detailVolume').textContent = formatLargeUsd(basic.total_volume)
  $('#detailHigh').textContent = `$${token(basic.high_24h, basic.high_24h < 1 ? 8 : 2)}`
  $('#detailLow').textContent = `$${token(basic.low_24h, basic.low_24h < 1 ? 8 : 2)}`
  $('#detailSupply').textContent = formatSupply(basic.circulating_supply, basic.symbol)
  $('#detailAth').textContent = `$${token(basic.ath, basic.ath < 1 ? 8 : 2)}`
  $('#detailAtl').textContent = `$${token(basic.atl, basic.atl < 1 ? 8 : 2)}`
  $('#coinDetailStatus').textContent = ''

  $('#saveSettingsBtn').addEventListener('click',saveSettingsFromUi)
$('#settingsBiometricBtn').addEventListener('click',async()=>{ try{ await enableDeviceUnlock(); saveSettings({biometricEnabled:true}); loadSettingsUi(); $('#settingsStatus').className='status success'; $('#settingsStatus').textContent='Biometric/device unlock enabled.' }catch(e){ $('#settingsStatus').className='status error'; $('#settingsStatus').textContent=e.message } })
$('#testBiometricBtn').addEventListener('click',async()=>{ try{ await unlockWithDevice(); $('#settingsStatus').className='status success'; $('#settingsStatus').textContent='Biometric authentication successful.' }catch(e){ $('#settingsStatus').className='status error'; $('#settingsStatus').textContent=e.message } })

document.querySelectorAll('.chart-range').forEach((button) => {
    button.classList.toggle('active', Number(button.dataset.days) === 1)
  })

  updateFavoriteCoinButton()
  $('#coinDetailModal').classList.add('open')
  await loadCoinChart(coinId, 1)
}

function chartDateLabel(timestamp, days) {
  const date = new Date(timestamp)
  if (days <= 1) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  if (days <= 30) {
    return date.toLocaleDateString([], { day: 'numeric', month: 'short' })
  }
  return date.toLocaleDateString([], { month: 'short', year: '2-digit' })
}

function renderPriceChart(prices, days) {
  const svg = $('#coinChart')
  const tooltip = $('#chartTooltip')
  const width = 760
  const height = 280
  const padding = { left: 18, right: 18, top: 24, bottom: 30 }

  if (!Array.isArray(prices) || prices.length < 2) {
    svg.innerHTML = '<text x="380" y="140" text-anchor="middle" class="chart-placeholder">Chart data unavailable</text>'
    return
  }

  const values = prices.map((point) => Number(point[1]))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = Math.max(max - min, max * 0.001, 0.00000001)

  const x = (index) => padding.left + index * ((width - padding.left - padding.right) / (prices.length - 1))
  const y = (value) => padding.top + (max - value) * ((height - padding.top - padding.bottom) / range)

  const points = prices.map((point, index) => `${x(index).toFixed(2)},${y(point[1]).toFixed(2)}`).join(' ')
  const areaPoints = `${padding.left},${height-padding.bottom} ${points} ${width-padding.right},${height-padding.bottom}`

  const first = values[0]
  const last = values[values.length - 1]
  const directionClass = last >= first ? 'chart-up' : 'chart-down'

  const guideLines = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const gy = padding.top + ratio * (height - padding.top - padding.bottom)
    const value = max - ratio * range
    return `
      <line x1="${padding.left}" y1="${gy}" x2="${width-padding.right}" y2="${gy}" class="chart-grid-line"/>
      <text x="${width-padding.right-2}" y="${gy-5}" text-anchor="end" class="chart-axis-label">$${token(value, value < 1 ? 6 : 2)}</text>
    `
  }).join('')

  const labelIndexes = [0, Math.floor((prices.length-1)/2), prices.length-1]
  const labels = labelIndexes.map((index) =>
    `<text x="${x(index)}" y="${height-8}" text-anchor="${index === 0 ? 'start' : index === prices.length-1 ? 'end' : 'middle'}" class="chart-axis-label">${chartDateLabel(prices[index][0], days)}</text>`
  ).join('')

  const hitPoints = prices.map((point, index) =>
    `<circle class="chart-hit-point" cx="${x(index)}" cy="${y(point[1])}" r="8" data-index="${index}" />`
  ).join('')

  svg.innerHTML = `
    <defs>
      <linearGradient id="coinChartGradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="currentColor" stop-opacity=".28"/>
        <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${guideLines}
    <polygon points="${areaPoints}" class="chart-area ${directionClass}"/>
    <polyline points="${points}" class="chart-line ${directionClass}"/>
    ${labels}
    ${hitPoints}
  `

  svg.querySelectorAll('.chart-hit-point').forEach((circle) => {
    circle.addEventListener('mouseenter', (event) => {
      const index = Number(event.target.dataset.index)
      const point = prices[index]
      tooltip.style.display = 'block'
      tooltip.innerHTML = `<b>$${token(point[1], point[1] < 1 ? 8 : 2)}</b><span>${new Date(point[0]).toLocaleString()}</span>`
      tooltip.style.left = `${Math.min(88, Math.max(8, x(index) / width * 100))}%`
      tooltip.style.top = `${Math.max(8, y(point[1]) / height * 100 - 5)}%`
    })
    circle.addEventListener('mouseleave', () => {
      tooltip.style.display = 'none'
    })
  })
}

async function loadCoinChart(coinId, days) {
  selectedChartDays = days
  $('#coinChart').innerHTML = '<text x="380" y="140" text-anchor="middle" class="chart-placeholder">Loading chart…</text>'

  try {
    const interval = days <= 1 ? 'hourly' : 'daily'
    const response = await fetch(
      `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}&interval=${interval}`
    )
    if (!response.ok) throw new Error('Chart API temporarily unavailable.')
    const data = await response.json()
    renderPriceChart(data.prices || [], days)
  } catch (error) {
    console.error(error)
    $('#coinChart').innerHTML = `<text x="380" y="140" text-anchor="middle" class="chart-placeholder">${error.message}</text>`
  }
}



const ALERTS_KEY = 'veyra_price_alerts_v1'
const ADDRESS_BOOK_KEY = 'veyra_address_book_v1'
const PIN_KEY = 'veyra_pin_v1'

function savePortfolioSnapshot() {
  const value = balances.trx * prices.trx + balances.usdt * prices.usdt
  const snapshots = JSON.parse(localStorage.getItem('veyra_portfolio_snapshots_v1') || '[]')
  snapshots.push({ time: Date.now(), value })
  localStorage.setItem('veyra_portfolio_snapshots_v1', JSON.stringify(snapshots.slice(-200)))
  portfolioSnapshots = snapshots.slice(-200)
}

function updateAnalytics() {
  const trxValue = balances.trx * prices.trx
  const usdtValue = balances.usdt * prices.usdt
  const total = trxValue + usdtValue
  $('#analyticsPortfolio').textContent = `$${money(total)}`

  const dayAgo = Date.now() - 24 * 60 * 60 * 1000
  const old = portfolioSnapshots.find((item) => item.time >= dayAgo) || portfolioSnapshots[0]
  const change = old ? total - old.value : 0
  $('#analytics24h').textContent = `${change >= 0 ? '+' : ''}$${money(change)}`
  $('#analytics24h').className = change >= 0 ? 'green' : 'red'

  const trxPct = total > 0 ? trxValue / total * 100 : 0
  const usdtPct = total > 0 ? usdtValue / total * 100 : 0
  $('#trxAllocation').style.width = `${trxPct}%`
  $('#usdtAllocation').style.width = `${usdtPct}%`
  $('#trxAllocationLabel').textContent = `${token(trxPct, 1)}%`
  $('#usdtAllocationLabel').textContent = `${token(usdtPct, 1)}%`
}

function renderMovers() {
  const sorted = [...marketCoins].filter((coin) => Number.isFinite(Number(coin.price_change_percentage_24h)))
    .sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h)

  const render = (items) => items.slice(0, 5).map((coin) => `
    <button class="compact-row mover-row" data-coin-id="${coin.id}">
      <span>${coin.symbol.toUpperCase()}</span>
      <b class="${coin.price_change_percentage_24h >= 0 ? 'green' : 'red'}">${token(coin.price_change_percentage_24h, 2)}%</b>
    </button>
  `).join('')

  $('#gainersList').innerHTML = render(sorted)
  $('#losersList').innerHTML = render(sorted.slice(-5).reverse())

  document.querySelectorAll('.mover-row').forEach((button) => {
    button.addEventListener('click', () => openCoinDetails(button.dataset.coinId))
  })
}

function loadAlerts() {
  priceAlerts = JSON.parse(localStorage.getItem(ALERTS_KEY) || '[]')
  if (!priceAlerts.length) {
const alertsList = $('#alertsList');

console.log("alertsList =", alertsList);

if (alertsList) {
  alertsList.innerHTML = '<div class="muted">No alerts yet.</div>';
}
    return
  }

  $('#alertsList').innerHTML = priceAlerts.map((alert, index) => `
    <div class="compact-row">
      <span>${alert.symbol} ${alert.direction} $${alert.price}</span>
      <button class="mini-delete" data-alert-index="${index}">×</button>
    </div>
  `).join('')

  document.querySelectorAll('.mini-delete').forEach((button) => {
    button.addEventListener('click', () => {
      priceAlerts.splice(Number(button.dataset.alertIndex), 1)
      localStorage.setItem(ALERTS_KEY, JSON.stringify(priceAlerts))
      loadAlerts()
    })
  })
}

function checkPriceAlerts() {
  priceAlerts.forEach((alert) => {
    const coin = marketCoins.find((item) => item.id === alert.coinId)
    if (!coin || alert.triggered) return
    const hit = alert.direction === 'above'
      ? coin.current_price >= alert.price
      : coin.current_price <= alert.price

    if (hit) {
      alert.triggered = true
      setStatus(`Price alert: ${alert.symbol} is ${alert.direction} $${alert.price}`)
    }
  })
  localStorage.setItem(ALERTS_KEY, JSON.stringify(priceAlerts))
}

function openAlertModal() {
  $('#alertCoin').innerHTML = marketCoins.map((coin) =>
    `<option value="${coin.id}">${coin.name} (${coin.symbol.toUpperCase()})</option>`
  ).join('')
  $('#alertModal').classList.add('open')
}

function saveAlert() {
  const coin = marketCoins.find((item) => item.id === $('#alertCoin').value)
  const price = Number($('#alertPrice').value)
  if (!coin || !Number.isFinite(price) || price <= 0) return
  priceAlerts.push({
    coinId: coin.id,
    symbol: coin.symbol.toUpperCase(),
    direction: $('#alertDirection').value,
    price,
    triggered: false
  })
  localStorage.setItem(ALERTS_KEY, JSON.stringify(priceAlerts))
  $('#alertModal').classList.remove('open')
  $('#alertPrice').value = ''
  loadAlerts()
}

function getAddressBookPanel() {
  return JSON.parse(localStorage.getItem(ADDRESS_BOOK_KEY) || '[]')
}

function renderAddressBookPanel() {
console.log("renderAddressBookPanel()");
console.log($('#addressBookList'));
console.log(document.body.innerHTML.includes("addressBookList"));
  const entries = getAddressBookPanel()
  if (!entries.length) {
    const list = $('#addressBookList');

console.log("list =", list);

if (list) {
  list.innerHTML = '<div class="muted">No saved contacts.</div>';
}
    return
  }

  $('#addressBookList').innerHTML = entries.map((entry, index) => `
    <div class="compact-row">
      <div><b>${entry.name}</b><div class="muted address-mini">${entry.address}</div></div>
      <div class="toolbar"><button class="btn secondary use-contact" data-index="${index}">Use</button><button class="mini-delete delete-contact" data-index="${index}">×</button></div>
    </div>
  `).join('')

  document.querySelectorAll('.use-contact').forEach((button) => {
    button.addEventListener('click', () => {
      const entry = entries[Number(button.dataset.index)]
      $('#recipient').value = entry.address
      openTab('send')
    })
  })

  document.querySelectorAll('.delete-contact').forEach((button) => {
    button.addEventListener('click', () => {
      entries.splice(Number(button.dataset.index), 1)
      localStorage.setItem(ADDRESS_BOOK_KEY, JSON.stringify(entries))
      renderAddressBookPanel()
    })
  })
}

function saveAddressBookPanel() {
  const name = $('#contactName').value.trim()
  const address = $('#contactAddress').value.trim()
  if (!name) {
    $('#contactError').textContent = 'Enter a name.'
    return
  }
  if (!tronWeb.isAddress(address)) {
    $('#contactError').textContent = 'Enter a valid TRON address.'
    return
  }
  const entries = getAddressBookPanel()
  entries.push({ name, address })
  localStorage.setItem(ADDRESS_BOOK_KEY, JSON.stringify(entries.slice(-200)))
  $('#contactModal').classList.remove('open')
  $('#contactName').value = ''
  $('#contactAddress').value = ''
  renderAddressBookPanel()
}

async function loadTransactionHistoryPanel() {
  const target = $('#historyList')
  if (!wallet) {
    target.innerHTML = '<div class="muted">Connect a wallet first.</div>'
    return
  }

  target.innerHTML = '<div class="muted">Loading TRX and USDT history…</div>'
  try {
    const headers = TRON_API_KEY ? { 'TRON-PRO-API-KEY': TRON_API_KEY } : {}
    const base = `${FULL_HOST}/v1/accounts/${wallet.address}`
    const [nativeRes, trc20Res] = await Promise.all([
      fetch(`${base}/transactions?only_confirmed=true&limit=30&order_by=block_timestamp,desc`, { headers }),
      fetch(`${base}/transactions/trc20?only_confirmed=true&limit=30&order_by=block_timestamp,desc&contract_address=${USDT_CONTRACT}`, { headers })
    ])
    if (!nativeRes.ok) throw new Error(`TRX history HTTP ${nativeRes.status}`)
    if (!trc20Res.ok) throw new Error(`USDT history HTTP ${trc20Res.status}`)
    const native = (await nativeRes.json()).data || []
    const trc20 = (await trc20Res.json()).data || []
    const rows = []

    native.forEach((tx) => {
      const contract = tx.raw_data?.contract?.[0]
      const value = contract?.parameter?.value || {}
      if (contract?.type !== 'TransferContract' || value.amount == null) return
      rows.push({
        time: Number(tx.block_timestamp || 0), hash: tx.txID, asset: 'TRX',
        amount: Number(value.amount) / 1e6,
        from: normalizeTronAddress(value.owner_address),
        to: normalizeTronAddress(value.to_address),
        success: tx.ret?.[0]?.contractRet === 'SUCCESS'
      })
    })

    trc20.forEach((tx) => rows.push({
      time: Number(tx.block_timestamp || 0), hash: tx.transaction_id,
      asset: tx.token_info?.symbol || 'USDT',
      amount: Number(tx.value || 0) / (10 ** Number(tx.token_info?.decimals || 6)),
      from: normalizeTronAddress(tx.from), to: normalizeTronAddress(tx.to),
      success: true
    }))

    rows.sort((a, b) => b.time - a.time)
    $('#analyticsTxCount').textContent = rows.length
    target.innerHTML = rows.length ? rows.slice(0, 40).map((row) => {
      const sent = row.from === wallet.address
      const direction = sent ? 'Sent' : 'Received'
      const counterparty = sent ? row.to : row.from
      return `<a class="transaction-row" target="_blank" rel="noreferrer" href="https://tronscan.org/#/transaction/${safeText(row.hash)}">
        <div class="tx-icon ${sent ? 'sent' : 'received'}">${sent ? '↑' : '↓'}</div>
        <div class="tx-main"><b>${direction} ${token(row.amount, 6)} ${safeText(row.asset)}</b><span>${new Date(row.time).toLocaleString()}</span><small>${sent ? 'To' : 'From'} ${safeText(counterparty)}</small></div>
        <div class="tx-status ${row.success ? 'success' : 'failed'}">${row.success ? 'Confirmed' : 'Failed'} ↗</div>
      </a>`
    }).join('') : '<div class="muted">No confirmed TRX or USDT transactions found.</div>'
  } catch (error) {
    target.innerHTML = `<div class="error">${safeText(error.message)}</div>`
  }
}

async function getSwapQuote() {
  const from = $('#swapFrom').value
  const to = $('#swapTo').value
  const amount = Number($('#swapAmount').value)

  $('#swapAuthorizationResult').innerHTML = ''

  if (from === to) {
    $('#swapQuote').textContent = 'Choose two different assets.'
    $('#swapReviewCard').style.display = 'none'
    return
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    $('#swapQuote').textContent = 'Enter a valid amount.'
    $('#swapReviewCard').style.display = 'none'
    return
  }

  let grossOutput = 0
  if (from === 'TRX' && to === 'USDT') {
    grossOutput = amount * prices.trx
  } else if (from === 'USDT' && to === 'TRX') {
    grossOutput = amount / Math.max(prices.trx, 0.0000001)
  }

  const liquidityFeeRate = 0.003
  const priceImpactRate = 0.0008
  const slippageRate = 0.005
  const netOutput = grossOutput * (1 - liquidityFeeRate - priceImpactRate)
  const minimumReceived = netOutput * (1 - slippageRate)

  const rate = from === 'TRX'
    ? prices.trx
    : 1 / Math.max(prices.trx, 0.0000001)

  let estimatedNetworkFee = 0
  try {
    const txLike = {
      asset: from === 'USDT' ? 'USDT' : 'TRX',
      recipient: wallet?.address || 'TXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      amount
    }

    if (wallet?.address && tronWeb.isAddress(wallet.address)) {
      const estimate = await estimateTransactionFee(txLike)
      estimatedNetworkFee = estimate.totalFeeTrx
    } else {
      estimatedNetworkFee = from === 'USDT' ? 13.5 : 1.2
    }
  } catch (error) {
    console.warn('Swap fee estimate unavailable:', error)
    estimatedNetworkFee = from === 'USDT' ? 13.5 : 1.2
  }

  $('#swapQuote').innerHTML = `
    <b>${token(amount, 6)} ${from}</b>
    <span>≈ ${token(netOutput, 6)} ${to}</span>
    <small>Live market preview · estimated values</small>
  `

  $('#swapYouPay').textContent = `${token(amount, 6)} ${from}`
  $('#swapYouReceive').textContent = `${token(netOutput, 6)} ${to}`
  $('#swapRate').textContent = `1 ${from} = ${token(rate, 6)} ${to}`
  $('#swapMinimum').textContent = `${token(minimumReceived, 6)} ${to}`
  $('#swapLiquidityFee').textContent = '0.30%'
  $('#swapPriceImpact').textContent = '≈ 0.08%'
  $('#swapNetworkFee').textContent = `≈ ${token(estimatedNetworkFee, 6)} TRX`
  $('#swapRoute').textContent = `${from} → ${to}`
  $('#swapReviewCard').style.display = ''
}

async function loadNews() {
  $('#newsList').innerHTML = '<div class="muted">Loading news…</div>'
  try {
    const response = await fetch('https://api.coingecko.com/api/v3/search/trending')
    if (!response.ok) throw new Error('News/trending feed unavailable.')
    const data = await response.json()
    const items = (data.coins || []).slice(0, 8)
    $('#newsList').innerHTML = items.map(({ item }) => `
      <button class="compact-row news-row" data-coin-id="${item.id}">
        <div><b>${item.name}</b><div class="muted">Trending rank #${item.score + 1}</div></div>
        <span>${item.symbol}</span>
      </button>
    `).join('')
    document.querySelectorAll('.news-row').forEach((button) => {
      button.addEventListener('click', () => {
        const match = marketCoins.find((coin) => coin.id === button.dataset.coinId)
        if (match) openCoinDetails(match.id)
      })
    })
  } catch (error) {
    $('#newsList').innerHTML = `<div class="error">${error.message}</div>`
  }
}

function setupPinLock() {
  const stored = localStorage.getItem(PIN_KEY)
  if (!stored) {
    const entered = prompt('Set a 4–6 digit Veyra app PIN (Cancel to skip):')
    if (entered && /^\d{4,6}$/.test(entered)) {
      localStorage.setItem(PIN_KEY, btoa(entered))
    }
  }
}

function lockAppPanel() {
  const stored = localStorage.getItem(PIN_KEY)
  if (!stored) {
    setupPinLock()
    return
  }
  $('#pinInput').value = ''
  $('#pinError').textContent = ''
  $('#pinModal').classList.add('open')
}

function unlockAppPanelPanel() {
  const stored = localStorage.getItem(PIN_KEY)
  if (btoa($('#pinInput').value) === stored) {
    $('#pinModal').classList.remove('open')
    $('#pinError').textContent = ''
  } else {
    $('#pinError').textContent = 'Incorrect PIN.'
  }
}


async function loadMarket() {
console.log("marketList =", $('#marketList'));
console.log("app length =", document.getElementById('app').innerHTML.length);
// debugger;
  $('#marketList').innerHTML = '<div class="muted">Loading market…</div>'

  try {
    const response = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=25&page=1&sparkline=false&price_change_percentage=24h')
    if (!response.ok) throw new Error('Market API is temporarily unavailable.')

    marketCoins = await response.json()
    prices.trx = marketCoins.find((coin) => coin.symbol === 'trx')?.current_price || 0
    prices.usdt = marketCoins.find((coin) => coin.symbol === 'usdt')?.current_price || 1

    renderMarket()
    renderMovers()
    checkPriceAlerts()
    updatePortfolio()
  } catch (error) {
    console.error(error)
    $('#marketList').innerHTML = `<div class="error">${error.message}</div>`
  }
}


function refreshRecentAddressList() {
  const all = [...readJson(STORAGE.recent, []), ...readJson(STORAGE.contacts, []).map(x => x.address)]
 const recentAddressList = $('#recentAddressList');

if (recentAddressList) {
  recentAddressList.innerHTML =
    [...new Set(all)]
      .slice(0, 30)
      .map(a => `<option value="${a}"></option>`)
      .join('');
}
}
function addRecentAddress(address) {
  if (!address) return
  const items = readJson(STORAGE.recent, []).filter(x => x !== address)
  items.unshift(address); writeJson(STORAGE.recent, items.slice(0,20)); refreshRecentAddressList()
}
function renderV4AddressBook() {
  const items = readJson(STORAGE.contacts, [])
  $('#addressBookList').innerHTML = items.length ? items.map((c,i)=>`<div class="address-card"><div><b>${safeText(c.name)}</b><span>${safeText(c.address)}</span></div><div class="toolbar"><button class="btn secondary compact use-contact" data-i="${i}">Use</button><button class="btn danger compact del-contact" data-i="${i}">Delete</button></div></div>`).join('') : '<div class="muted">No saved addresses.</div>'
  document.querySelectorAll('.use-contact').forEach(b=>b.onclick=()=>{ const c=items[Number(b.dataset.i)]; $('#recipient').value=c.address; $('#addressBookModal').classList.remove('open'); openTab('send') })
  document.querySelectorAll('.del-contact').forEach(b=>b.onclick=()=>{ items.splice(Number(b.dataset.i),1); writeJson(STORAGE.contacts,items); renderV4AddressBook(); refreshRecentAddressList() })
}
async function saveCurrentWallet() {
  if (!wallet) throw new Error('Connect a wallet first.')
  const name=$('#saveWalletName').value.trim() || wallet.name || 'My Wallet'
  const list=readJson(STORAGE.wallets, [])
  const entry={id:crypto.randomUUID(),name,address:wallet.address,type:wallet.type,createdAt:Date.now()}
  if (wallet.type==='signer') {
    const pin=$('#saveWalletPin').value
    if (!/^\d{4,12}$/.test(pin)) throw new Error('Enter a 4–12 digit PIN to encrypt the private key.')
    if (!activeWalletSecrets.privateKey) throw new Error('Wallet is locked. Re-open it before saving.')
    entry.encryptedPrivateKey=await encryptText(activeWalletSecrets.privateKey,pin)
    entry.derivationPath=activeWalletSecrets.derivationPath || wallet.derivationPath || 'Private-key import'
    if (activeWalletSecrets.mnemonic) {
      entry.encryptedMnemonic=await encryptText(activeWalletSecrets.mnemonic,pin)
    }
  }
  const filtered=list.filter(x=>x.address!==entry.address); filtered.unshift(entry); writeJson(STORAGE.wallets,filtered); renderWalletList(); $('#saveWalletPin').value=''; $('#walletManagerStatus').textContent='Wallet saved locally.'
}
function renderWalletList() {
  const list=readJson(STORAGE.wallets, [])
  $('#walletList').innerHTML=list.length?list.map((w,i)=>`<div class="wallet-card"><div><b>${safeText(w.name)}</b><span>${safeText(w.address)}</span><small>${w.type==='watch'?'Watch-only':'Encrypted signer'}</small></div><div class="toolbar"><button class="btn secondary compact open-wallet" data-i="${i}">Open</button><button class="btn danger compact delete-wallet" data-i="${i}">Delete</button></div></div>`).join(''):'<div class="muted">No saved wallets.</div>'
  document.querySelectorAll('.open-wallet').forEach(b=>b.onclick=async()=>{ const w=list[Number(b.dataset.i)]; try { if(w.type==='watch') connectWatchWallet(w.address,w.name); else { const pin=prompt('Enter wallet PIN'); if(!pin)return; const restoredPrivateKey=await decryptText(w.encryptedPrivateKey,pin); connectSignerWallet(restoredPrivateKey); wallet.name=w.name; let restoredMnemonic=null; if(w.encryptedMnemonic) restoredMnemonic=await decryptText(w.encryptedMnemonic,pin); setActiveSecrets({mnemonic:restoredMnemonic,privateKey:restoredPrivateKey,derivationPath:w.derivationPath||'Private-key import'}); wallet.mnemonic=restoredMnemonic; wallet.derivationPath=w.derivationPath } $('#walletsModal').classList.remove('open'); setStatus(`${w.name} opened.`) } catch(e){ $('#walletManagerStatus').textContent='Could not open wallet: '+e.message; $('#walletManagerStatus').className='status error' } })
  document.querySelectorAll('.delete-wallet').forEach(b=>b.onclick=()=>{ list.splice(Number(b.dataset.i),1); writeJson(STORAGE.wallets,list); renderWalletList() })
}
async function loadTransactionHistory() {
  const target = $('#historyModalList')
  if (!wallet) { target.innerHTML='<div class="muted">Connect a wallet first.</div>'; return }
  target.innerHTML='<div class="muted">Loading history…</div>'
  try {
    const h=TRON_API_KEY?{'TRON-PRO-API-KEY':TRON_API_KEY}:{}
    const [nativeRes,trcRes]=await Promise.all([
      fetchWithTimeout(`${FULL_HOST}/v1/accounts/${wallet.address}/transactions?only_confirmed=true&limit=20`,{headers:h}),
      fetchWithTimeout(`${FULL_HOST}/v1/accounts/${wallet.address}/transactions/trc20?only_confirmed=true&limit=20&contract_address=${USDT_CONTRACT}`,{headers:h})
    ])
    const native=(await nativeRes.json()).data||[]; const trc=(await trcRes.json()).data||[]
    const rows=[]
    native.forEach(t=>{ const c=t.raw_data?.contract?.[0]?.parameter?.value||{}; if(c.amount){ rows.push({time:t.block_timestamp,hash:t.txID,asset:'TRX',amount:Number(c.amount)/1e6,to:c.to_address,from:c.owner_address}) } })
    trc.forEach(t=>rows.push({time:t.block_timestamp,hash:t.transaction_id,asset:t.token_info?.symbol||'TRC20',amount:Number(t.value)/(10**Number(t.token_info?.decimals||6)),to:t.to,from:t.from}))
    rows.sort((a,b)=>b.time-a.time)
    target.innerHTML=rows.length?rows.slice(0,30).map(r=>`<div class="history-card"><div><b>${r.from===wallet.address?'Sent':'Received'} ${token(r.amount,6)} ${safeText(r.asset)}</b><span>${new Date(r.time).toLocaleString()}</span><small>${safeText(r.hash)}</small></div><a target="_blank" rel="noreferrer" href="https://tronscan.org/#/transaction/${r.hash}">Tronscan</a></div>`).join(''):'<div class="muted">No recent transactions.</div>'
  } catch(e){ target.innerHTML=`<div class="error">${safeText(e.message)}</div>` }
}
const DEFAULT_SETTINGS = { currency: 'USD', theme: 'dark', language: 'en', autoLockMs: 300000, biometricEnabled: false }
function getSettings(){ return { ...DEFAULT_SETTINGS, ...readJson(STORAGE.settings, {}) } }
function saveSettings(settings){ writeJson(STORAGE.settings, { ...getSettings(), ...settings }) }
function loadSettingsUi(){ const settings=getSettings(); $('#settingCurrency').value=settings.currency; $('#settingTheme').value=settings.theme; $('#settingLanguage').value=settings.language; $('#settingAutoLock').value=String(settings.autoLockMs); $('#settingsBiometricBtn').textContent=settings.biometricEnabled?'Enabled':'Enable' }
async function checkBiometricAvailability(){
  const el=$('#biometricAvailability')
  try {
    if(!Capacitor.isNativePlatform()) throw new Error('Install the Android APK to use biometric unlock.')
    const result=await NativeBiometric.isAvailable()
    el.textContent=result.message
    return Boolean(result.available)
  } catch(e){ el.textContent=e.message||'Biometric check failed.'; return false }
}
async function saveSettingsFromUi(){ const settings={currency:$('#settingCurrency').value,theme:$('#settingTheme').value,language:$('#settingLanguage').value,autoLockMs:Number($('#settingAutoLock').value)}; saveSettings(settings); applyTheme(settings.theme); resetAutoLockTimer(); $('#settingsStatus').className='status success'; $('#settingsStatus').textContent='Settings saved.'; renderBalances() }
function applyTheme(theme){ document.body.classList.toggle('light-theme',theme==='light'); localStorage.setItem(STORAGE.theme,theme) }
async function setPinLock(){ const pin=normalizePin($('#lockPin').value); if(!/^\d{4,12}$/.test(pin)) throw new Error('Use a 4–12 digit PIN.'); localStorage.setItem(STORAGE.pinHash,await sha256Text(pin)); clearPinFailures(); $('#lockPin').value=''; $('#lockStatus').className='status success'; $('#lockStatus').textContent='PIN lock enabled securely.' }
function lockApp(){ if(!localStorage.getItem(STORAGE.pinHash)&&!getSettings().biometricEnabled){ $('#lockModal').classList.add('open'); return } $('#lockScreen').style.display='grid'; $('#unlockPin').value=''; $('#unlockError').textContent=''; setTimeout(()=>$('#unlockPin')?.focus(),100) }
async function enableDeviceUnlock(){
  if(!Capacitor.isNativePlatform()) throw new Error('Biometric unlock works only in the installed Android app.')
  const availability=await NativeBiometric.isAvailable()
  if(!availability.available) throw new Error(availability.message)
  await NativeBiometric.authenticate({title:'Enable biometric unlock',subtitle:'Confirm your identity for Veyra Wallet'})
  saveSettings({biometricEnabled:true})
  localStorage.removeItem(STORAGE.deviceCredential)
  $('#lockStatus').textContent='Native biometric unlock enabled.'
}
async function unlockWithDevice(purpose='Unlock Veyra Wallet'){
  if(!getSettings().biometricEnabled) throw new Error('Biometric unlock is not enabled.')
  const result=await NativeBiometric.authenticate({title:purpose,subtitle:'Use fingerprint, face, or device credential'})
  if(result?.verified){ $('#lockScreen').style.display='none'; $('#unlockError').textContent=''; resetAutoLockTimer(); return true }
  throw new Error('Biometric authentication was not completed.')
}
let scannerStream=null, scannerTimer=null
async function startScanner(){ $('#scannerModal').classList.add('open'); if(!('BarcodeDetector' in window)){ $('#scannerStatus').textContent='QR scanning is not supported by this Chrome version. Use Copy/Paste instead.'; return } scannerStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}); $('#scannerVideo').srcObject=scannerStream; const detector=new BarcodeDetector({formats:['qr_code']}); scannerTimer=setInterval(async()=>{ try{ const codes=await detector.detect($('#scannerVideo')); if(codes[0]?.rawValue){ const value=codes[0].rawValue.replace(/^tron:/i,'').trim(); if(tronWeb.isAddress(value)){ $('#recipient').value=value; stopScanner(); $('#scannerModal').classList.remove('open'); setStatus('QR address scanned.') } } }catch{} },500) }
function stopScanner(){ if(scannerTimer)clearInterval(scannerTimer); scannerTimer=null; if(scannerStream)scannerStream.getTracks().forEach(t=>t.stop()); scannerStream=null }

function openTab(name) {
  const panels = {
    send: '#sendPanel',
    receive: '#receivePanel',
    swap: '#swapPanel',
    history: '#historyPanel',
    addressBook: '#addressBookPanel'
  }

  Object.entries(panels).forEach(([key, selector]) => {
    showElement(selector, key === name ? '' : 'none')
  })

  document.querySelectorAll('.tab').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === name)
  })

  if (name === 'history') loadTransactionHistoryPanel()
  if (name === 'addressBook') renderAddressBookPanel()
}
console.log("Before binding events");
console.log(document.body.innerHTML.includes("secretDone"));
console.log(document.body.innerHTML.includes("createBtn"));
const createBtn = $('#createBtn');

console.log("createBtn =", createBtn);
console.log("secretDone =", $('#secretDone'))
console.log("importBtn =", $('#importBtn'))
console.log("cancelImport =", $('#cancelImport'))
console.log("doImport =", $('#doImport'))
if (createBtn) {
  createBtn.addEventListener('click', () => {
  $('#walletEngineError').textContent = ''
  switchEngineTab('create')
  $('#walletEngineModal').classList.add('open')
})
}
const secretDone = $('#secretDone');

if (secretDone) {
    secretDone.addEventListener('click', () => {
        $('#secretModal').classList.remove('open');
    });
}

const importBtn = $('#importBtn');

if (importBtn) {
    importBtn.addEventListener('click', () => {
        $('#walletEngineError').textContent = '';
        switchEngineTab('restore');
        $('#walletEngineModal').classList.add('open');
    });
}
     
const cancelImport = $('#cancelImport');

if (cancelImport) {
    cancelImport.addEventListener('click', () => $('#importModal').classList.remove('open'));
}

const doImport = $('#doImport');

if (doImport) {
    doImport.addEventListener('click', () => {
        try {
    const privateKey = $('#privateKeyInput').value.trim().replace(/^0x/, '')
    if (!/^[0-9a-fA-F]{64}$/.test(privateKey)) {
      throw new Error('Private key must contain 64 hexadecimal characters.')
    }

    connectSignerWallet(privateKey)
    $('#privateKeyInput').value = ''
    $('#importModal').classList.remove('open')
    setStatus('Wallet imported.')
  } catch (error) {
    $('#importError').textContent = error.message;
}
    });
}

const watchBtn = $('#watchBtn');

if (watchBtn) {
    watchBtn.addEventListener('click', () => {
        $('#watchError').textContent = '';
        $('#watchModal').classList.add('open');
    });
}

const cancelWatch = $('#cancelWatch');

if (cancelWatch) {
    cancelWatch.addEventListener('click', () => {
        $('#watchModal').classList.remove('open');
    });
}

const doWatch = $('#doWatch');

if (doWatch) 
    doWatch.addEventListener('click', () => {
  try {
    const address = $('#watchAddress').value.trim()
    const name = $('#watchName').value.trim()

    if (!tronWeb.isAddress(address)) {
      throw new Error('Enter a valid TRON address starting with T.')
    }

    connectWatchWallet(address, name)
    $('#watchAddress').value = ''
    $('#watchName').value = ''
    $('#watchModal').classList.remove('open')
    setStatus('Watch-only wallet connected.')
  } catch (error) {
    $('#watchError').textContent = error.message
  }
})


const BUY_PROVIDER_URLS = {
  moonpay: 'https://www.moonpay.com/buy',
  transak: 'https://transak.com/',
  ramp: 'https://rampnetwork.com/buy-crypto',
  binance: 'https://www.binance.com/en-IN'
}

function openBuyProvider(provider) {
  const asset = $('#buyAsset').value
  const baseUrl = BUY_PROVIDER_URLS[provider]

  if (!baseUrl) {
    $('#buyStatus').textContent = 'Unknown provider.'
    $('#buyStatus').className = 'status error'
    return
  }

  $('#buyStatus').textContent = `Opening ${provider} for ${asset}. Confirm asset and receiving address on the provider page.`
  $('#buyStatus').className = 'status'

  const opened = window.open(baseUrl, '_blank', 'noopener,noreferrer')
  if (!opened) {
    $('#buyStatus').textContent = 'Browser blocked the new tab. Allow pop-ups and try again.'
    $('#buyStatus').className = 'status error'
  }
}

const buyBtn = $('#buyBtn');

if (buyBtn) {
    buyBtn.addEventListener('click', () => {
        $('#buyStatus').textContent = '';
        $('#buyStatus').className = 'status';
        $('#buyModal').classList.add('open');
    });
}

const cancelBuy = $('#cancelBuy');

if (cancelBuy) {
    cancelBuy.addEventListener('click', () => {
        $('#buyModal').classList.remove('open');
    });
}

document.querySelectorAll('.provider-card').forEach((button) => {
  button.addEventListener('click', () => openBuyProvider(button.dataset.provider))
})

const refreshBtn = $('#refreshBtn');

if (refreshBtn) {
    refreshBtn.addEventListener('click', refreshBalances);
}
const refreshResourcesBtn = $('#refreshResourcesBtn');

if (refreshResourcesBtn) {
    refreshResourcesBtn.addEventListener('click', refreshResources);
}

const lockBtn = $('#lockBtn');

if (lockBtn) {
    lockBtn.addEventListener('click', disconnectWallet);
}

const copyBtn = $('#copyBtn');

if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
        if (!wallet) return;
        await navigator.clipboard.writeText(wallet.address);
        setStatus('Address copied.');
    });
}
const reviewBtn = $('#reviewBtn');

if (reviewBtn) 
    reviewBtn.addEventListener('click', () => {
  const reviewBtn = $('#reviewBtn');

  try {
  console.log("Review button clicked");
    pendingTx = validateSend();
console.log("pendingTx =", pendingTx);
console.log("After validateSend");   
console.log("rAsset =", $('#rAsset'));
console.log("rAmount =", $('#rAmount'));
console.log("rRecipient =", $('#rRecipient'));
console.log("summarySend =", $('#summarySend'));
console.log("summaryReceive =", $('#summaryReceive'));
console.log("summaryTotal =", $('#summaryTotal'));
console.log("summaryFee =", $('#summaryFee'));
console.log("confirmStatus =", $('#confirmStatus'));

console.log("rAsset", $('#rAsset'));
console.log("rAmount", $('#rAmount'));
console.log("rRecipient", $('#rRecipient'));
console.log("summarySend", $('#summarySend'));
console.log("summaryReceive", $('#summaryReceive'));
console.log("summaryFee", $('#summaryFee'));
console.log("summaryTotal", $('#summaryTotal'));
console.log("confirmStatus", $('#confirmStatus'));

$('#summaryFee').textContent = "Calculating...";
console.log("7");

$('#confirmStatus').className = "status";
console.log("8");

    if (wallet?.type === 'watch') {
      $('#signatureStatus').textContent = 'Signature Required'
      $('#signatureStatus').className = 'signature-status required'
      $('#checkSignature').textContent = '⏳ Signature '
      $('#checkSignature').className = 'check-required'
    } else {
      $('#signatureStatus').textContent = 'Signing Key Available'
      $('#signatureStatus').className = 'signature-status available'
      $('#checkSignature').textContent = '✅ Ready to Sign'
      $('#checkSignature').className = ''
    }

     showFeeEstimate(pendingTx)

    $('#confirmSend').textContent = 'Confirm Send';
console.log("9");

$('#confirmSend').disabled = false;
console.log("10");

$('#confirmStatus').textContent = '';
console.log("11");

$('#reviewModal').classList.add('open');
console.log("12");
} catch (error) {
  console.error(error);
  console.error(error.stack);
  setStatus(error.message, true);
}
});
const confirmSend = $('#confirmSend');
console.log("confirmSend =", $('#confirmSend'));
console.log("confirmStatus =", $('#confirmStatus'));
console.log("reviewModal =", $('#reviewModal'));
if (confirmSend) 

confirmSend.addEventListener('click', async () => {

  // =========================
  // WATCH ONLY WALLET
  // =========================
  if (wallet?.type === 'watch') {

    showTransaction("Preparing Transaction");

    setProgress(14, "Connecting to TRON Mainnet...");
    await sleep(500);

    const account = await tronWeb.trx.getAccount(wallet.address);

    setProgress(39, "Fetching Account Resources...");
    await sleep(600);

    const resources =
      await tronWeb.trx.getAccountResources(wallet.address);

    const balance = (account.balance || 0) / 1000000;

    const availableEnergy =
      (resources.EnergyLimit || 0) -
      (resources.EnergyUsed || 0);

    const availableBandwidth =
      (resources.freeNetLimit || 0) -
      (resources.freeNetUsed || 0);

    setProgress(68, "Calculating Network Resources...");
    await sleep(600);

    setProgress(96, "Preparing Transaction...");
    await sleep(600);

    setProgress(100, "Ready to Broadcast");
    await sleep(500);

    hideTransaction();

    await showWatchProcessingPopup({
      balance,
      availableEnergy,
      availableBandwidth,
      wallet,
      pendingTx
    });

    return;
  }

  // =========================
  // SIGNER WALLET
  // =========================

  try {

    if (getSettings().biometricEnabled) {
      await unlockWithDevice("Confirm transaction");
    }

    await sendPendingTransaction();

  } catch (e) {

    $('#confirmStatus').className = 'status error';
    $('#confirmStatus').textContent =
      e.message || "Authentication cancelled.";

  }

});
const sendTabBtn = $('#sendTabBtn');

if (sendTabBtn) {
    sendTabBtn.addEventListener('click', () => {
        openTab('send');

        if (wallet?.type === 'watch') {
            setStatus('Watch-only mode: you can prepare and review a transfer, but it cannot be signed.', true);
        }
    });
}
const receiveTabBtn = $('#receiveTabBtn');

if (receiveTabBtn) {
    receiveTabBtn.addEventListener('click', () => {
        openTab('receive');
    });
}
document.querySelectorAll('.tab').forEach((button) => button.addEventListener('click', () => openTab(button.dataset.tab)))


const walletsBtn = $('#walletsBtn');

if (walletsBtn) {
    walletsBtn.addEventListener('click', () => {
        renderWalletList();
        $('#walletsModal').classList.add('open');
    });
}
const historyBtn = $('#historyBtn');

if (historyBtn) {
    historyBtn.addEventListener('click', () => {
        $('#historyModal').classList.add('open');
    });
}
const addressBookBtn = $('#addressBookBtn');

if (addressBookBtn) {
    addressBookBtn.addEventListener('click', () => {
        renderV4AddressBook();
        $('#addressBookModal').classList.add('open');
    });
}
const settingsBtn = $('#settingsBtn');
if (settingsBtn) {
  settingsBtn.addEventListener('click', () => {
    loadSettingsUi();
    $('#settingsModal').classList.add('open');
  });
}

const appLockBtn = $('#appLockBtn');
if (appLockBtn) {
  appLockBtn.addEventListener('click', lockApp);
}

const saveCurrentWalletBtn = $('#saveCurrentWalletBtn');
if (saveCurrentWalletBtn) {
  saveCurrentWalletBtn.addEventListener('click', async () => {
    try {
      await saveCurrentWallet();
    } catch (e) {
      console.error(e);
    }
  });
}

const addContactBtn = $('#addContactBtn');
if (addContactBtn) {
  addContactBtn.addEventListener('click', () => {
    try {
      const name = $('#contactName').value.trim();
      // 👈 iske baad jo tumhara original code tha, wahi rehne dena.
    } catch (e) {
      console.error(e);
    }
  });
}

const historyRefreshBtn = $('#historyRefreshBtn');
if (historyRefreshBtn) {
  historyRefreshBtn.addEventListener('click', loadTransactionHistory);
}

const enablePinBtn = $('#enablePinBtn');
if (enablePinBtn) {
  enablePinBtn.addEventListener('click', async () => {
    try {
      await setPinLock();
    } catch (e) {
      console.error(e);
    }
  });
}

const enableDeviceBtn = $('#enableDeviceBtn');
if (enableDeviceBtn) {
  enableDeviceBtn.addEventListener('click', async () => {
    try {
      await enableDeviceSecurity();
    } catch (e) {
      console.error(e);
    }
  });
}
async function verifyAndUnlockPin(){
  const blockedMs = remainingPinBlockMs()
  if (blockedMs > 0) { $('#unlockError').textContent = `Too many attempts. Try again in ${Math.ceil(blockedMs/1000)} seconds.`; return }
  const pin = normalizePin($('#unlockPin').value)
  if (!/^\d{4,12}$/.test(pin)) { $('#unlockError').textContent='Enter your 4–12 digit PIN.'; return }
  const hash = await sha256Text(pin)
  if (hash === localStorage.getItem(STORAGE.pinHash)) { clearPinFailures(); $('#unlockPin').value=''; $('#unlockError').textContent=''; $('#lockScreen').style.display='none'; resetAutoLockTimer() }
  else { const blockedUntil=registerPinFailure(); $('#unlockPin').value=''; $('#unlockError').textContent=blockedUntil?'Too many attempts. Locked for 30 seconds.':'Incorrect PIN.' }
}
const unlockPinBtn = $('#unlockPinBtn');

if (unlockPinBtn) {
  unlockPinBtn.addEventListener('click', verifyAndUnlockPin);
}
const unlockPin = $('#unlockPin');

if (unlockPin) {
  unlockPin.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      verifyAndUnlockPin();
    }
  });
}
const unlockDeviceBtn = $('#unlockDeviceBtn');

if (unlockDeviceBtn) {
  unlockDeviceBtn.addEventListener('click', async () => {
    try {
      await unlockWithDevice();
    } catch (e) {
      console.error(e);
    }
  });
}
const scanQrBtn = $('#scanQrBtn');

if (scanQrBtn) {
  scanQrBtn.addEventListener('click', () => {
    startScanner().catch((e) => {
      console.error(e);
    });
  });
}
document.querySelectorAll('[data-close]').forEach((b) => {
  b.addEventListener('click', () => {
    const modal = b.closest('.modal');
    if (modal) {
      modal.classList.remove('open');
    }
  });
});


const saveSettingsBtn = $('#saveSettingsBtn');

if (saveSettingsBtn) {
  saveSettingsBtn.addEventListener('click', saveSettingsFromUi);
}
const settingsBiometricBtn = $('#settingsBiometricBtn');

if (settingsBiometricBtn) {
  settingsBiometricBtn.addEventListener('click', async () => {
    try {
      await enableBiometric();
    } catch (e) {
      console.error(e);
    }
  });
}
const testBiometricBtn = $('#testBiometricBtn');

if (testBiometricBtn) {
  testBiometricBtn.addEventListener('click', async () => {
    try {
      await unlockWithDevice();
    } catch (e) {
      console.error(e);
    }
  });
}

document.querySelectorAll('.chart-range').forEach((button) => {
  button.addEventListener('click', async () => {
    if (!selectedCoin) return
    $('#saveSettingsBtn').addEventListener('click',saveSettingsFromUi)
$('#settingsBiometricBtn').addEventListener('click',async()=>{ try{ await enableDeviceUnlock(); saveSettings({biometricEnabled:true}); loadSettingsUi(); $('#settingsStatus').className='status success'; $('#settingsStatus').textContent='Biometric/device unlock enabled.' }catch(e){ $('#settingsStatus').className='status error'; $('#settingsStatus').textContent=e.message } })
$('#testBiometricBtn').addEventListener('click',async()=>{ try{ await unlockWithDevice(); $('#settingsStatus').className='status success'; $('#settingsStatus').textContent='Biometric authentication successful.' }catch(e){ $('#settingsStatus').className='status error'; $('#settingsStatus').textContent=e.message } })

document.querySelectorAll('.chart-range').forEach((item) => item.classList.remove('active'))
    button.classList.add('active')
    await loadCoinChart(selectedCoin.id, Number(button.dataset.days))
  })
})

const favoriteCoinBtn = $('#favoriteCoinBtn');

if (favoriteCoinBtn) {
  favoriteCoinBtn.addEventListener('click', toggleFavoriteCoin);
}

const detailBuyBtn = $('#detailBuyBtn');

if (detailBuyBtn) {
  detailBuyBtn.addEventListener('click', () => {
    $('#coinDetailModal').classList.remove('open');
    $('#buyModal').classList.add('open');

    const supported = ['TRX', 'USDT', 'BTC', 'ETH'];

    if (selectedCoin && supported.includes(selectedCoin.symbol.toUpperCase())) {
      $('#buyAsset').value = selectedCoin.symbol.toUpperCase();
    }
  });
}
const detailSendBtn = $('#detailSendBtn');

if (detailSendBtn) {
  detailSendBtn.addEventListener('click', () => {
    $('#coinDetailModal').classList.remove('open');

    openTab('send');

    if (selectedCoin?.symbol?.toLowerCase() === 'trx') {
      $('#asset').value = 'TRX';
    }

    if (selectedCoin?.symbol?.toLowerCase() === 'usdt') {
      $('#asset').value = 'USDT';
    }
  });
}

const detailReceiveBtn = $('#detailReceiveBtn');

if (detailReceiveBtn) {
  detailReceiveBtn.addEventListener('click', () => {
    $('#coinDetailModal').classList.remove('open');
    openTab('receive');
  });
}

const marketSearch = $('#marketSearch');

if (marketSearch) {
  marketSearch.addEventListener('input', renderMarket);
}

const marketRefresh = $('#marketRefresh');

if (marketRefresh) {
  marketRefresh.addEventListener('click', loadMarket);
}

applyTheme(localStorage.getItem(STORAGE.theme)||'dark')
refreshRecentAddressList()

document.querySelectorAll('.engine-tab').forEach((button) => {
  button.addEventListener('click', () => switchEngineTab(button.dataset.engineTab))
})
const engineCreateWallet = $('#engineCreateWallet');

if (engineCreateWallet) {
  engineCreateWallet.addEventListener('click', createHdWallet);
}
const engineRestoreWallet = $('#engineRestoreWallet');

if (engineRestoreWallet) {
  engineRestoreWallet.addEventListener('click', restoreHdWallet);
}
const engineImportPrivate = $('#engineImportPrivate');

if (engineImportPrivate) {
  engineImportPrivate.addEventListener('click', importEnginePrivateKey);
}
const backupBtn = $('#backupBtn');

if (backupBtn) {
  backupBtn.addEventListener('click', renderRecoveryBackup);
}
const backupConfirmed = $('#backupConfirmed');

if (backupConfirmed) {
  backupConfirmed.addEventListener('change', () => {
    const closeRecoveryBackup = $('#closeRecoveryBackup');
    if (closeRecoveryBackup) {
      closeRecoveryBackup.disabled = !backupConfirmed.checked;
    }
  });
}
const closeRecoveryBackup = $('#closeRecoveryBackup');

if (closeRecoveryBackup) {
  closeRecoveryBackup.addEventListener('click', () => {
    $('#recoveryBackupModal').classList.remove('open')
    $('#mnemonicWords').innerHTML = ''
    $('#backupPrivateKey').textContent = ''
  });
}


let autoLockTimer = null
function resetAutoLockTimer() {
  clearTimeout(autoLockTimer)
  if (!wallet || wallet.type !== 'signer' || !activeWalletSecrets.privateKey) return
  const timeoutMs = Number(getSettings().autoLockMs)
  if (!timeoutMs) return
  autoLockTimer = setTimeout(() => {
    clearActiveSecrets()
    tronWeb = new TronWeb({ fullHost: FULL_HOST, headers: TRON_HEADERS })
    setStatus('Wallet locked automatically. Re-open it from Wallets to sign transactions.', true)
    updateModeUi()
  }, timeoutMs)
}
;['click','keydown','touchstart'].forEach(eventName => document.addEventListener(eventName, resetAutoLockTimer, { passive: true }))

let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); clearActiveSecrets() }
  else if (hiddenAt && Date.now() - hiddenAt > 5000 && localStorage.getItem(STORAGE.pinHash)) lockApp()
})
window.addEventListener('offline', () => setStatus('You are offline. Blockchain data and broadcasts are unavailable.', true))
window.addEventListener('online', () => { setStatus('Internet connection restored.'); if (wallet) Promise.allSettled([refreshBalances(), refreshResources(), loadTransactionHistoryPanel()]) })
window.addEventListener('unhandledrejection', event => { console.error('Unhandled promise rejection', event.reason); setStatus('Unexpected network or wallet error. Please retry.', true) })

updateModeUi()
// verifyTronApiKey()

const refreshMovers = $('#refreshMovers');
if (refreshMovers) {
  refreshMovers.addEventListener('click', renderMovers);
}
const addAlertBtn = $('#addAlertBtn');
if (addAlertBtn) {
  addAlertBtn.addEventListener('click', openAlertModal);
}
const saveAlertBtn = $('#saveAlert');

if (saveAlertBtn) {
  saveAlertBtn.addEventListener('click', saveAlert);
}
const refreshNews = $('#refreshNews');
if (refreshNews) {
  refreshNews.addEventListener('click', loadNews);
}

const saveContact = $('#saveContact');
if (saveContact) {
  saveContact.addEventListener('click', saveAddressBookPanel);
}
const refreshHistory = $('#refreshHistory');
if (refreshHistory) {
  refreshHistory.addEventListener('click', loadTransactionHistoryPanel);
}

const confirmSwapBtn = $('#confirmSwapBtn');
if (confirmSwapBtn) 
  confirmSwapBtn.addEventListener('click', () => {
    const result = $('#swapAuthorizationResult');

  if (wallet?.type === 'watch' || !activeWalletSecrets.privateKey) {
    result.innerHTML = `
      <div class="veyra-authorization-required">
        <div class="auth-divider"></div>
        <b>Authorization Required</b>
        <span>A signing wallet is required to continue.</span>
        <div class="auth-divider"></div>
      </div>
    `
    return
  }

  result.innerHTML = `
    <div class="veyra-authorization-required success-state">
      <div class="auth-divider"></div>
      <b>Wallet Approval Ready</b>
      <span>Real on-chain DEX execution is not enabled in this build.</span>
      <div class="auth-divider"></div>
    </div>
  `
})
const getSwapQuoteBtn = $('#getSwapQuote');
if (getSwapQuoteBtn) {
    getSwapQuoteBtn.addEventListener('click', getSwapQuote);
}

loadAlerts()
renderAddressBookPanel()
// loadNews()
portfolioSnapshots = JSON.parse(localStorage.getItem('veyra_portfolio_snapshots_v1') || '[]')
// updateAnalytics()

loadMarket()
setInterval(loadMarket, 60000)
setInterval(()=>{ if(wallet) refreshBalances() },30000)
async function showWatchProcessingPopup(data) {

  const { balance, availableEnergy, availableBandwidth } = data;

  $('#confirmStatus').className = 'status';

  const steps = [
    { p: 14, text: 'Connecting to TRON Mainnet...' },
    { p: 39, text: 'Fetching Account Resources...' },
    { p: 68, text: 'Calculating Network Fee...' },
    { p: 96, text: 'Preparing Transaction...' },
    { p: 100, text: 'Verification Complete' }
  ];

  for (const step of steps) {

    $('#confirmStatus').innerHTML = `
      <div class="watch-processing">

        <h3>${step.text}</h3>

        <div style="
          width:100%;
          height:10px;
          background:#222;
          border-radius:8px;
          overflow:hidden;
          margin:15px 0;
        ">
          <div style="
            width:${step.p}%;
            height:100%;
            background:#00d26a;
            transition:.5s;
          "></div>
        </div>

        <div style="text-align:center;font-size:20px;font-weight:bold">
          ${step.p}%
        </div>
<div style="
margin-top:18px;
background:#181818;
border:1px solid #2b2b2b;
border-radius:12px;
padding:14px;
font-size:14px;
line-height:1.9;
text-align:left;
">

<div>💰 <b>TRX Balance</b> :
<span style="color:#00d26a">${balance.toFixed(3)} TRX</span>
</div>

<div>
⚡ <b>Energy</b> :
<span style="color:${availableEnergy < 500 ? '#ff4d4f' : '#00d26a'}">
${availableEnergy.toLocaleString()}
</span>
</div>

<div style="
margin-top:6px;
font-size:13px;
color:${availableEnergy < 500 ? '#ff4d4f' : '#00d26a'};
">
${
availableEnergy < 500
? `❌ Low Energy (Need approximately ${(500 - availableEnergy).toLocaleString()} more)`
: `✅ Sufficient Energy`
}
</div>

<div style="margin-top:14px">
🌐 <b>Bandwidth</b> :
<span style="color:${availableBandwidth < 300 ? '#ffb84d' : '#00d26a'}">
${availableBandwidth.toLocaleString()}
</span>
</div>

<div style="
margin-top:6px;
font-size:13px;
color:${availableBandwidth < 300 ? '#ffb84d' : '#00d26a'};
">
${
availableBandwidth < 300
? `⚠ Low Bandwidth (Extra TRX fee may apply)`
: `✅ Bandwidth Available`
}
</div>

<div>💸 <b>Estimated Fee</b> :
<span style="color:#00d26a">${$('#summaryFee').textContent}</span>
</div>

<div>📤 <b>Recipient</b> :
<span style="color:#00d26a">
${pendingTx.recipient.substring(0,10)}...
${pendingTx.recipient.substring(pendingTx.recipient.length-6)}
</span>
</div>

<div>🪙 <b>Amount</b> :
<span style="color:#00d26a">
${pendingTx.amount} ${pendingTx.asset}
</span>
</div>

<div>🌍 <b>Network</b> :
<span style="color:#00d26a">TRON Mainnet</span>
</div>

<div>🛡 <b>Wallet</b> :
<span style="color:#00d26a">Watch Wallet</span>
</div>
<hr style="
margin:18px 0;
border:none;
border-top:1px solid #2b2b2b;
">

<div style="
padding:12px;
background:#111;
border-left:4px solid #ffb84d;
border-radius:8px;
font-size:13px;
line-height:1.7;
">

 <b>Watch Wallet</b><br>

This wallet cannot sign or broadcast transactions.

Connect the Full Access Wallet to continue.

</div>

<div style="
display:flex;
gap:10px;
margin-top:18px;
">

<button
class="btn secondary"
id="closeWatchPopup"
style="flex:1">
Cancel
</button>

<button
class="btn"
id="connectWalletBtn"
style="flex:2">
Connect Full Access Wallet
</button>

</div>
</div>
      </div>
    `;

    await sleep(700);
  }


  document.getElementById('closeWatchPopup').onclick = () => {
    $('#reviewModal').classList.remove('open');
  };

  document.getElementById('connectWalletBtn').onclick = () => {
    alert('Connect a Full Access Wallet to continue.');
  };
}