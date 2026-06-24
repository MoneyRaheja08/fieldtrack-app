# FieldTrack — Mobile App (Expo React Native)

The employee-facing phone app. Pairs with the FieldTrack FastAPI backend.
Captures the anti-cheat signals on every punch: GPS, fake-location flag,
selfie photo, and the bound device ID.

## Screens

| Screen | What it does |
|---|---|
| **Login** | Employee code + PIN pad. Sends the device ID so the backend binds the account to this phone. |
| **Clock (Home)** | Today's status + the punch flow: tap → capture location → mock check → selfie → POST. Live elapsed timer while clocked in. |
| **History** | Recent records with on-time/late badges and any fraud flags. |

## The punch flow (where anti-cheat fires)

```
Tap "Clock In"
   → captureLocation()         // GPS + is_mocked + battery
   → if mocked → warn & stop   // server also blocks
   → open front camera
   → take selfie (base64)
   → POST /attendance/clock-in { lat, lng, is_mocked, device_id, selfie_base64 }
   → backend runs 5-layer anti-cheat → accept / reject / flag
```

The app shows the rejection reason the backend returns (outside geofence,
device mismatch, missing selfie, fake GPS, etc.).

## Project layout

```
App.js                      # entry: providers + navigation
app.json                    # permissions (location, camera)
eas.json                    # build profiles
src/
├── navigation/RootNavigator.js   # auth gate + bottom tabs
├── context/AuthContext.js        # login/logout, token + employee state
├── services/api.js               # backend client
├── screens/
│   ├── LoginScreen.js
│   ├── HomeScreen.js             # clock in/out
│   └── HistoryScreen.js
├── components/SelfieCapture.js   # front-camera capture
└── utils/
    ├── location.js               # GPS + mock detection
    ├── device.js                 # stable device id (binding)
    └── theme.js
```

## Setup

```bash
cd fieldtrack-app
npm install
cp .env.example .env        # set EXPO_PUBLIC_API_URL to your backend
npx expo start              # scan QR with Expo Go for a quick look
```

> **Important:** `expo-camera` and the Android mock-location flag need a
> **development build**, not plain Expo Go. For real testing:
>
> ```bash
> npm install -g eas-cli
> eas login
> eas build --profile development --platform android
> ```

## Building for release (your EAS stack)

```bash
# Android APK for internal testing
eas build --profile preview --platform android

# Production (Play Store / App Store)
eas build --profile production --platform android
eas build --profile production --platform ios
```

Set `EXPO_PUBLIC_API_URL` as an EAS secret so production points at your
deployed backend:

```bash
eas secret:create --name EXPO_PUBLIC_API_URL --value https://your-backend.onrender.com
```

## Notes & next steps

- **iOS mock GPS**: iOS doesn't allow fake location without jailbreak, so
  `is_mocked` is effectively always false there — device binding + selfie
  carry the weight. Android is where mock detection matters.
- **Selfie size**: captured at quality 0.4 to keep the payload small. The
  backend currently stubs storage — wire it to object storage and the app
  needs no change.
- **Suggested additions**: push notifications (expo-notifications) for
  shift reminders, an offline queue so punches sync when signal returns,
  and a map preview of the captured location before submitting.

This intentionally mirrors your ShowroomSync stack (Expo + EAS), so the
build and deploy steps should feel familiar.
