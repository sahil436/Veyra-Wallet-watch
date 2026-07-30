# Veyra Wallet security status

This build is a functional self-custody beta, not an audited production wallet.

Implemented:
- BIP-39 12-word recovery phrase
- TRON HD derivation path m/44'/195'/0'/0/index
- Local transaction signing for TRX and TRC-20 USDT
- AES-GCM encrypted saved-wallet vault using PBKDF2
- Private key held only in memory while unlocked
- Five-minute inactivity auto-lock
- No hard-coded TronGrid API key

Before public mainnet launch:
- Replace browser localStorage vault with Android Keystore-backed secure storage
- Add biometric authentication and screenshot blocking on secret screens
- Add transaction simulation and stronger phishing/address warnings
- Complete independent security audit and penetration testing
- Run Nile testnet beta and limited mainnet beta
- Publish privacy policy and incident response process
