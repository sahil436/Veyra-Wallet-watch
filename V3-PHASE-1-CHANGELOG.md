# Veyra Wallet v3.0 — Phase 1

Added:
- Settings screen
- Currency preference: USD / INR
- Dark / Light appearance setting
- English / Hindi language preference
- Configurable auto-lock: 30 seconds, 1 minute, 5 minutes, 15 minutes, or Never
- Biometric/device unlock enrollment and test controls
- PIN remains available as fallback
- Updated app label to V3 Phase 1

## Build on Windows

Run `BUILD-V3-WINDOWS.bat`, or manually run:

```cmd
npm install
npm run build
npx cap sync android
npx cap open android
```

Then use Android Studio: Build > Generate App Bundles or APKs > Generate APKs.

## Testing

Test biometric unlock on a real Android phone with fingerprint/face already enrolled in phone settings. Device/WebView support can vary, so keep PIN fallback enabled.
