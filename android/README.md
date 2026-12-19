# SHOMOY for Android

Install `build/SHOMOY.apk` on Android 8 or newer with an up-to-date Android System WebView. This test build bundles the shared frontend and uses the live API at https://shomoy.tech. Sign in with email and password or Google through Android Credential Manager.

Google sign-in needs the Android app `tech.shomoy.app` and the installed APK's SHA-1 registered in Firebase project `somoy-auth`. The web OAuth client ID in MainActivity belongs to this same project. Use `gradle signingReport` to identify the fingerprint for each signing key. No Calendar permissions are requested.

On Medicines, enable **Reminders on this phone** for each owned profile. Allow notifications and, if offered, exact reminder times. Android may delay delivery without exact alarm access or during power saving. Tap a notification to open that profile's schedule.

The app stores profile IDs and dose times locally. It schedules notifications in Dhaka time and restores alarms after reboot. Sign-out clears them. Schedule changes made elsewhere need an online refresh by reopening SHOMOY. Local notifications work after sync without a push server. The Android toggle leaves existing web push and Google Calendar settings unchanged.

## Windows build

Run `npm ci` from the repository root with Node 22.12+ or Node 24+. Extract the following archives into `android/.tools/`, keeping their top-level directories.

- [Microsoft JDK 17](https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip) in `jdk-17*`
- [Gradle 8.9](https://services.gradle.org/distributions/gradle-8.9-bin.zip) in `gradle-8.9`
- [Android SDK platform 35](https://dl.google.com/android/repository/platform-35_r02.zip) in `sdk/platforms/android-35`
- [Android build tools 35](https://dl.google.com/android/repository/build-tools_r35_windows.zip) in `sdk/build-tools/35.0.0`

Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File android/build.ps1` from the root. The script runs the schedule tests, checks asset paths, and signs and verifies a test APK. Keep the local debug keystore for test updates. Use a private release key for distribution.

## Device check

Use a test profile and a fictional schedule due a few minutes ahead. Enable alerts, leave the app and lock the screen. Check the notification opens the correct profile. Test snooze, stop, sign-out and reboot. Check that denied notification permission leaves the toggle off.
