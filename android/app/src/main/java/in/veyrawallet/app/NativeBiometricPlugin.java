package in.veyrawallet.app;

import android.os.Build;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.Executor;

@CapacitorPlugin(name = "NativeBiometric")
public class NativeBiometricPlugin extends Plugin {
    private int authenticators() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return BiometricManager.Authenticators.BIOMETRIC_STRONG |
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return BiometricManager.Authenticators.BIOMETRIC_STRONG;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        int result = manager.canAuthenticate(authenticators());
        JSObject data = new JSObject();
        data.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        data.put("code", result);
        data.put("message", availabilityMessage(result));
        call.resolve(data);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            BiometricManager manager = BiometricManager.from(getContext());
            int availability = manager.canAuthenticate(authenticators());
            if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject(availabilityMessage(availability));
                return;
            }

            Executor executor = ContextCompat.getMainExecutor(getContext());
            BiometricPrompt prompt = new BiometricPrompt(
                    getActivity(),
                    executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            super.onAuthenticationSucceeded(result);
                            JSObject response = new JSObject();
                            response.put("verified", true);
                            call.resolve(response);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            super.onAuthenticationError(errorCode, errString);
                            call.reject(errString.toString(), String.valueOf(errorCode));
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            super.onAuthenticationFailed();
                            // Keep the system prompt open; Android allows another attempt.
                        }
                    }
            );

            String title = call.getString("title", "Unlock Veyra Wallet");
            String subtitle = call.getString("subtitle", "Confirm your identity");
            BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setConfirmationRequired(false)
                    .setAllowedAuthenticators(authenticators());

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                builder.setNegativeButtonText("Use Veyra PIN");
            }

            prompt.authenticate(builder.build());
        });
    }

    private String availabilityMessage(int result) {
        switch (result) {
            case BiometricManager.BIOMETRIC_SUCCESS:
                return "Fingerprint, face, or device credential is available.";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED:
                return "No fingerprint or face is enrolled in Android settings.";
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
                return "This phone has no supported biometric hardware.";
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE:
                return "Biometric hardware is temporarily unavailable.";
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED:
                return "A security update is required before biometric unlock can be used.";
            case BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED:
                return "This biometric configuration is not supported.";
            case BiometricManager.BIOMETRIC_STATUS_UNKNOWN:
            default:
                return "Biometric availability could not be confirmed.";
        }
    }
}
