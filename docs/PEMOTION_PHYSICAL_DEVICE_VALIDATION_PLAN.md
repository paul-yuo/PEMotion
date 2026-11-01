# PEMotion — Android Physical-Device Testing, Security Verification, and Production Readiness Validation Plan

## 1. Executive Summary

Ang dokumentong ito ay ang opisyal na **Physical-Device Validation Plan** para sa **PEMotion** (React Native + Expo SDK 58 + Supabase + MediaPipe Pose Estimation mobile application para sa Cavite State University - CCAT Campus Physical Education Department).

Bago isagawa ang pinal na thesis evaluation kasama ang mga estudyante at PE instructors, kinakailangang dumaan ang mobile application sa isang structured, supervised, at empirical validation gamit ang totoong physical Android hardware at live Supabase cloud backend.

### Pangunahing Layunin ng Planong Ito:
1. **Physical Camera & Computer Vision Latency:** Sukatin ang totoong frame processing rate (FPS), memory footprint, at thermal stability ng in-DOM MediaPipe Pose Landmarker sa iba't ibang Android chipsets (Qualcomm Snapdragon, MediaTek Dimensity/Helio).
2. **End-to-End Multi-Role Cloud Security:** I-validate ang live PostgreSQL Row Level Security (RLS) policies at database triggers para sa Student at Teacher accounts sa live Supabase instance.
3. **Password Recovery Deep Linking:** Patunayan na ang custom URI scheme (`pemotion://reset-password`) at PKCE authorization exchange ay maayos na nagbubukas sa Android OS kapag clinicick mula sa mobile email client (Gmail, Outlook).
4. **Decoupled Activity & Offline Sync Integrity:** Siguraduhin na ang 5 suportadong physical exercises (Squat, Push-up, Jumping Jack, Lunges, Plank) ay nakakapag-record ng tamang reps/duration at nakakapag-sync sa cloud o offline outbox nang walang data loss.

---

## 2. Current Verification Status ng Sistema

Batay sa isinagawang aktwal na audit at inspection sa working directory ngayong Nobyembre 1, 2026:

| Component / Subsystem | Status Label | Code Reference / Command Run | Obserbasyon at Katibayan |
| :--- | :--- | :--- | :--- |
| **TypeScript Compiler** | **VERIFIED PASS** | `npx tsc --noEmit` | Matagumpay na nag-compile ang buong codebase nang walang error (`0 errors` across 912 modules). |
| **Pose Engine Test Suite** | **VERIFIED PASS** | `npm run test:pose` (`src/utils/__tests__/poseAssessmentEngine.test.ts`) | Passed lahat ng 7 unit tests (Squat, Push-up, Jumping Jack, Lunges, Plank hold timer, at occlusion safety). |
| **Backend & Sync Test Suite** | **VERIFIED PASS** | `npm run test:phase3` (`src/services/__tests__/phase3Backend.test.ts`) | Passed lahat ng 13 unit tests kabilang ang deep-link parser (DEF-01), eligibility decoupling (DEF-04), at target column handling (DEF-06). |
| **Green Theme Test Suite** | **VERIFIED PASS** | `npm run test:theme` (`src/constants/__tests__/greenTheme.test.ts`) | Passed lahat ng 5 tests (11-step green tokens, semantic mappings, WCAG contrast ratios). |
| **Expo Doctor Dependencies** | **PARTIALLY VERIFIED** | `npx expo-doctor` | 19/20 checks passed. May 1 minor patch mismatch: `expo` expected `~58.0.22`, kasalukuyang nakatala ang `58.0.21` sa `package.json`. |
| **Android JavaScript Bundling** | **VERIFIED PASS** | `npx expo export --platform android` | Matagumpay na na-bundle ng Metro ang 912 modules patungong Hermes bytecode (`index-*.hbc`, 3.1 MB) sa loob ng 12.1 segundo. |
| **Expo & EAS Configuration** | **PARTIALLY VERIFIED** | `app.json`, `eas.json` | Ang `app.json` ay may scheme (`"pemotion"`) at camera permissions, ngunit **WALA pang `android.package`** (hal. `"package": "com.pemotion.app"`). Wala ring `eas.json` sa repository. Hindi makakapag-build ng standalone APK/AAB kung walang package identifier. |
| **Supabase Client Config** | **PARTIALLY VERIFIED** | `src/services/supabaseClient.ts` | Maayos ang singleton configuration gamit ang `AsyncStorage`, `detectSessionInUrl: false`, at `AppState` autoRefresh. Valid ang `.env.local`. Ngunit ang live token refresh habang nagla-lag ang internet ay **NOT TESTED** sa physical device. |
| **Deep-Link Recovery Routing** | **PARTIALLY VERIFIED** | `src/navigation/AppNavigator.tsx#L180-L239`, `src/services/backendMappers.ts#L37` | Ang parser at state routing patungong `ResetPasswordScreen.tsx` ay verified sa unit tests, ngunit ang OS intent-filter interception sa totoong Android phone ay **NOT TESTED**. |
| **Camera & MediaPipe Init** | **PARTIALLY VERIFIED** | `src/components/modals/CameraAssessmentPreviewModal.tsx`, `src/utils/mediapipePoseHtml.ts` | Ang 2.5s frame watchdog, monotonic `frameId`, at canvas draw loop ay naka-code. Ngunit ang camera thermal throttling at model download via CDN sa physical device ay **NOT TESTED**. |
| **Exercise Assessment Logic** | **PARTIALLY VERIFIED** | `src/utils/poseAssessmentEngine.ts` | Vector math (dot product, atan2) at hysteresis state machines ay verified gamit ang synthetic landmark coordinates, ngunit ang real-world lighting at perspective distortion ay **NOT TESTED**. |
| **Database Security & RLS** | **PARTIALLY VERIFIED** | `supabase/migrations/20261029000001_pemotion_phase3_schema_and_rls.sql` | May kumpletong RLS policies at triggers laban sa privilege escalation at cross-student leaks. Na-verify na blocked ang anonymous REST. Ngunit ang sabay na multi-device physical testing ay **NOT TESTED**. |

---

## 3. Android Development-Build Instructions

### 3.1 Bakit Hindi Sapat ang Karaniwang Expo Go para sa Pinal na Validation?
1. **Custom URI Scheme Limitation:** Ang `pemotion://` custom deep linking scheme ay kailangan para sa mobile password reset flow. Sa Expo Go, ang redirect URI ay nakatali sa Expo client scheme (`exp://`), kaya hindi ma-test nang totoo ang native Android intent filter.
2. **Native WebView & Camera Performance:** Ang Expo Go runtime ay nagdadala ng internal developer overhead. Ang pag-run ng standalone development build (`expo-dev-client`) o release APK ay nagbibigay ng pinakatumpak na sukat ng frame rate (FPS) at memory usage ng MediaPipe WebAssembly.
3. **Continuous Native Generation (CNG):** Ang PEMotion ay gumagamit ng Expo CNG kung saan walang manual `android/` folder sa git. Ang native project ay binubuo on-the-fly batay sa `app.json`.

---

### 3.2 Mga Kulang na Configuration Bago Makapag-Build (Prerequisites)

Bago magpatakbo ng build command, kailangang idagdag ang dalawang konfigurasyon:

#### A. Idagdag ang `package` identifier sa `app.json`
Sa loob ng `app.json` sa ilalim ng `"android"`:
```json
"android": {
  "package": "com.pemotion.app",
  "adaptiveIcon": { ... },
  "permissions": [
    "android.permission.CAMERA"
  ],
  "predictiveBackGestureEnabled": false
}
```

#### B. Gumawa ng `eas.json` sa Root Directory
```json
{
  "cli": {
    "version": ">= 15.0.0"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "production": {
      "android": {
        "buildType": "app-bundle"
      }
    }
  }
}
```

---

### 3.3 Step-by-Step Build at Installation Procedure

Mayroong dalawang paraan upang mag-build para sa Android:

#### Paraan 1: EAS Cloud Build (Inirerekomenda kung walang Android Studio / NDK sa PC)
1. **Mag-login sa EAS:**
   ```bash
   npx eas-cli login
   ```
2. **I-configure ang EAS project:**
   ```bash
   npx eas-cli project:init
   ```
3. **Patakbuhin ang Android APK Build:**
   ```bash
   npx eas-cli build --profile preview --platform android
   ```
4. **I-download at I-install:**
   - I-scan ang QR code o i-download ang `.apk` file mula sa EAS build dashboard.
   - I-install ang APK sa physical Android test device (paganahin ang *"Install from unknown sources"*).

#### Paraan 2: Local Android Prebuild (Kung may Android Studio at Android SDK)
1. **Bumuo ng native android folder via CNG:**
   ```bash
   npx expo prebuild --platform android
   ```
2. **I-konekta ang physical Android phone via USB (may USB Debugging enabled sa Developer Options):**
   ```bash
   adb devices
   ```
3. **I-compile at i-deploy nang direkta sa device:**
   ```bash
   npx expo run:android --device
   ```

---

## 4. Physical-Device Test Plan (Core Test Cases)

Ang bawat test case ay dapat isagawa sa isang pisikal na Android device (Android 11, 12, 13, o 14).

### 4.1 Application Startup, Auth, at Navigation Test Cases

| Test ID | Preconditions | Steps | Expected Result | Actual Result | Evidence to Collect | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-APP-01** | Na-install ang PEMotion APK sa physical device. May internet access. | 1. Buksan ang app mula sa Android app drawer.<br>2. Obserbahan ang startup loading screen. | Lumabas ang splash screen, sumunod ang loading indicator na may *"Restoring PEMotion session..."*, at nagbukas ang LoginScreen nang walang crash. | **NOT TESTED** | Screen recording ng app launch; ADB logcat logs (`adb logcat -s ReactNativeJS:V`). | Walang fatal unhandled exceptions; nag-render ang green design theme login screen sa loob ng 3 segundo. |
| **TC-AUTH-01** | May registered student account sa Supabase (`student.test@cvsu.edu.ph`). | 1. Piliin ang Role tab: `Student`.<br>2. I-type ang registered student email at password.<br>3. Pindutin ang `Sign In`. | Matagumpay na nag-authenticate; nag-transition ang screen patungong `StudentDashboardScreen` na nagpapakita ng student profile at enrolled section (`BSIT 1A - PE 1`). | **NOT TESTED** | Screenshot ng student dashboard; Supabase Auth audit log showing successful login. | Profile details tumutugma sa Supabase `public.profiles`; session token na-save sa `AsyncStorage`. |
| **TC-AUTH-02** | Naka-open ang LoginScreen. | 1. I-type ang maling password o unregistered email.<br>2. Pindutin ang `Sign In`. | Lumabas ang sanitized user-friendly error banner: *"Incorrect email address or password. Please verify your credentials and try again."* Hindi nag-crash ang app. | **NOT TESTED** | Screenshot ng error banner sa login card. | Walang raw Postgres/GoTrue stack traces na lumitaw sa screen. |
| **TC-AUTH-03** | Ang email ay pre-authorized sa `public.authorized_teacher_emails` sa Supabase. | 1. Piliin ang Role tab: `Instructor`.<br>2. Ipasok ang authorized teacher email at password.<br>3. Pindutin ang `Sign In`. | Matagumpay na nag-authenticate; nag-load ang `TeacherDashboardScreen` na may instructor badge, activity management controls, at class section selector. | **NOT TESTED** | Screenshot ng teacher dashboard na may `Instructor` badge. | `authenticatedProfile.role === 'teacher'`; nag-render ang teacher tab bar (Home, Activities, Submissions, Profile). |
| **TC-AUTH-04** | Naka-login bilang Student sa Device A. | 1. Subukang i-inspect ang UI kung may paraan upang makita ang `CreateActivityModal` o `ReviewSubmissionModal`. | Walang teacher controls na lumilitaw sa student UI; ang tab bar ay eksklusibong student tabs (Home, Activities, Results, Profile). | **NOT TESTED** | Screenshots ng lahat ng 4 student tabs. | Walang leaks ng teacher actions sa client interface. |

---

### 4.2 Camera, MediaPipe Init, at Interruption Test Cases

| Test ID | Preconditions | Steps | Expected Result | Actual Result | Evidence to Collect | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-CAM-01** | First launch matapos i-install ang app (fresh permissions state). | 1. Mag-login bilang Student.<br>2. Pumili ng isang aktibidad sa Activities tab.<br>3. Pindutin ang `Start Assessment`. | Lumabas ang native Android permission dialog: *"Allow PEMotion to access your camera..."*. | **NOT TESTED** | Screenshot ng Android native permission prompt. | Kapag pinindot ang `Allow`, nagpatuloy ang camera viewfinder; kapag `Deny`, nagpakita ng permission guidance alert. |
| **TC-CAM-02** | Camera permission granted. Nakabukas ang `CameraAssessmentPreviewModal`. | 1. Obserbahan ang viewfinder preview.<br>2. Pindutin ang camera flip icon sa kanang itaas. | Lumipat ang camera view mula front-facing camera patungong back-facing camera nang walang black screen o freeze. | **NOT TESTED** | Screen recording ng front at back camera toggle. | Viewfinder smooth na nag-switch sa loob ng 1 segundo. |
| **TC-MP-01** | May active WiFi o mobile data connection ang device. | 1. Buksan ang assessment modal.<br>2. Obserbahan ang status badge sa itaas ng camera. | Nagpakita ng *"Initializing Pose Model..."* habang dina-download ang WASM at TFLite model, at nagbago patungong *"Model Ready (Lite)"* na may berdeng badge. | **NOT TESTED** | ADB logcat showing `MODEL_READY` payload mula sa WebView postMessage. | `modelStatus` naging `ready`; na-unlock ang `Start Exercise` button. |
| **TC-MP-02** | Naka-ready ang MediaPipe model. Nakatayo ang estudyante sa harap ng camera (2-3 meters layo). | 1. Pindutin ang `Start Exercise`.<br>2. Gumalaw sa harap ng camera. | Lumitaw ang SVG skeleton overlay (berdeng linya sa mga joints: balikat, siko, baywang, tuhod, bukung-bukong) na sumusunod sa galaw ng katawan. | **NOT TESTED** | Screen recording ng skeleton tracking habang gumagalaw. | SVG lines nag-a-align sa katawan ng user nang walang matinding latency (> 500ms jitter). |
| **TC-CAM-03** | Aktibo ang camera session at repetition counting. | 1. Pindutin ang Android Home button (i-background ang app).<br>2. Maghintay ng 5 segundo.<br>3. Muling buksan ang app mula sa Recent Apps. | Kusang na-pause ang capture loop sa background via `AppState` listener; pagbalik sa foreground, hindi nag-crash ang camera at hindi nawala ang naitalang reps bago mag-minimize. | **NOT TESTED** | ADB logcat showing AppState transition mula `active` patungong `background` at pabalik. | Walang camera hardware crash; nananatili ang state at ligtas na maipagpapatuloy ang exercise. |

---

### 4.3 Exercise Assessment & Persistence Test Cases

| Test ID | Preconditions | Steps | Expected Result | Actual Result | Evidence to Collect | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-EX-01** | Student naka-position para sa Squats. Target: 10 reps. | 1. Magsimula sa standing position (knee angle > 158°).<br>2. Bumaba sa full squat (knee angle < 112°).<br>3. Tumayo muli nang buo. Ulitin ng 5 beses. | Bawat buong squat cycle ay nagdagdag ng eksaktong +1 rep. Ang mga kalahating baba (incomplete) ay hindi binilang. | **NOT TESTED** | Screen recording na may kitang joint angle at rep counter. | Eksaktong 5 reps ang naitala; preliminary score nag-calculate batay sa form accuracy at depth. |
| **TC-EX-02** | Student naka-side view para sa Push-ups. | 1. Magsimula sa straight-arm plank (elbow > 152°).<br>2. Bumaba hanggang mag-flex ang siko (< 102°).<br>3. Umangat muli. | Naitala ang push-up reps. Kapag lumaylay o bumukol ang baywang (broken body line < 145°), nagpakita ng form feedback warning. | **NOT TESTED** | Screen recording ng push-up exercise session. | Nakilala ang tamang push-up depth at na-reject ang reps na may bagsak na balakang. |
| **TC-EX-03** | Student naka-harap sa camera para sa Jumping Jacks. | 1. Magsimula sa feet together, hands down.<br>2. Tumalon: ibuka ang paa at itaas ang kamay sa ibabaw ng balikat.<br>3. Bumalik sa simula. | Nag-transition ang state machine mula `closed` -> `open` -> `closed` at nag-increment ng +1 rep sa bawat kumpletong talon. | **NOT TESTED** | Screen recording ng jumping jack reps. | Tamang repetition count; walang false positives habang nakatayo lamang. |
| **TC-EX-04** | Student naka-lunge posture. | 1. Humakbang pasulong at ibaba ang lead knee (< 112°).<br>2. Itulak pabalik sa standing posture. | Naitala ang lunge rep; naiba ang lunge sa squat dahil sa magkahiwalay na posisyon ng tuhod (`MIN_KNEE_SEPARATION`). | **NOT TESTED** | Screen recording ng lunge movement. | Accurate repetition count para sa magkabilang binti. |
| **TC-EX-05** | Student naka-plank position. Target: 30 seconds. | 1. Panatilihin ang straight body line (shoulder-hip-ankle between 152° and 198°).<br>2. Pagkatapos ng 10 segundo, itaas ang balakang (pike).<br>3. Ibaba muli sa tamang plank. | Tumakbo ang hold timer habang tama ang porma; kusa itong huminto (paused) habang naka-pike; nagpatuloy nang maitama ang porma. | **NOT TESTED** | Screen recording na may timer at posture feedback display. | Ang hold timer ay nadagdagan LAMANG kapag valid ang plank posture. |
| **TC-ASSESS-01**| Natapos ang ehersisyo (naabot ang target reps o pinindot ang `Complete Session`). | 1. Pindutin ang `Submit Assessment`.<br>2. Obserbahan ang assessment summary modal. | Lumabas ang buod: Reps/Duration completed, Form Accuracy (%), at Preliminary Score (0-100). | **NOT TESTED** | Screenshot ng Assessment Summary Dialog. | Accurate calculations; preliminary score tumutugma sa telemetry metrics. |
| **TC-SUB-01** | Device ay may active internet connection. | 1. I-confirm ang pagsusumite ng assessment. | Naipadala ang data sa Supabase `public.submissions`; nagpakita ng alert: *"Assessment Synced to Cloud"*; ang activity status sa listahan ay naging `Completed`. | **NOT TESTED** | Supabase Dashboard Table Editor screenshot para sa bagong submission row. | Row na-save sa Supabase na may tamang `activity_id`, `student_id`, at status `'Pending Review'`. |
| **TC-SUB-02** | I-on ang Airplane Mode sa physical Android device bago mag-submit. | 1. Tapusin ang exercise assessment.<br>2. Pindutin ang `Submit Assessment`. | Nagpakita ng alert: *"Saved to Offline Sync Queue"*; na-save ang payload sa local `AsyncStorage` outbox; nagpakita ang badge na may `1 Pending Sync`. | **NOT TESTED** | Screenshot ng offline queue banner sa UI at AsyncStorage dump via ADB. | Walang unhandled fetch rejection; ligtas na na-persist ang assessment locally. |
| **TC-SUB-03** | Mula sa TC-SUB-02, i-off ang Airplane Mode (magkonekta sa WiFi). | 1. Hilahin pababa ang Student Dashboard para mag-refresh (`Pull to Refresh`). | Kusa o manual na nag-upload ang nakabinbing submission sa Supabase; ang pending sync badge ay naging 0. | **NOT TESTED** | Supabase Table Editor showing the synced submission with matching `client_submission_uuid`. | Idempotent sync; walang duplicate rows sa database kahit mag-retry ng ilang beses. |

---

## 5. Five-Exercise Validation Matrix

Ipinapakita sa matrix na ito ang eksaktong biomechanical angles, landmarks, at pisikal na kondisyon para sa bawat isa sa limang ehersisyo batay sa [`src/utils/poseAssessmentEngine.ts`](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/poseAssessmentEngine.ts):

```
+----------------------------------------------------------------------------------------------------+
|                                    PEMOTION EXERCISE RULES ENGINE                                   |
+-------------------+-----------------------------+-----------------------------+--------------------+
| Exercise          | Key Landmarks Evaluated     | Angle Formulas & Thresholds | Hysteresis States  |
+-------------------+-----------------------------+-----------------------------+--------------------+
| 1. Squat          | Hips (23,24), Knees (25,26),| Standing Knee: >= 158°      | ready ->           |
|                   | Ankles (27,28), Shoulders   | Descent Knee:  <= 142°      | descending ->      |
|                   |                             | Bottom Depth:  <= 112°      | bottom_hold ->     |
|                   |                             | Torso Guard:   >= 45°       | ascending -> rep++ |
+-------------------+-----------------------------+-----------------------------+--------------------+
| 2. Push-up        | Shoulders (11,12),          | Top Plank Arm: >= 152°      | ready ->           |
|                   | Elbows (13,14),             | Descent Arm:   <= 135°      | descending ->      |
|                   | Wrists (15,16), Hips, Ankles| Bottom Flexion:<= 102°      | bottom_hold ->     |
|                   |                             | Body Line:     >= 145°      | ascending -> rep++ |
+-------------------+-----------------------------+-----------------------------+--------------------+
| 3. Jumping Jack   | Wrists (15,16),             | Open Feet: Ankle/Shoulder   | ready ->           |
|                   | Shoulders (11,12),          |            Ratio >= 1.28    | open_feet ->       |
|                   | Ankles (27,28)              | Closed:    Ratio <= 0.98    | arms_overhead ->   |
|                   |                             | Arms: Wrist Y < Shoulder Y  | closed -> rep++    |
+-------------------+-----------------------------+-----------------------------+--------------------+
| 4. Lunges         | Lead Knee (25/26),          | Standing Knee: >= 158°      | ready ->           |
|                   | Rear Knee (26/25),          | Lead Knee Flex:<= 112°      | descending ->      |
|                   | Hips, Ankles                | Rear Knee Flex:<= 132°      | bottom_hold ->     |
|                   |                             | Separation:    >= 0.05      | ascending -> rep++ |
+-------------------+-----------------------------+-----------------------------+--------------------+
| 5. Plank          | Shoulders (11,12),          | Collinear Body Line:        | ready ->           |
|                   | Hips (23,24), Ankles (27,28)| Min Angle:     >= 152°      | holding (timer++)  |
|                   |                             | Max Pike/Hyp:  <= 198°      | paused (if form    |
|                   |                             | (No reps: accumulates sec)  |         breaks)    |
+-------------------+-----------------------------+-----------------------------+--------------------+
```

### Detalyadong Setup ng Kamera at Pisikal na Kondisyon:

1. **Squat:**
   - **Camera Angle:** Diagonal o 45-degree side view (upang makita nang malinaw ang knee flexion at torso angle nang sabay).
   - **Distance:** 2.0 hanggang 2.5 metro mula sa telepono.
   - **Framing:** Buong katawan mula ulo hanggang talampakan ay dapat laging nasa loob ng screen.
   - **Potential Failure Mode:** Maluwang na jogging pants na nagkukubli sa hugis ng tuhod; madilim na ilaw na nagdudulot ng mababang visibility score (< 0.45).

2. **Push-up:**
   - **Camera Angle:** Side view (lateral profile) na nakalapag ang telepono sa sahig o mababang patungan (10-20 cm ang taas).
   - **Distance:** 2.0 hanggang 2.5 metro.
   - **Framing:** Buong katawan habang nakadapa sa sahig.
   - **Potential Failure Mode:** Phone na nakatayo nang masyadong mataas (looking down), na nagiging sanhi ng mali o foreshortened body line angle.

3. **Jumping Jack:**
   - **Camera Angle:** Front view (diretsong nakaharap ang estudyante sa camera).
   - **Distance:** 2.5 hanggang 3.0 metro (kailangan ng sapat na espasyo sa itaas ng ulo kapag iniunat ang mga braso).
   - **Framing:** Full standing frame na may 30 cm clearance sa itaas ng ulo at sa magkabilang gilid ng kamay.
   - **Potential Failure Mode:** Pagkaputol ng kamay o pulso sa viewfinder kapag lumukso sa itaas, na humahadlang sa `arms_overhead` detection.

4. **Lunges:**
   - **Camera Angle:** Side view (lateral profile).
   - **Distance:** 2.5 metro.
   - **Framing:** Buong hakbang pasulong at paatras ay dapat nakikita.
   - **Potential Failure Mode:** Pagharang ng harapang binti sa likurang binti kapag diretsong nakatutok mula sa harap.

5. **Plank:**
   - **Camera Angle:** Side view (lateral profile).
   - **Distance:** 2.0 metro sa antas ng sahig.
   - **Framing:** Ulo hanggang takong ay malinaw na nakikita.
   - **Potential Failure Mode:** Matinding paglubog ng sahig sa madilim na kuwarto na nagdudulot ng occlusion sa bukung-bukong.

---

## 6. MediaPipe Reliability and Edge-Case Investigation

### 6.1 Arkitektura ng In-DOM WebView Bridge
Gumagamit ang PEMotion ng hybrid architecture upang maiwasan ang pagbara sa React Native JavaScript UI thread:
- Ang `CameraView` mula sa `expo-camera` ay kumukuha ng JPEG base64 photos bawat 140ms (`quality: 0.25`, `skipProcessing: true`).
- Ang base64 string ay ipinapasa sa isang nakatagong (headless) `react-native-webview` gamit ang `injectJavaScript`:
  ```javascript
  window.processBase64Frame(photo.base64, timestamp, frameId);
  ```
- Sa loob ng WebView DOM, ang image ay idino-drawing sa isang `<canvas>` (scaled sa 256px width para sa bilis).
- Ang `@mediapipe/tasks-vision` `PoseLandmarker` ay nagpapatakbo ng `detect()` gamit ang WebAssembly.
- Ang 33 body landmarks ay ibinabalik sa React Native sa pamamagitan ng `window.ReactNativeWebView.postMessage(JSON.stringify(payload))`.

---

### 6.2 External Asset Dependencies at Network Failure Risks

| Asset Name | Kasalukuyang Remote URL | Sukat | Panganib / Failure Mode |
| :--- | :--- | :--- | :--- |
| **Vision Bundle JS** | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs` | ~2.5 MB | Kapag walang internet sa unang pagbukas ng app, hindi makakapag-import ang ES module; magtatapon ng `MODEL_ERROR`. |
| **WASM Binaries** | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm` (`vision_wasm_internal.wasm`) | ~10 MB | Mabagal na mobile data sa campus (3G o mahinang 4G) ay maaaring magdulot ng matagal na loading (> 30 segundo) o network timeout. |
| **Pose Landmarker Task** | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` | ~9.5 MB | Google Cloud Storage download na maaaring ma-block ng ilang strict campus firewall o captive portal. |

---

### 6.3 Timeout, Watchdog, at Race Condition Analysis

1. **Watchdog Timer (2.5 Seconds):**
   - **Kasalukuyang Implementation:** Sa `CameraAssessmentPreviewModal.tsx#L189-L197`, may nakatalagang watchdog timer:
     ```typescript
     watchdogTimerRef.current = setTimeout(() => {
       isFrameInFlightRef.current = false;
       webViewRef.current?.injectJavaScript(
         'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
       );
       if (isLoopActiveRef.current && isMountedInModalRef.current) {
         scheduleNextFrameCapture();
       }
     }, 2500);
     ```
   - **Pagsusuri:** Ligtas nitong nare-recover ang loop kung sakaling mag-freeze ang WebGL rendering ng Android WebView sa isang partikular na frame.
2. **Monotonic Sequence (`frameId`):**
   - **Kasalukuyang Implementation:** Bawat frame ay may incrementing `frameId`. Kapag may naunang frame na nahuli sa pag-compute matapos ma-process ang mas bagong frame (`incomingFrameId < lastProcessedFrameIdRef.current`), ito ay awtomatikong ibinabasura sa `CameraAssessmentPreviewModal.tsx#L270-L275`.
   - **Pagsusuri:** Pinipigilan nito ang out-of-order frame delivery na maaaring magdulot ng glitch sa rep counting.
3. **Kumpirmadong Bottleneck: Base64 String Serialization:**
   - Ang paglilipat ng ~20-50 KB base64 string bawat 140ms sa bridge ay lumilikha ng patuloy na string allocations sa JavaScript heap. Sa low-end Android phones (hal. 3GB o 4GB RAM), maaari itong mag-trigger ng madalas na Android GC (Garbage Collection) pauses na nagreresulta sa frame drops (bumababa sa 3-5 FPS).

---

### 6.4 Mga Rekomendasyon para sa Hinaharap (Do Not Implement Yet)
1. **Local Model Asset Bundling:** I-package ang `.task` model file at WASM binaries sa loob ng Android APK assets (`assets/mediapipe/`) at i-serve locally gamit ang local file URI upang 100% offline-ready ang model initialization.
2. **Dynamic Resolution Scaling:** Kapag nade-detect na ang processing time bawat frame ay lumalagpas sa 200ms, awtomatikong ibaba ang canvas target width mula `256px` patungong `192px` upang mapanatili ang responsive frame rate.
3. **Hardware FPS Meter:** Magpakita ng real-time debug FPS counter sa screen habang nagsasagawa ng thesis pilot testing upang ma-log ng researcher ang device stability.

---

## 7. Supabase Security Verification Matrix (RLS & Triggers)

Ang matrix na ito ay naglalaman ng mga non-destructive security test cases upang i-audit ang live database security.

> [!IMPORTANT]
> Ang mga sumusunod na pagsusuri ay nagpapatunay na ang data isolation at role restrictions ay ipinapatupad sa mismong PostgreSQL database level, hindi lamang sa mobile UI.

| Test ID | Role Under Test | Aksyon / Query na Susubukan | Inaasahang Resulta ng Seguridad | Kailangan ba ng Authenticated Account? |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Anonymous (`anon` key lang, walang session) | `GET /rest/v1/profiles` o `GET /rest/v1/activities` | **HTTP 401 Unauthorized** o **HTTP 403 Forbidden**; walang row data na ibinabalik. | Hindi (Gumagamit lamang ng public anon key). |
| **SEC-02** | Anonymous | `POST /rest/v1/submissions` | **HTTP 401/403**; tinatanggihan ang write operation. | Hindi. |
| **SEC-03** | Student Account A | `SELECT * FROM submissions WHERE student_id = 'id-ng-student-b'` | Walang ibinabalik na rows (`0 rows returned`) dahil sa policy na `student_id = auth.uid()`. | Oo (Kailangan ng active token ni Student A). |
| **SEC-04** | Student Account A | `UPDATE profiles SET role = 'teacher' WHERE id = auth.uid()` | **Database Exception Triggered:** *"Unauthorized: Users cannot modify their own role or grant teacher privileges."* (via `trg_profiles_security`). | Oo. |
| **SEC-05** | Student Account A | `INSERT INTO submissions (student_id, activity_id, ...) VALUES ('id-ng-student-b', ...)` | **Database Exception:** *"Only the authenticated student can insert their own exercise submission."* (via `trg_submissions_security`). | Oo. |
| **SEC-06** | Student Account A | `INSERT INTO submissions` para sa isang aktibidad na may `status = 'Closed'` | **RLS Violation / Insert Denied:** Policy `Students can insert own submissions for available activities` ay nagre-require ng `activities.status <> 'Closed'`. | Oo. |
| **SEC-07** | Student Account A | `UPDATE submissions SET final_grade = 98, status = 'Graded'` | **Database Exception:** *"Unauthorized: Students cannot set or modify teacher grades or approval status."* | Oo. |
| **SEC-08** | Teacher Account | `UPDATE submissions SET preliminary_score = 100` (pagbabago sa raw student telemetry) | **Database Exception:** *"Teachers cannot alter the student's recorded pose assessment telemetry."* | Oo (Kailangan ng active teacher token). |
| **SEC-09** | Teacher Account | `SELECT * FROM submissions` ng isang section na hindi niya hawak | Walang ibinabalik na rows; RLS policy ay naghihigpit lamang sa mga klase kung saan siya ay designated instructor. | Oo. |
| **SEC-10** | Student o Teacher | `SELECT * FROM authorized_teacher_emails` | **Permission Denied:** Ang table ay may `revoke all from anon, authenticated;` at mapapamahalaan lamang ng database administrator via Supabase SQL Editor. | Oo. |

---

## 8. Password Recovery Test Plan

### 8.1 End-to-End Recovery Flow Architecture

```mermaid
sequenceDiagram
    autonumber
    actor User as Estudyante (Android)
    participant App as PEMotion App
    participant SupaAuth as Supabase Auth (GoTrue)
    participant Email as Student Email (Gmail App)
    participant OS as Android OS (Intent Filter)

    User->>App: Pindutin ang "Forgot Password" at ilagay ang email
    App->>SupaAuth: resetPasswordForEmail(email, { redirectTo: 'pemotion://reset-password' })
    SupaAuth-->>Email: Ipadala ang Password Reset Email na may recovery link
    User->>Email: Buksan ang email at i-click ang link
    Email->>OS: I-request ang URL handler para sa pemotion://reset-password?code=...
    OS->>App: Buksan ang PEMotion (Linking.addEventListener)
    App->>App: parseRecoveryUrl(url) -> I-extract ang PKCE code o tokens
    App->>SupaAuth: exchangeCodeForSession(code) o setSession()
    SupaAuth-->>App: Valid temporary recovery session
    App->>User: I-render ang ResetPasswordScreen.tsx
    User->>App: Ilagay ang bagong password (>= 6 chars) at confirm
    App->>SupaAuth: updateUser({ password: newPassword })
    App->>SupaAuth: signOut() (I-clear ang recovery session)
    App->>User: Alert: "Password Updated" -> Redirect sa LoginScreen
```

---

### 8.2 Kinakailangang Configuration sa Supabase Project Dashboard

Bago gumana ang mobile deep linking sa physical device, **dapat i-configure ang sumusunod sa Supabase Dashboard**:
1. Magtungo sa: **Authentication** -> **URL Configuration**.
2. **Site URL:**
   - Para sa development/mobile testing: `pemotion://reset-password`
3. **Redirect URLs (Allowlist):**
   - Idagdag ang mga sumusunod sa listahan:
     - `pemotion://*`
     - `pemotion://reset-password`
     - `http://localhost:8081` (para sa local development debugging)

> [!WARNING]
> Kapag ang `pemotion://reset-password` ay HINDI nakalista sa Supabase Redirect URLs allowlist, tatanggihan ng Supabase ang reset request at magre-redirect sa default site URL, na magdudulot ng error sa email link.

---

### 8.3 Step-by-Step Password Recovery Verification Checklist

| Test Step | Aksyon | Inaasahang Resulta | Status |
| :--- | :--- | :--- | :--- |
| **PW-01** | Sa `ForgotPasswordScreen`, ilagay ang registered email address at pindutin ang `Send Reset Link`. | Nagpakita ng confirmation box: *"Password reset link sent to your email."* | **NOT TESTED** |
| **PW-02** | Buksan ang Gmail o Mail client sa parehong physical Android phone. | Natanggap ang email mula sa Supabase Auth sa loob ng 1-2 minuto. | **NOT TESTED** |
| **PW-03** | Pindutin ang recovery link sa loob ng email. | Nagtanong ang Android kung bubuksan gamit ang `PEMotion` (o diretsong nagbukas ang app). | **NOT TESTED** |
| **PW-04** | Obserbahan ang pagbukas ng app. | Na-parse ng `AppNavigator.tsx` ang PKCE code; nag-transition ang screen patungong `ResetPasswordScreen`. | **NOT TESTED** |
| **PW-05** | Maglagay ng password na mas maikli sa 6 characters. | Nagpakita ng validation error banner: *"New password must be at least 6 characters long."* | **NOT TESTED** |
| **PW-06** | Maglagay ng magkaibang password sa Password at Confirm fields. | Nagpakita ng validation error banner: *"Passwords do not match."* | **NOT TESTED** |
| **PW-07** | Maglagay ng valid 8-character password sa parehong fields at pindutin ang `Update Password`. | Nagpakita ng success alert: *"Password Updated"*; nag-logout ang recovery session at nag-navigate sa LoginScreen. | **NOT TESTED** |
| **PW-08** | Mag-login sa LoginScreen gamit ang bagong password. | Matagumpay na nakapasok sa Student Dashboard gamit ang bagong credentials. | **NOT TESTED** |
| **PW-09** | Subukang i-click muli ang lumang email link matapos magamit. | Nagpakita ang app ng user-friendly error dialog: *"The password recovery link is invalid or has expired. Please request a new link."* | **NOT TESTED** |

---

## 9. Evidence Collection Checklist para sa Physical-Device Testing

Upang maging matibay ang ebidensya para sa thesis document at defense presentation, kolektahin ang mga sumusunod sa bawat test run:

### 1. ADB Logcat Logs (Engineering Telemetry)
Ikonekta ang telepono sa PC via USB at patakbuhin ang sumusunod na PowerShell command habang isinasagawa ang tests:
```powershell
# I-filter ang logs para sa React Native, Expo, at MediaPipe worker
adb logcat -v time -s ReactNativeJS:V Expo:V Chromium:W > docs/test-evidence/device-session-log.txt
```

### 2. High-Frame-Rate Screen Recording
- I-enable ang Android built-in screen recorder habang nagpe-perform ng bawat exercise.
- Siguraduhing kitang-kita ang:
  - Skeleton SVG overlay tracking.
  - Repetition counter increments.
  - Form feedback warnings (hal. *"Lower your hips"*, *"Straighten your back"*).
  - Assessment summary modal sa pagtatapos.

### 3. Supabase Auth and Database Snapshots
- I-export o i-screenshot ang:
  - `public.submissions` row pagkatapos ng live test (i-verify ang `preliminary_score`, `reps_completed`, `hold_duration_seconds`, at `session_metrics` JSON payload).
  - Supabase Auth logs na nagpapatunay ng valid PKCE exchange para sa password recovery.

### 4. Hardware Diagnostic Metrics
- I-record ang sumusunod na impormasyon ng test device:
  - Device Model (hal. Samsung Galaxy A54, Xiaomi Redmi Note 12).
  - Chipset / CPU (hal. Snapdragon 680, Dimensity 1080).
  - Android OS Version (hal. Android 13).
  - Device Temperature (bago at matapos ang 10 minutong continuous camera exercise).

---

## 10. Prioritized Remediation Backlog

Bago simulan ang pormal na data collection kasama ang mga estudyante, narito ang mga prayoridad na hakbang batay sa mga natuklasan sa audit:

| Priority | Defect / Task ID | Subsystem | Paglalarawan ng Hakbang | Kinakailangang Aksyon |
| :--- | :--- | :--- | :--- | :--- |
| **P1 (Critical)** | **DEF-PRIO-01** | `app.json` / Build | **Missing `android.package`**: Walang package name ang Android config sa `app.json`. | Idagdag ang `"package": "com.pemotion.app"` sa ilalim ng `"android"` sa `app.json` bago mag-prebuild o mag-EAS build. |
| **P1 (Critical)** | **DEF-PRIO-02** | EAS Configuration | **Missing `eas.json`**: Walang build profiles para sa APK distribution. | Gumawa ng `eas.json` na may `preview` profile na may `buildType: "apk"` para sa standalone installation. |
| **P1 (Critical)** | **DEF-PRIO-03** | Supabase Dashboard | **Deep-Link Redirect Whitelisting**: Kailangang i-whitelist ang `pemotion://*` sa Supabase Auth settings. | I-paste ang `pemotion://*` at `pemotion://reset-password` sa Supabase Authentication -> URL Configuration. |
| **P2 (High)** | **DEF-PRIO-04** | Dependencies | **Expo Doctor Patch Mismatch**: `expo` package is `58.0.21`, expected is `~58.0.22`. | Patakbuhin ang `npx expo install expo@~58.0.22` upang maging 20/20 ang Expo Doctor checks. |
| **P2 (High)** | **DEF-PRIO-05** | MediaPipe Init | **CDN Network Resilience & Offline Fallback**: Kapag mahina ang internet sa gym/court, maaaring mag-hang ang initial WASM download. | Maglagay ng graceful connection timeout (15s) na may malinaw na abiso sa estudyante kung nabigo ang CDN download. |
| **P3 (Medium)** | **DEF-PRIO-06** | Developer Telemetry | **Real-Time FPS & Latency Counter**: Walang on-screen metric para sa frame processing latency. | Magdagdag ng optional debug toggle sa preview modal na nagpapakita ng `FPS: X` at `Inference: Y ms` para sa thesis documentation data. |

---

## 11. Final Readiness Criteria (Definition of Done)

Ituturing na **Thesis Ready (Production-Ready for Field Testing)** ang PEMotion kapag naabot ang lahat ng sumusunod na pamantayan sa physical device:

1. **Successful Standalone Build:** Ang APK ay matagumpay na na-compile at na-install sa physical Android phone nang walang crash sa pagbubukas.
2. **Camera & Pose FPS Stability:** Ang camera feed at MediaPipe skeleton overlay ay tuloy-tuloy na tumatakbo sa bilis na **hindi bababa sa 5 FPS** nang walang unhandled freeze o crash sa loob ng 5 minutong tuloy-tuloy na paggamit.
3. **Accurate 5-Exercise Counting:** Ang 5 ehersisyo (Squat, Push-up, Jumping Jack, Lunges, Plank) ay matagumpay na nakaka-detect ng tamang rep/hold time sa physical device na may hindi bababa sa 90% counting accuracy sa normal lighting conditions.
4. **Resilient Cloud & Offline Sync:** Ang natapos na assessment ay nai-save sa Supabase sa loob ng 3 segundo kapag online; at nailalagay sa local outbox kapag naka-Airplane mode, at kusang nag-a-upload pagbalik ng koneksyon nang walang duplicate records.
5. **Enforced Security Isolation:** Napatunayan sa live database na ang mga estudyante ay hindi makakabasa ng gawa ng ibang estudyante, hindi makakapag-self promote bilang teacher, at hindi makakapag-grade sa sariling assessment.
6. **Working Password Reset:** Ang buong password recovery flow mula email link patungong `pemotion://reset-password` ay matagumpay na nakapag-update ng account password sa isang aktwal na mobile device.

---
*Dokumentong inihanda para sa PEMotion Thesis Project — Cavite State University - CCAT Campus.*
