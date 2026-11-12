# DynamicLock for iPhone & Windows PC 🔒📱

**The missing Dynamic Lock experience for iPhone users on Windows.**

Windows 10/11 native Dynamic Lock fails with iPhones because iOS aggressively randomizes its Bluetooth MAC address and suspends Bluetooth connections when locked to preserve battery. 

**DynamicLock** solves this with a **$0 budget architecture**:
1. A sleek **Windows Desktop Agent** running in your system tray.
2. An **iOS Progressive Web App (PWA)** hosted directly by your PC over your local Wi-Fi.
3. Zero app store developer fees ($0 Apple Developer account needed).
4. Direct integration with **iOS Siri, Action Button, and Apple Shortcuts**.

---

## 🚀 Key Features

* ⚡ **Instant 1-Tap Remote Lock:** Big tactile lock button with haptic vibrations and sound feedback.
* 🛡️ **Walk-Away Proximity Guard (True Dynamic Lock):** Continuously monitors your iPhone's heartbeat via local network. When you walk out of the room or Wi-Fi range, your Windows PC starts a countdown and automatically locks itself (`user32.dll!LockWorkStation`).
* 🎙️ **"Hey Siri, Lock PC" & Action Button Support:** Automatically generates a secure webhook URL you can paste into Apple's native *Shortcuts* app. Press the iPhone Action Button anywhere in your room/office to lock your PC instantly.
* 📱 **Native iPhone PWA Experience:** Open in Safari, tap **Share** ➔ **"Add to Home Screen"** to run as a full-screen, standalone app with an OLED dark aesthetic and custom icon.
* 🔐 **Secure Zero-Config Pairing:** Instant 1-second pairing using camera QR-code scan or 4-digit PIN. Only authorized paired devices can command your PC.
* 🖥️ **Windows System Tray App:** Minimizes to system tray, runs quietly in the background, logs lock events, and can launch on startup.

---

## 🛠️ How to Run

### Option 1: Desktop App with System Tray (Recommended)
Double-click `start.bat` or run:
```bash
npm start
```

### Option 2: Headless / Background Server
If you want to run it without the desktop GUI (e.g., from command line or background task):
```bash
npm run server
```
This prints the pairing QR code directly in your Windows terminal!

---

## 📱 How to Pair with Your iPhone

1. Make sure your iPhone is connected to the same Wi-Fi network as your PC.
2. Open the **Camera** app on your iPhone and point it at the QR code on the desktop app.
3. Tap the link banner to open the DynamicLock mobile app in Safari.
4. *(Recommended)* Tap the **Share** button in Safari and select **Add to Home Screen**.
5. You're done! DynamicLock is now protecting your PC.

---

## ⚡ Setting up the iPhone Action Button / Siri

1. On your iPhone inside the DynamicLock app, tap **"Copy Shortcut Lock URL"**.
2. Open the built-in **Shortcuts** app on your iPhone.
3. Tap **+** (New Shortcut).
4. Search for the action **"Get Contents of URL"** and paste the copied link.
5. Name the shortcut **"Lock PC"**.
6. You can now:
   - Say: *"Hey Siri, Lock PC"*.
   - In iOS Settings ➔ **Action Button**, assign it to the "Lock PC" shortcut.
   - Add it as a widget on your iPhone Lock Screen.

---

## 🔒 Security & Privacy

* All communication stays **100% strictly local** on your private Wi-Fi network. No third-party servers or telemetry.
* Every session is authenticated via cryptographic tokens (`authToken`) and device PIN verification.
* Commands are executed natively via Windows `user32.dll!LockWorkStation`.
