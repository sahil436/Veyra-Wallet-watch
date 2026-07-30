# Veyra Wallet Security Notes

Implemented in this build:
- Android screenshots and recent-app previews blocked with `FLAG_SECURE`.
- Android cloud/device backup disabled.
- Cleartext HTTP traffic disabled.
- App PIN stored as SHA-256 hash, not plaintext.
- Five failed PIN attempts trigger a 30-second lockout.
- App locks after backgrounding for more than five seconds.
- Active signer secrets are cleared when the app goes to background.
- Network requests used by transaction history have a timeout and user-friendly errors.
- Release build enables R8 minification and resource shrinking.

Before public release:
- Replace WebView localStorage secret storage with a native Android Keystore-backed vault.
- Add audited biometric integration.
- Add independent mobile and cryptographic security audit.
- Test all signing and broadcast paths on Nile testnet and with low-value mainnet funds.
- Add a backend proxy or private TRON infrastructure for production API reliability.
