---
date: 2026-12-21
title: UI proof for mobile and desktop apps, on your Mac and in the cloud
short: UI proof for apps
area: Runs and planning
summary: Expo, React Native, Flutter, iOS, Android and Electron apps get the same before and after proof as web pages, clicked through on your Mac or shown from your own screenshot tests and mobile CI in the cloud.
link: /concepts/ui-proof-apps/
---

- **On your Mac.** When a run on your Mac changes an app, the CoderHelm app builds the change and its base with your repository's own tools, clicks through each acceptance criterion on a new iOS simulator or Android emulator with Maestro, and deletes the device afterwards. Electron apps are clicked through in their own window. The pictures, at the device's own size, and a short video land in the same **UI proof** block and check as web proof.
- **Expo first.** Expo apps are found from `package.json`, `app.json` and `eas.json`, built with `expo run` or `eas build --local`, and the build is reused when a change only touches JavaScript: only Metro reloads.
- **Electron in the cloud too.** Electron apps open in their own window in CoderHelm's sandbox under a virtual display, with the same pictures, video and trace.
- **In the cloud.** Mobile apps in cloud runs show the app's web version (labelled as not the native app), the pictures your screenshot tests keep, or your own mobile CI job's result. Otherwise the check says which of these was missing and offers a Mac that's ready.
- **Your Mac shows what it needs**: Xcode and an iOS simulator, an Android emulator, Maestro and the EAS CLI, each with the command to install it. App tickets go to a Mac that has them.
- **Private data stays on your Mac.** Every picture is read with macOS's own text recognition and anything that looks like a secret, an email address or a phone number is painted over before it leaves; a video with one is dropped. See [UI proof for mobile and desktop apps](/concepts/ui-proof-apps/).
