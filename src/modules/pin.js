const PIN_KEY = "veyra_wallet_pin";

export function hasPin() {
  return localStorage.getItem(PIN_KEY) !== null;
}

export function savePin(pin) {
  localStorage.setItem(PIN_KEY, pin);
}

export function verifyPin(pin) {
  return localStorage.getItem(PIN_KEY) === pin;
}

export function changePin(oldPin, newPin) {
  if (!verifyPin(oldPin)) {
    throw new Error("Incorrect PIN");
  }

  savePin(newPin);
}

export function clearPin() {
  localStorage.removeItem(PIN_KEY);
}