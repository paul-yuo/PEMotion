# PEMotion: From-Scratch Development, Architecture, and Engineering Guide
**A Comprehensive Technical Manual & Step-by-Step Tutorial for Thesis Developers**

* **Project Name:** PEMotion (Physical Education Activity Management and Exercise Assessment Using MediaPipe Pose Estimation)
* **Institution:** Cavite State University – CCAT Campus
* **Target Audience:** College Thesis Students, Junior Mobile Developers, Academic Advisers, and Technical Panelists
* **Author:** Senior Full-Stack Software Engineer, Mobile Architect & Technical Mentor
* **Version:** 1.0.0 (Production Architecture Baseline)
* **Date:** October 2026

---

## Table of Contents

1. [Chapter 1: PEMotion Project Introduction](#chapter-1-pemotion-project-introduction)
2. [Chapter 2: Programming Languages Used](#chapter-2-programming-languages-used)
3. [Chapter 3: Frameworks, Libraries, Tools, and Services](#chapter-3-frameworks-libraries-tools-and-services)
4. [Chapter 4: Development Environment Setup](#chapter-4-development-environment-setup)
5. [Chapter 5: Project Folder Structure](#chapter-5-project-folder-structure)
6. [Chapter 6: Application Architecture](#chapter-6-application-architecture)
7. [Chapter 7: Application Startup and Navigation](#chapter-7-application-startup-and-navigation)
8. [Chapter 8: Authentication and Account Recovery](#chapter-8-authentication-and-account-recovery)
9. [Chapter 9: Database and Supabase Backend](#chapter-9-database-and-supabase-backend)
10. [Chapter 10: Student Features and Workflow](#chapter-10-student-features-and-workflow)
11. [Chapter 11: Teacher Features and Workflow](#chapter-11-teacher-features-and-workflow)
12. [Chapter 12: MediaPipe and Computer Vision Pipeline](#chapter-12-mediapipe-and-computer-vision-pipeline)
13. [Chapter 13: Exercise Assessment Algorithms](#chapter-13-exercise-assessment-algorithms)
14. [Chapter 14: Important Technical Decisions](#chapter-14-important-technical-decisions)
15. [Chapter 15: UI, Styling, and Design System](#chapter-15-ui-styling-and-design-system)
16. [Chapter 16: Environment Variables and Configuration](#chapter-16-environment-variables-and-configuration)
17. [Chapter 17: Testing and Quality Assurance](#chapter-17-testing-and-quality-assurance)
18. [Chapter 18: Debugging and Troubleshooting](#chapter-18-debugging-and-troubleshooting)
19. [Chapter 19: Rebuilding PEMotion From Scratch (The 13-Phase Roadmap)](#chapter-19-rebuilding-pemotion-from-scratch)
20. [Chapter 20: Deployment and Physical-Device Testing](#chapter-20-deployment-and-physical-device-testing)
21. [Chapter 21: Security, Limitations, and Technical Debt](#chapter-21-security-limitations-and-technical-debt)
22. [Chapter 22: Glossary for Beginners](#chapter-22-glossary-for-beginners)
23. [Chapter 23: Learning Roadmap for the Developer](#chapter-23-learning-roadmap-for-the-developer)

---

# Chapter 1: PEMotion Project Introduction

### 1.1 Ano ang PEMotion?
Ang **PEMotion** ay isang mobile application na binuo upang magsilbing tulay sa pagitan ng mag-aaral at guro sa asignaturang Physical Education (PE) sa kolehiyo. Sa tradisyunal na setup, ang pagpasa ng PE practical exam o physical fitness test ay nangangailangan ng personal na pagpapakita sa klase (face-to-face demonstration) o kaya naman ay pagre-record ng video gamit ang smartphone at pag-upload nito sa Google Drive o Facebook Group.

Ang lumang prosesong ito ay may tatlong malalaking problema:
1. **Subjectivity at Human Fatigue:** Kapag ang guro ay may 300 estudyante at bawat isa ay may 2-minutong video, aabutin siya ng 10 oras sa panonood lamang. Dahil sa pagod, maaaring maging inconsistent o bias ang pagbibigay ng marka.
2. **Bandwidth at Storage Overhead:** Ang pag-upload ng high-resolution videos ay magastos sa mobile data ng mga estudyante at mabilis mapuno ang cloud storage ng unibersidad.
3. **Delayed Feedback:** Hindi agad nalalaman ng estudyante kung tama ba ang kanyang posture habang nag-e-ehersisyo. Kadalasan ay graded na ang assignment bago pa maitama ang maling form, na maaaring magdulot ng injury o muscle strain.

### 1.2 Paano Ito Nireresolba ng PEMotion?
Nireresolba ng PEMotion ang mga suliraning ito sa pamamagitan ng **On-Device Computer Vision** gamit ang **Google MediaPipe Pose Landmarker**:
* **Real-time Posture Analysis:** Hindi kailangang mag-upload ng mabibigat na video files. Ang mismong camera feed ng mobile phone ang nagde-detect ng 33 body coordinates (shoulders, elbows, hips, knees, ankles) nang real-time sa device.
* **Instant Audio & Visual Feedback:** Habang nag-i-squat o nagpu-push up ang estudyante, sinasabi agad ng application kung kulang ang lalim (depth) o kung lumalundo ang likod.
* **Compact Telemetry Submissions:** Sa halip na 50 MB video file, ang ipinapadala sa cloud database ay isang maliit na JSON payload (humigit-kumulang 2 KB) na naglalaman ng mathematical metrics: bilang ng repetitions, valid hold duration, average joint angles, at posture accuracy percentage.
* **Structured Teacher Grading Dashboard:** Nakikita ng guro ang computed score kasama ang performance metrics at summary ng bawat estudyante, na maaari niyang i-review, lagyan ng qualitative feedback, at i-finalize.

### 1.3 Intended Users at Kanilang Roles
Mayroong dalawang primaryang uri ng user ang PEMotion:
1. **Student (Mag-aaral):**
   * Nakakakita ng listahan ng activities na nakatalaga sa kanilang section (hal. *BSIT 1A - PE 1*).
   * Nagsasagawa ng exercise assessment gamit ang front o back camera.
   * Nakakatanggap ng real-time posture feedback at automated preliminary grade.
   * Nakakapag-submit ng assessment records sa Supabase backend.
   * Nakakatingin ng kanilang submissions, approved grades, at teacher remarks.
2. **Teacher / Faculty (Guro o Instructor):**
   * Nakakapagtalaga ng bagong exercise activities para sa partikular na section na may takdang petsa (due date) at structured targets (hal. 20 repetitions o 30 seconds hold).
   * Nakakapagsala (filter) ng submissions ayon sa hawak nilang sections.
   * Nakakapag-review ng assessment telemetry, naglalagay ng official final grade, at nagbibigay ng customized advice.
   * Nakakapag-manage ng status ng activity (`Ongoing` kung bukas pa, o `Closed` kapag lumipas na ang deadline).

### 1.4 System Overview Diagram

```mermaid
flowchart TD
    subgraph Client ["Client Device (Android Mobile Phone)"]
        UI["React Native User Interface (Screens & Navigation)"]
        Camera["Expo Camera View (RGB Frame Capture)"]
        WebViewWorker["Isolated WebView Sandbox (MediaPipe Tasks Vision WASM)"]
        Engine["ExercisePoseAnalyzer (Angle Math, Smoothing & Rep Counter)"]
    end

    subgraph Backend ["Cloud Infrastructure (Supabase)"]
        Auth["Supabase Auth (JWT, PKCE Password Recovery)"]
        Postgres[("PostgreSQL 15 Database (RLS Enforced)")]
        Tables["Tables: profiles, classes, class_memberships, activities, submissions"]
    end

    Camera -->|"Base64 Image Frame"| WebViewWorker
    WebViewWorker -->|"33 2D/3D Body Landmarks"| Engine
    Engine -->|"Real-time Feedback & Metrics"| UI
    UI -->|"Persist Assessment Telemetry (JSON)"| Postgres
    Auth -->|"Session Management & Role Verification"| UI
```

---

# Chapter 2: Programming Languages Used

Hindi lamang iisang programming language ang ginagamit sa modernong software system. Sa PEMotion, bawat wika ay pinili batay sa specific na pangangailangan ng arkitektura.

| Language | Actual Usage sa PEMotion | Halimbawa ng File sa Repo | Bakit Ito ang Ginamit? |
| :--- | :--- | :--- | :--- |
| **TypeScript** | Buong mobile app logic, navigation, state management, components, and pose analyzer | [src/utils/poseAssessmentEngine.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/poseAssessmentEngine.ts) | Nagbibigay ng strict type checking bago pa i-run ang code, kaya naiiwasan ang runtime crashes tulad ng `undefined is not an object`. |
| **JavaScript (ES Modules)** | MediaPipe Tasks Vision browser worker script na tumatakbo sa loob ng WebView | [src/utils/mediapipePoseHtml.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/mediapipePoseHtml.ts) | Kailangan para sa dynamic browser execution kung saan naglo-load ang external WebAssembly (WASM) bundles sa DOM canvas. |
| **SQL (PostgreSQL Dialect)** | Database tables, Foreign Keys, Triggers, Functions, at Row Level Security (RLS) policies | [supabase/migrations/20261029000001_pemotion_phase3_schema_and_rls.sql](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/supabase/migrations/20261029000001_pemotion_phase3_schema_and_rls.sql) | Wika ng relational database para sa mabilis na paghahanap, relational integrity, at security rules direkta sa database layer. |
| **HTML5** | WebView worker markup template | [src/utils/mediapipePoseHtml.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/mediapipePoseHtml.ts) | Nagbibigay ng headless DOM environment na may `<canvas>` element na kailangan ng MediaPipe para sa WebGL rendering. |
| **CSS (Inlined via React Native StyleSheet & HTML)** | Visual styling, layout, typography, at colors | [src/constants/theme.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/constants/theme.ts) | Nagdedepina ng hitsura ng application batay sa Flexbox layout algorithm. |

### 2.1 Pagkakaiba ng Programming Language at Framework
* **Programming Language:** Ito ang mismong wika at syntax na naiintindihan ng computer (halimbawa: TypeScript, JavaScript, SQL). Ito ang nagtatakda kung paano mag-declare ng variables (`const`, `let`), paano gumawa ng loops (`for`, `while`), at paano mag-define ng functions.
* **Framework:** Ito ay isang koleksyon ng pre-written code, architectural rules, at design patterns na binuo sa ibabaw ng isang programming language (halimbawa: **React Native** at **Expo**). Ang framework ang nagbibigay ng ready-to-use building blocks tulad ng buttons, navigation screens, at camera access para hindi natin kailangang isulat ang mga ito mula sa simula sa bawat operating system.

### 2.2 Bakit TypeScript at Hindi Pure JavaScript?
Ang pure JavaScript ay isang *dynamically-typed language*. Ibig sabihin, ang isang variable ay maaaring maging numero ngayon, at mamaya ay maging string:
```javascript
// Pure JavaScript (Delikado sa Production)
let target = 20;
target = "twenty"; // Papayag ang JavaScript!
console.log(target / 2); // Magiging NaN (Not a Number) sa runtime!
```
Sa PEMotion, kung ang `targetCount` ay maging `undefined` o `string`, masisira ang rep-counting algorithm habang nag-e-ehersisyo ang estudyante. Sa **TypeScript**, mayroon tayong *static type checking*:
```typescript
// TypeScript sa PEMotion (Safe at Mahigpit)
interface Activity {
  id: string;
  exerciseType: 'Squat' | 'Push-up' | 'Jumping Jack' | 'Lunges' | 'Plank';
  targetValue: number;
}
```
Kapag may nagtangkang magpasa ng maling data type o maling pangalan ng exercise, **hindi magko-compile ang code** at ipapakita agad ng compiler ang error sa developer bago pa mailabas ang application sa mga estudyante.

---

# Chapter 3: Frameworks, Libraries, Tools, and Services

Sa pagbuo ng PEMotion mula sa simula, hindi natin inimbento ang bawat gulong. Gumamit tayo ng mga industriyal na open-source libraries at cloud platforms.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PEMotion Tech Stack                             │
├──────────────────────────┬─────────────────────────────┬───────────────┤
│ Frontend Mobile Stack    │ Computer Vision & Native    │ Cloud Backend │
│ • React Native (0.88.1)  │ • MediaPipe Tasks Vision    │ • Supabase    │
│ • Expo SDK (58.0.21)     │ • React Native WebView      │ • PostgreSQL  │
│ • TypeScript (5.9.3)     │ • Expo Camera               │ • RLS Policies│
│ • React Native SVG       │ • Expo Vector Icons         │ • PostgREST   │
└──────────────────────────┴─────────────────────────────┴───────────────┘
```

### 3.1 Detalyadong Pagsusuri ng Bawat Teknolohiya

#### 1. React Native (`0.88.1`)
* **Ano ito:** Isang open-source framework mula sa Meta para sa cross-platform mobile development gamit ang React paradigm.
* **Bakit ginagamit sa PEMotion:** Pinapayagan tayo nitong magsulat ng code gamit ang TypeScript at i-render ito gamit ang native Android UI controls (tulad ng `android.view.View` at `android.widget.TextView`) sa halip na isang mabagal na web wrapper.
* **Problemang nireresolba:** Hindi natin kailangang magsulat ng hiwalay na Java/Kotlin codebase para sa Android at hiwalay na Swift codebase para sa iOS.

#### 2. Expo SDK (`58.0.21`)
* **Ano ito:** Isang comprehensive ecosystem at tooling suite na binuo sa ibabaw ng React Native.
* **Bakit ginagamit sa PEMotion:** Nagbibigay ito ng standardized, battle-tested native modules tulad ng `expo-camera`, `expo-status-bar`, at `expo-font`, kasama ang zero-config build tools.
* **Problemang nireresolba:** Sa lumang React Native, ang pag-configure ng native Android camera permissions sa `AndroidManifest.xml` at `build.gradle` ay madalas magdulot ng build breakages. Sa Expo, pinapamahalaan ito ng declarative configuration sa `app.json`.

#### 3. Supabase
* **Ano ito:** Isang open-source Backend-as-a-Service (BaaS) platform na binuo sa ibabaw ng PostgreSQL.
* **Bakit ginagamit sa PEMotion:** Pinapamahalaan nito ang user authentication (email/password, password recovery, session tokens) at nagbibigay ng instant auto-generated REST APIs sa pamamagitan ng PostgREST library.
* **Problemang nireresolba:** Tinatanggal nito ang pangangailangang gumawa, mag-host, at mag-maintain ng hiwalay na Node.js/Express backend server para sa database queries at authentication sessions.

#### 4. PostgreSQL 15
* **Ano ito:** Isang enterprise-grade, open-source object-relational database management system (ORDBMS).
* **Bakit ginagamit sa PEMotion:** Nagbibigay ng mahigpit na relational data constraints (Primary Keys, Foreign Keys, Unique Constraints) at sumusuporta sa **Row Level Security (RLS)**.
* **Problemang nireresolba:** Tinitiyak na ang datos tulad ng grades at submissions ay hindi magkakaron ng orphan records o duplicate submissions sa pamamagitan ng database-level unique indexes (hal. `UNIQUE (activity_id, student_id)`).

#### 5. Google MediaPipe Tasks Vision (`@mediapipe/tasks-vision 0.10.14`)
* **Ano ito:** Isang high-performance on-device machine learning library mula sa Google Research para sa computer vision tasks.
* **Bakit ginagamit sa PEMotion:** Nagsasagawa ito ng **Pose Landmarker** detection gamit ang lightweight neural network (`pose_landmarker_lite.task`) na tumatakbo sa pamamagitan ng WebAssembly (WASM) at GPU WebGL acceleration.
* **Problemang nireresolba:** Nagbibigay ng real-time 33-point body skeleton tracking nang hindi nangangailangan ng high-end cloud GPU server para sa video inference.

#### 6. React Native WebView (`14.0.1`)
* **Ano ito:** Isang native component na nag-e-embed ng isang standalone web browser engine (Android Chromium WebView) sa loob ng React Native application.
* **Bakit ginagamit sa PEMotion:** Ang official MediaPipe Tasks Vision JavaScript library ay nangangailangan ng browser DOM APIs (`HTMLCanvasElement`, `WebGLRenderingContext`, `ImageData`) na wala sa karaniwang React Native runtime. Sa pamamagitan ng WebView, nagkakaroon tayo ng isolated sandbox para patakbuhin ang MediaPipe.
* **Problemang nireresolba:** Pinipigilan nito ang heavy WASM math na i-freeze ang 60 FPS mobile UI thread dahil tumatakbo ang WebView sa sarili nitong proseso.

#### 7. AsyncStorage (`@react-native-async-storage/async-storage 2.2.0`)
* **Ano ito:** Isang unencrypted, asynchronous, persistent key-value storage system para sa React Native.
* **Bakit ginagamit sa PEMotion:** Ginagamit ito ng Supabase client upang i-save ang JWT authentication tokens sa local storage ng cellphone, upang hindi kailangang mag-login muli ng estudyante sa tuwing bubuksan ang app. Ginagamit din ito para sa local offline outbox caching.

---

# Chapter 4: Development Environment Setup

Bago magsimulang mag-code, kinakailangang maihanda ang computer gamit ang tamang versions ng software development kits (SDKs) at package managers.

### 4.1 System Prerequisites
1. **Operating System:** Windows 10/11, macOS, o Linux.
2. **Node.js:** Bersyong **LTS (Long Term Support) v20.x o v22.x** (inirerekomenda ang v20.18.0 o mas bago).
3. **Package Manager:** `npm` (kasama sa Node.js) o `bun`.
4. **Git:** Command-line version control system.
5. **Code Editor:** Antigravity IDE o Visual Studio Code na may naka-install na ESLint at TypeScript extensions.
6. **Physical Testing Device:** Android smartphone na may camera, na may naka-install na **Expo Go** app mula sa Google Play Store.

### 4.2 Pag-verify ng Installed Tools
Buksan ang iyong terminal (PowerShell sa Windows o Terminal sa macOS/Linux) at patakbuhin ang mga sumusunod na commands:

```bash
# Suriin kung naka-install ang Node.js
node --version
# Expected: v20.x.x o v22.x.x

# Suriin kung naka-install ang npm
npm --version
# Expected: 10.x.x o mas bago

# Suriin kung naka-install ang Git
git --version
# Expected: git version 2.x.x
```

### 4.3 Step-by-Step Initial Setup Sequence

#### Hakbang 1: Pag-clone ng Repository
I-download ang repository sa iyong local workspace:
```bash
git clone https://github.com/your-username/PEMotion.git
cd PEMotion
```

#### Hakbang 2: Pag-install ng Dependencies
I-install ang lahat ng exact package versions batay sa lockfile:
```bash
npm ci
# O kaya: npx expo install --fix
```
> [!NOTE]
> Ang `npm ci` (clean install) ay mas magandang gamitin kaysa sa `npm install` kapag bago ang project setup dahil sinisiguro nitong eksaktong bersyon sa `package-lock.json` ang mai-install nang walang kuskos-balungos.

#### Hakbang 3: Pag-configure ng Environment Variables
Kopyahin ang template file na `.env.example` at gawin itong `.env.local`:
```bash
cp .env.example .env.local
```
Buksan ang `.env.local` gamit ang iyong text editor at ilagay ang iyong credentials mula sa Supabase Project Dashboard:
```text
EXPO_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_<your-anon-key>
```
> [!CAUTION]
> Huwag na huwag ilalagay ang `service_role` key sa mobile app! Ang `anon` o `publishable` key lamang ang dapat ilagay sa frontend.

#### Hakbang 4: Pagsusuri ng Health ng Dependencies
Patakbuhin ang diagnosis tool ng Expo:
```bash
npx expo-doctor
```
Dapat magbalik ito ng:
```text
Running 20 checks on your project...
20/20 checks passed. No issues detected!
```

#### Hakbang 5: Pagsisimula ng Development Server
Patakbuhin ang Expo bundler:
```bash
npx expo start
```
Magpapakita ito ng isang malaking **QR Code** sa terminal. Buksan ang **Expo Go** application sa iyong Android phone, i-scan ang QR code, at magsisimulang mag-compile at mag-download ang application sa iyong device.

---

# Chapter 5: Project Folder Structure

Ang malinis na directory structure ay nagpapakita ng magandang software engineering architecture. Narito ang verified folder tree ng PEMotion:

```text
PEMotion/
├── assets/                                 # Static icons, splash screen, at app branding
│   ├── android-icon-foreground.png
│   ├── icon.png
│   └── splash-icon.png
├── docs/                                   # Architectural, audit, and onboarding guides
│   └── PEMOTION_FROM_SCRATCH_GUIDE.md
├── src/                                    # Source code directory
│   ├── components/                         # Reusable UI elements at modals
│   │   ├── auth/                           # Authentication-specific visual elements
│   │   │   └── AnimatedWaveBackground.tsx  # Dynamic SVG animated wave background
│   │   ├── common/                         # Generic atom/molecule UI components
│   │   │   ├── Badge.tsx                   # Status indicators (Ongoing, Completed, Graded)
│   │   │   ├── BottomTabBar.tsx            # Floating role-based tab navigator
│   │   │   ├── Button.tsx                  # Standardized touchable button with variants
│   │   │   ├── Card.tsx                    # Elevated surface card container
│   │   │   ├── FilterTabs.tsx              # Horizontal scrollable category filters
│   │   │   ├── Header.tsx                  # Top app bar with user initials and alerts
│   │   │   ├── Input.tsx                   # Form text field with icons and validation
│   │   │   └── RoleToggle.tsx              # Student vs Teacher switch selector
│   │   └── modals/                         # Full-screen and slide-up interactive dialogs
│   │       ├── ActivityDetailModal.tsx     # Activity criteria, tips, & eligibility gating
│   │       ├── CameraAssessmentPreviewModal.tsx # Vision HUD, camera stream, & watchdog
│   │       ├── CreateActivityModal.tsx     # Teacher activity creation form
│   │       └── ReviewSubmissionModal.tsx   # Teacher evaluation, scoring, & feedback dialog
│   ├── constants/                          # System configurations and theme tokens
│   │   ├── mockData.ts                     # Retained legacy offline data models
│   │   ├── theme.ts                        # Centralized 11-step green color tokens & metrics
│   │   └── __tests__/                      # Constant contracts tests
│   │       └── greenTheme.test.ts          # WCAG contrast and token integrity tests
│   ├── navigation/                         # Router and screen orchestrators
│   │   └── AppNavigator.tsx                # Central screen router & deep link listener
│   ├── screens/                            # High-level full-screen view components
│   │   ├── auth/                           # Authentication and recovery screens
│   │   │   ├── ForgotPasswordScreen.tsx    # Password reset email request screen
│   │   │   ├── LoginScreen.tsx             # Email and password sign-in screen
│   │   │   ├── RegisterScreen.tsx          # Student and faculty registration form
│   │   │   └── ResetPasswordScreen.tsx     # New password update screen (Deep link target)
│   │   ├── student/                        # Student role views
│   │   │   ├── StudentActivitiesScreen.tsx # Directory of assigned PE tasks
│   │   │   ├── StudentDashboardScreen.tsx  # Home screen with metrics and recent items
│   │   │   ├── StudentProfileScreen.tsx    # Profile details, campus info, & logout
│   │   │   └── StudentResultsScreen.tsx    # Graded submission telemetry and history
│   │   └── teacher/                        # Teacher role views
│   │       ├── TeacherActivitiesScreen.tsx # Assignment management and status controls
│   │       ├── TeacherDashboardScreen.tsx  # Instructor summary, overview, and quick links
│   │       ├── TeacherProfileScreen.tsx    # Department details and password change
│   │       └── TeacherSubmissionsScreen.tsx# Dynamic section-filtered student submissions
│   ├── services/                           # External cloud communication & domain repositories
│   │   ├── authService.ts                  # Supabase Auth, PKCE session exchange, & updates
│   │   ├── backendMappers.ts               # Pure transformation functions, URL parsing, & gating
│   │   ├── cloudAssessmentRepository.ts    # Supabase PostgreSQL queries, inserts, & outbox sync
│   │   ├── supabaseClient.ts               # Singleton Supabase client with AsyncStorage & AppState
│   │   └── __tests__/                      # Backend logic tests
│   │       └── phase3Backend.test.ts       # 13 automated tests for auth, RLS, and targets
│   ├── types/                              # Shared TypeScript interfaces and domain models
│   │   └── index.ts                        # Unified types (Activity, Submission, PoseLandmark)
│   └── utils/                              # Pure mathematical and computer vision workers
│       ├── localAssessmentRepository.ts    # Retained offline storage fallback
│       ├── mediapipePoseHtml.ts            # Headless WebView HTML with MediaPipe WASM runtime
│       ├── poseAssessmentEngine.ts         # Math engine, angles, EMA smoothing, & rep state
│       └── __tests__/                      # Computer vision unit tests
│           └── poseAssessmentEngine.test.ts# 7 automated tests for exercise angle validation
├── supabase/                               # Database migrations and policies
│   └── migrations/
│       └── 20261029000001_pemotion_phase3_schema_and_rls.sql # PostgreSQL schema & RLS rules
├── .env.example                            # Public environment configuration template
├── .env.local                              # Active local secrets (Git ignored)
├── .gitignore                              # Git exclusion rules
├── app.json                                # Expo configuration (Custom scheme "pemotion")
├── App.tsx                                 # Application root wrapping SafeAreaProvider
├── index.ts                                # Native entry point calling registerRootComponent
├── package.json                            # Package manifest, dependencies, and npm scripts
└── tsconfig.json                           # TypeScript compiler configuration
```

---

# Chapter 6: Application Architecture

Sinusunod ng PEMotion ang isang **Layered Client-Server Architecture** na may malinaw na **Separation of Concerns (SoC)**. Ibig sabihin, ang code para sa hitsura ng screen (UI) ay hindi direktang naglalaman ng raw SQL queries o raw computer vision math.

```mermaid
graph TD
    subgraph PresentationLayer ["1. Presentation Layer (UI & Navigation)"]
        Screens["Screens (Login, StudentDashboard, TeacherSubmissions)"]
        Modals["Modals (CameraAssessment, ActivityDetail)"]
        Components["Reusable Atoms (Button, Input, Badge)"]
        AppNav["AppNavigator (Route Switcher & Linking)"]
    end

    subgraph DomainServiceLayer ["2. Service & Repository Layer"]
        AuthSvc["AuthService (Session & Tokens)"]
        CloudRepo["CloudAssessmentRepository (Data Queries)"]
        Mappers["BackendMappers (Data Pure Functions)"]
    end

    subgraph EngineLayer ["3. Computer Vision & Engine Layer"]
        WebViewWorker["MediaPipe Worker (WASM / WebGL In-DOM)"]
        Analyzer["ExercisePoseAnalyzer (Angles, Rep Counter)"]
    end

    subgraph DataLayer ["4. Persistence & Cloud Layer"]
        SupabaseClient["Supabase Singleton Client"]
        AsyncStore["AsyncStorage (Mobile Local Storage)"]
        RemoteDB[("Supabase PostgreSQL Database")]
    end

    PresentationLayer --> DomainServiceLayer
    Modals --> EngineLayer
    DomainServiceLayer --> DataLayer
```

### 6.1 Kahulugan ng Bawat Layer

#### 1. Presentation Layer (Screens, Components, Modals)
* **Tungkulin:** Ito ang nakikita at pinipindot ng user sa screen. Tumatanggap ito ng touch events, nagpapakita ng loading spinners, at nagre-render ng forms.
* **Tuntunin:** Bawal maglagay ng direktang database queries dito. Kapag kailangan ng data, tatawagin lamang nito ang Service o Repository Layer.

#### 2. Domain & Service Layer (`authService.ts`, `cloudAssessmentRepository.ts`, `backendMappers.ts`)
* **Tungkulin:** Dito nakalagay ang business logic ng PEMotion. Halimbawa, paano kinakalkula kung ang isang submission ay qualified? Paano pino-proseso ang password reset link?
* **Tuntunin:** Gumagamit ito ng pure functions (functions na walang side effects) para sa data transformations tulad ng pag-convert ng raw database row patungong strongly-typed TypeScript model.

#### 3. Computer Vision & Engine Layer (`mediapipePoseHtml.ts`, `poseAssessmentEngine.ts`)
* **Tungkulin:** Tumatanggap ng raw RGB camera frames, nagde-detect ng 33 anatomical landmarks, nagpapakinis ng coordinates gamit ang Exponential Moving Average (EMA), sumusukat ng joint angles gamit ang Trigonometry, at nagbibilang ng repetitions.
* **Tuntunin:** Ganap itong decoupled mula sa Supabase. Wala itong pakialam kung sino ang naka-login; ang trabaho lamang nito ay suriin kung tama ang postura ng tao sa harap ng camera.

#### 4. Data & Persistence Layer (`supabaseClient.ts`, `AsyncStorage`)
* **Tungkulin:** Nagpapanatili ng koneksyon sa Supabase via HTTPS REST APIs at WebSockets, nag-iimbak ng offline cache, at nagpapadala ng credentials sa cloud.

---

# Chapter 7: Application Startup and Navigation

Paano nagsisimula ang PEMotion kapag pinindot ng estudyante ang icon sa kanyang cellphone?

```mermaid
sequenceDiagram
    autonumber
    actor User as Estudyante / Guro
    participant Index as index.ts / App.tsx
    participant Nav as AppNavigator
    participant Client as SupabaseClient
    participant Auth as AuthService
    participant UI as Dashboard Screen

    User->>Index: Binuksan ang App
    Index->>Nav: Ini-mount ang <AppNavigator />
    Nav->>Client: setupSupabaseAuthAppStateListener()
    Nav->>Client: checkSupabaseConfig()
    alt Walang .env credentials
        Nav-->>User: Ipakita ang Config Warning Screen
    else Valid ang credentials
        Nav->>Auth: restoreSession() mula sa AsyncStorage
        alt May naka-save na valid session
            Auth-->>Nav: Ibalik ang UserProfileRecord (role: 'student' | 'teacher')
            Nav->>Nav: setAuthenticatedProfile(profile)
            Nav->>UI: I-render ang Student o Teacher Dashboard
        else Walang session / Expired
            Nav-->>User: I-render ang LoginScreen
        end
    end
```

### 7.1 Detalyadong Startup Trace
1. **Entry Point (`index.ts` & `App.tsx`):**
   Tinatawag ng Expo ang `registerRootComponent(App)` sa [index.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/index.ts). Binabalot ng [App.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/App.tsx) ang buong app sa loob ng `<SafeAreaProvider>` upang hindi matakpan ang UI ng camera notch o bottom navigation bar ng Android.
2. **AppState Listener Initialization:**
   Sa [AppNavigator.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/navigation/AppNavigator.tsx#L142), tinatawag ang `setupSupabaseAuthAppStateListener()`. Sinisiguro nito na kapag binuksan muli ang app mula sa background, mag-a-auto-refresh ang security token sa Supabase.
3. **Session Restoration (`AuthService.restoreSession()`):**
   Habang naglo-load ang app, ipinapakita ang isang berdeng splash spinner (`Restoring PEMotion session...`). Sinusuri ng Supabase kung may nakatagong JWT token sa `AsyncStorage`. Kung mayroon, kukunin ang profile record nito mula sa `public.profiles` table.
4. **Role-Based Routing:**
   Kapag na-load ang profile, tinitingnan ang `profile.role`:
   * Kung `'student'`, ipinapakita ang student dashboard, assignments, results, at profile tabs.
   * Kung `'teacher'`, ipinapakita ang instructor dashboard, section submissions, at activity creation tools.
   * Kung walang valid session, ipinapakita ang [LoginScreen.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/screens/auth/LoginScreen.tsx).

---

# Chapter 8: Authentication and Account Recovery

Ang authentication sa PEMotion ay pinapamahalaan ng Supabase Auth gamit ang industry-standard na JSON Web Tokens (JWT) at Proof Key for Code Exchange (PKCE).

### 8.1 Pagkakaiba ng Authentication at Authorization
* **Authentication (Sino ka?):** Ito ang proseso ng pagpapatunay ng iyong pagkakakilanlan gamit ang email at password. Kapag nag-sign in ka nang tama, nagbibigay ang Supabase ng signed JWT token na nagpapatunay na ikaw nga iyon.
* **Authorization (Ano ang puwede mong gawin?):** Ito ang pagsusuri kung may karapatan kang gawin ang isang aksyon. Halimbawa: Kahit authenticated ka, kung ang role mo ay `student`, **hindi ka authorized** na magbura ng activity o magbigay ng grade sa kaklase mo.

### 8.2 Code Walkthrough: Deep Link Recovery Parser

#### `parseRecoveryUrl()`
**File:** [src/services/backendMappers.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/backendMappers.ts#L33)

**Purpose:**
Suriin at himayin ang deep-link URL na natanggap ng application mula sa email reset link upang malaman kung ito ay may PKCE code, implicit access token, o error parameters.

**Actual Implementation Excerpt:**
```typescript
export function parseRecoveryUrl(url: string): ParsedRecoveryParams {
  if (!url) return { type: null, isRecovery: false };

  const queryIdx = url.indexOf('?');
  const hashIdx = url.indexOf('#');

  const queryPart = queryIdx !== -1
    ? hashIdx !== -1 ? url.substring(queryIdx + 1, hashIdx) : url.substring(queryIdx + 1)
    : '';
  const hashPart = hashIdx !== -1 ? url.substring(hashIdx + 1) : '';

  const parseParams = (str: string) => {
    const params: Record<string, string> = {};
    str.split('&').forEach((pair) => {
      const [k, v] = pair.split('=');
      if (k && v) {
        try {
          params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
        } catch {
          params[k] = v;
        }
      }
    });
    return params;
  };

  const queryParams = parseParams(queryPart);
  const hashParams = parseParams(hashPart);

  const error = queryParams['error'] || hashParams['error'];
  const errorDescription = queryParams['error_description'] || hashParams['error_description'];

  if (error || errorDescription) {
    return { type: null, isRecovery: true, error, errorDescription };
  }

  if (queryParams['code']) {
    return { type: 'pkce', code: queryParams['code'], isRecovery: true };
  }

  if (hashParams['access_token'] && hashParams['refresh_token']) {
    return {
      type: 'token',
      accessToken: hashParams['access_token'],
      refreshToken: hashParams['refresh_token'],
      isRecovery: true,
    };
  }

  return { type: null, isRecovery: false };
}
```

**Line-by-Line Explanation (Taglish):**
* **Lines 34–45:** Tinitingnan kung may `?` (query parameters) o `#` (URL fragment hash) sa natanggap na URL string. Inihihiwalay ang dalawang bahagi dahil ang PKCE authorization code ay karaniwang nasa query string (`?code=...`), habang ang legacy OAuth tokens ay nasa hash fragment (`#access_token=...`).
* **Lines 47–58:** Gumagawa ng helper function `parseParams` na naghahati sa mga key-value pairs gamit ang `&` at nagde-decode ng URI components (tulad ng pagpapalit ng `%20` o `+` pabalik sa space).
* **Lines 63–70:** **Error Handling Defense:** Kung ang link ay expired o invalid, nagpapadala ang Supabase ng `?error=access_denied&error_code=otp_expired`. Kukunin ito ng parser upang maipakita sa estudyante ang eksaktong mensahe sa halip na mag-hang ang app.
* **Lines 72–85:** Kung may nakitang `code`, ibabalik nito ang `{ type: 'pkce', code }`. Kung may access at refresh tokens, ibabalik nito ang `{ type: 'token', accessToken, refreshToken }`.

**Beginner Takeaway:**
Huwag aasa na iisang format lang ang darating na link mula sa iba't ibang email clients (Gmail, Yahoo, Outlook). Ang matatag na parser ay sumusuporta sa parehong query parameters at hash fragments, at maayos na sumasalo ng error messages.


---

# Chapter 9: Database and Supabase Backend

Ang backend ng PEMotion ay gumagamit ng **PostgreSQL 15** na naka-host sa Supabase. Hindi ito simpleng spreadsheet o Firebase NoSQL database; ito ay isang fully relational database na may mahigpit na foreign keys, unique constraints, at security definer functions.

### 9.1 Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    PROFILES ||--o{ CLASSES : "creates (teacher)"
    PROFILES ||--o{ CLASS_MEMBERSHIPS : "enrolled in"
    CLASSES ||--o{ CLASS_MEMBERSHIPS : "has members"
    PROFILES ||--o{ ACTIVITIES : "creates (teacher)"
    CLASSES ||--o{ ACTIVITIES : "assigned to"
    ACTIVITIES ||--o{ SUBMISSIONS : "receives"
    PROFILES ||--o{ SUBMISSIONS : "submits (student)"
    PROFILES ||--o{ SUBMISSIONS : "grades (teacher)"

    PROFILES {
        uuid id PK "References auth.users(id)"
        text email "Unique university email"
        text full_name "Full Name"
        text initials "Two-letter initials"
        text role "student or teacher"
        text section "Default section (e.g. BSIT 1A - PE 1)"
        text student_number "Nullable for teachers"
        text instructor_id "Nullable for students"
        text department "e.g. Physical Education Department"
        text campus "CvSU-CCAT Campus"
    }

    CLASSES {
        uuid id PK "gen_random_uuid()"
        text name "Unique section name"
        text description "Class description"
        uuid created_by FK "References profiles(id)"
    }

    CLASS_MEMBERSHIPS {
        uuid id PK "gen_random_uuid()"
        uuid class_id FK "References classes(id)"
        uuid user_id FK "References profiles(id)"
        text membership_role "student or teacher"
    }

    ACTIVITIES {
        uuid id PK "gen_random_uuid()"
        uuid class_id FK "References classes(id)"
        text section "Assigned section name"
        text title "Exercise title"
        text exercise_type "Squat, Push-up, Jumping Jack, Lunges, Plank"
        text target_description "Readable target (e.g. 20 repetitions)"
        integer target_reps "Nullable for Plank"
        integer target_duration_seconds "Nullable for rep exercises"
        text status "Ongoing or Closed"
        text due_date "Deadline date string"
        uuid created_by FK "References profiles(id)"
    }

    SUBMISSIONS {
        uuid id PK "gen_random_uuid()"
        text client_submission_uuid "Unique idempotency key"
        uuid activity_id FK "References activities(id)"
        uuid student_id FK "References profiles(id)"
        text student_name "Cached student name"
        text section "Student section"
        text exercise_type "Exercise performed"
        integer reps_completed "Repetition count"
        numeric hold_duration_seconds "Duration in seconds"
        integer preliminary_score "0 to 100 automated score"
        integer final_grade "0 to 100 teacher finalized grade"
        text status "Pending Review or Graded"
        jsonb session_metrics "Detailed computer vision telemetry"
        uuid graded_by FK "References profiles(id)"
    }

    AUTHORIZED_TEACHER_EMAILS {
        text email PK "Pre-approved faculty email"
        text instructor_id "Assigned faculty ID"
        text department "Department name"
    }
```

### 9.2 Row Level Security (RLS) Architecture
Sa karaniwang web development, ang authorization ay sinusuri sa Node.js backend:
```javascript
// Lumang Pamamaraan: Kung may bug sa Node.js route, mananakaw ang data!
if (req.user.role !== 'teacher') return res.status(403);
```
Sa Supabase at PostgreSQL, gumagamit tayo ng **Row Level Security (RLS)**. Ibig sabihin, ang mismong database engine ang nagpapasya kung sino ang puwedeng magbasa o magsulat sa bawat row gamit ang kasalukuyang session user (`auth.uid()`).

#### 1. Paano pinipigilan ang Privilege Escalation sa Profiles?
Sa [supabase/migrations/20261029000001_pemotion_phase3_schema_and_rls.sql](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/supabase/migrations/20261029000001_pemotion_phase3_schema_and_rls.sql#L230):
May trigger function tayo na `enforce_profile_update_security()`. Kapag may nagtangkang magpadala ng update request mula sa cellphone tulad ng:
```sql
UPDATE profiles SET role = 'teacher' WHERE id = auth.uid();
```
Awtomatiko itong hinaharang ng database trigger:
```sql
if new.role <> old.role then
  raise exception 'Unauthorized: Users cannot modify their own role or grant teacher privileges.';
end if;
```
Ang tanging paraan para maging guro ang isang account ay kung ang kanyang email ay pre-registered ng database administrator sa talahanayang `public.authorized_teacher_emails`.

#### 2. RLS Policy sa Submissions
Sa pag-insert ng submission ng estudyante:
```sql
create policy "Students can insert own submissions for available activities"
on public.submissions
for insert
to authenticated
with check (
  public.get_current_user_role() = 'student'
  and student_id = auth.uid()
  and exists (
    select 1 from public.activities a
    where a.id = public.submissions.activity_id
      and a.status <> 'Closed' -- HINDI PWEDE KAPAG CLOSED!
  )
);
```
Kahit subukan ng isang developer na gumawa ng script para mag-submit sa isang `Closed` activity, **irereject ito ng database engine**.

---

# Chapter 10: Student Features and Workflow

Ang student experience sa PEMotion ay nakapokus sa kalinawan, real-time posture feedback, at transparent grading.

### 10.1 Step-by-Step Student Journey

```
[Login Screen] ──► [Student Dashboard]
                          │
                          ├── 1. Tingnan ang "Your Progress" summary cards
                          ├── 2. Buksan ang "My Activities" tab
                          ▼
                 [StudentActivitiesScreen]
                          │
                          ├── Filter: All / Pending / Completed
                          ▼ Piliin ang Activity
                 [ActivityDetailModal]
                          │
                          ├── determineAssessmentEligibility()
                          ▼
                 [CameraAssessmentPreviewModal]
                          │
                          ├── Step back para maging visible ang buong katawan
                          ├── Hintayin ang "Model Ready" status
                          ├── Pindutin ang "Start Assessment"
                          ├── Magsagawa ng Repetitions / Plank Hold
                          ▼ Pindutin ang "Finish Session"
                 [Summary Dialog & Cloud Submission]
                          │
                          ▼ Tingnan ang Rekord
                 [StudentResultsScreen]
```

### 10.2 Code Walkthrough: Assessment Eligibility Gating

#### `determineAssessmentEligibility()`
**File:** [src/services/backendMappers.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/backendMappers.ts#L325)

**Purpose:**
Ihiwalay ang pangkalahatang estado ng activity (kung sarado na ba ang assignment sa klase) mula sa personal na submission ng partikular na estudyante, upang maipakita ang tamang button label at maiwasan ang maling resubmissions.

**Actual Implementation Excerpt:**
```typescript
export function determineAssessmentEligibility(
  activity: Activity | null,
  studentSubmission?: Submission | null,
  userRole: UserRole = 'student'
): AssessmentEligibility {
  if (!activity) {
    return {
      canStart: false,
      reason: 'not_found',
      buttonTitle: 'Unavailable',
      buttonDisabled: true,
      statusNotice: 'Activity not found.',
    };
  }

  if (userRole === 'teacher') {
    return {
      canStart: false,
      reason: 'teacher_preview',
      buttonTitle: 'Teacher Preview',
      buttonDisabled: true,
      statusNotice: 'Teachers can view activity details but cannot submit student assessments.',
    };
  }

  // 1. Canonical activity status check: Closed activities block all submissions
  if (activity.status === 'Closed') {
    return {
      canStart: false,
      reason: 'activity_closed',
      buttonTitle: 'Activity Closed',
      buttonDisabled: true,
      statusNotice: 'This activity has been closed by your instructor and is no longer accepting submissions.',
    };
  }

  // 2. Student submission state check (decoupled from activity availability)
  if (studentSubmission) {
    if (studentSubmission.status === 'Graded') {
      return {
        canStart: false,
        reason: 'already_graded',
        buttonTitle: 'Graded (Completed)',
        buttonDisabled: true,
        statusNotice: `Your submission has been graded (${studentSubmission.finalGrade ?? studentSubmission.preliminaryScore}%). Graded submissions cannot be overwritten.`,
      };
    }

    if (studentSubmission.status === 'Pending Review') {
      return {
        canStart: false,
        reason: 'pending_review',
        buttonTitle: 'Already Submitted',
        buttonDisabled: true,
        statusNotice: 'Your assessment is currently pending instructor review.',
      };
    }
  }

  // 3. Ongoing activity with no submission permits assessment
  return {
    canStart: true,
    reason: 'available',
    buttonTitle: 'Start Assessment',
    buttonDisabled: false,
  };
}
```

**Line-by-Line Explanation (Taglish):**
* **Lines 333–342:** Tinitingnan muna kung null ang activity object. Kung wala, ligtas itong nagbabalik ng `canStart: false`.
* **Lines 344–353:** Sinusuri kung ang gumagamit ay guro (`userRole === 'teacher'`). Ang mga guro ay gumagawa lamang ng activities; hindi sila nagsu-submit ng assessment para sa sarili nila.
* **Lines 355–365:** **Activity Lifecycle Priority:** Kung minarkahan na ng guro ang activity bilang `Closed` (o lumipas na ang deadline), **kahit hindi pa nakakapag-submit ang estudyante**, hindi na papayagan ang pagsisimula ng camera assessment. Ang button ay magiging `"Activity Closed"`.
* **Lines 367–390:** **Individual Student Decoupling:** Kung bukas pa ang activity (`Ongoing`), tinitingnan kung may record na ang naturang estudyante sa `submissions`:
  * Kung `Graded` na ng guro, naka-lock na ang marka. Button: `"Graded (Completed)"`.
  * Kung `Pending Review`, naipasa na ito at naghihintay ng validation ng guro. Button: `"Already Submitted"`.
* **Lines 392–397:** Kung bukas ang activity at wala pang record ang estudyante, berde ang button: `"Start Assessment"` at aktibo ang camera trigger.

---

# Chapter 11: Teacher Features and Workflow

Ang guro sa PEMotion ay may dashboard na nakalaan para sa pamamahala ng mga klase, paglikha ng assignments, at mabilisang pagsusuri ng performance ng mga mag-aaral.

### 11.1 Dynamic Section Filtering Architecture
Isa sa mga pangunahing suliranin na naitama sa PEMotion ay ang pag-alis ng hardcoded section string (`'BSIT 1A - PE 1'`). Sa isang unibersidad tulad ng CvSU-CCAT, ang isang propesor sa PE ay maaaring humahawak ng BSIT, BSCS, BSHM, o BSBA sections.

Sa [src/screens/teacher/TeacherSubmissionsScreen.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/screens/teacher/TeacherSubmissionsScreen.tsx#L35):
1. **Dynamic Section Extraction:**
   Kinukuha ng screen ang lahat ng natanggap na submissions mula sa Supabase at ginagawa itong natatanging listahan gamit ang JavaScript `Set`:
   ```typescript
   const availableSections = useMemo(() => {
     const sections = new Set<string>();
     submissions.forEach((sub) => {
       if (sub.section) sections.add(sub.section);
     });
     return ['All', ...Array.from(sections)];
   }, [submissions]);
   ```
2. **Horizontal Filter Chips:**
   Ipinapakita ito bilang interactive horizontal pills sa itaas ng screen. Kapag pinindot ng guro ang `"BSCS 1B - PE 1"`, awtomatikong sinasala ang state:
   ```typescript
   const filteredSubmissions = submissions.filter((sub) => {
     if (selectedSectionFilter === 'All') return true;
     return sub.section === selectedSectionFilter;
   });
   ```

### 11.2 Paglikha ng Activity na may Structured Targets
Sa [src/components/modals/CreateActivityModal.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/components/modals/CreateActivityModal.tsx), kapag pinili ng guro ang ehersisyo, awtomatikong nag-a-adjust ang target input:
* Kapag **Squat**, **Push-up**, **Jumping Jack**, o **Lunges**, ang default target ay `"20 repetitions"`.
* Kapag **Plank**, awtomatiko itong nagiging `"Hold for 30 seconds"`.

Ipinapadala ito sa [cloudAssessmentRepository.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/cloudAssessmentRepository.ts#L300) kung saan inihihiwalay ang pag-populate sa integer columns ng database:
```typescript
const isDuration = input.exerciseType === 'Plank';
const targetReps = isDuration ? null : parsedTarget;
const targetDurationSeconds = isDuration ? parsedTarget : null;
```

---

# Chapter 12: MediaPipe and Computer Vision Pipeline

Ito ang puso ng PEMotion: paano nalalaman ng cellphone kung nag-i-squat ang isang tao mula sa camera feed nito nang hindi nagpapadala ng video sa internet?

```mermaid
flowchart TD
    Camera["1. Expo Camera (takePictureAsync)"] -->|"Base64 Image String (~45KB, Quality 0.25)"| Bridge["2. React Native WebView Bridge (injectJavaScript)"]
    Bridge -->|"window.processBase64Frame(data, ts, frameId)"| Worker["3. In-DOM MediaPipe WASM Runtime"]
    Worker -->|"HTML Canvas 256x256 Draw"| Model["4. PoseLandmarker.detect(canvas)"]
    Model -->|"33 Normalized Coordinates (x, y, z, visibility)"| BridgeBack["5. window.ReactNativeWebView.postMessage()"]
    BridgeBack -->|"payload: { type: 'POSE_RESULT', landmarks, frameId }"| Native["6. handleWebViewMessage (App Thread)"]
    Native -->|"Reject Stale Frames (frameId < lastProcessed)"| Analyzer["7. ExercisePoseAnalyzer (Angle Evaluation & Rep State)"]
    Analyzer -->|"Update Telemetry Snapshot & HUD"| UserScreen["8. Visual Skeleton & Real-time Text Feedback"]
```

### 12.1 Bakit Kailangan ng WebView para sa MediaPipe?
Karaniwan, ang React Native ay tumatakbo sa JavaScript engine na tinatawag na **Hermes**. Bagamat napakabilis ng Hermes para sa UI at JSON data, **wala itong built-in browser DOM APIs**. Ang Google MediaPipe Tasks Vision ay binuo gamit ang WebAssembly (WASM) at Emscripten na naghahanap ng:
- `document.createElement('canvas')`
- `canvas.getContext('2d')` o `canvas.getContext('webgl')`
- `window.ImageData`

Dahil dito, ginamit natin ang **React Native WebView** sa [CameraAssessmentPreviewModal.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/components/modals/CameraAssessmentPreviewModal.tsx) bilang isang **headless background worker**. Hindi nakikita ng estudyante ang web page; nakatago ito sa background na may laking `width: 1, height: 1, opacity: 0`.

### 12.2 Ang 33 MediaPipe Body Landmarks
Hindi sinusuri ng MediaPipe ang mukha o pagkakakilanlan ng tao. Sinusuri lamang nito ang 33 joint locations:
* **0 hanggang 10:** Face contour at mata (hindi ginagamit sa exercise analysis para sa privacy).
* **11, 12:** Shoulders (Left & Right)
* **13, 14:** Elbows (Left & Right)
* **15, 16:** Wrists (Left & Right)
* **23, 24:** Hips (Left & Right)
* **25, 26:** Knees (Left & Right)
* **27, 28:** Ankles (Left & Right)

Bawat landmark ay mayroong:
* `x`: Pahalang na posisyon (0.0 sa kaliwa hanggang 1.0 sa kanan ng camera frame).
* `y`: Patayong posisyon (0.0 sa itaas hanggang 1.0 sa ibaba ng camera frame).
* `z`: Lalim o depth relative sa balakang (mas maliit na numero, mas malapit sa camera).
* `visibility`: Confidence score mula 0.0 hanggang 1.0 (kung gaano kasigurado ang AI na hindi natatakpan ang naturang kasukasuan).

### 12.3 Code Walkthrough: Ang Aktibong Watchdog at Stale Frame Rejection

#### `scheduleNextFrameCapture()` & Dedicated Watchdog
**File:** [src/components/modals/CameraAssessmentPreviewModal.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/components/modals/CameraAssessmentPreviewModal.tsx#L145)

**Purpose:**
Kumuha ng litrato mula sa camera feed gamit ang low-resolution base64 compression, i-arm ang 2.5-second watchdog timer, at ipasa ito sa worker nang may kasamang sequential `frameId`.

**Actual Implementation Excerpt:**
```typescript
const scheduleNextFrameCapture = useCallback(() => {
  if (!isLoopActiveRef.current || !isMountedInModalRef.current) return;
  if (captureTimerRef.current) {
    clearTimeout(captureTimerRef.current);
  }
  captureTimerRef.current = setTimeout(async () => {
    if (
      !isLoopActiveRef.current ||
      !isMountedInModalRef.current ||
      isFrameInFlightRef.current ||
      isTakingPictureRef.current ||
      !cameraRef.current
    ) {
      return;
    }

    isFrameInFlightRef.current = true;
    isTakingPictureRef.current = true;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.25,
        base64: true,
        skipProcessing: true,
        shutterSound: false,
      });

      isTakingPictureRef.current = false;

      if (
        photo?.base64 &&
        isLoopActiveRef.current &&
        isMountedInModalRef.current &&
        webViewRef.current
      ) {
        const ts = Date.now();
        const frameId = ++frameSequenceRef.current;

        // Dedicated frame watchdog: if worker fails to respond within 2500ms, recover
        if (watchdogTimerRef.current) {
          clearTimeout(watchdogTimerRef.current);
        }
        watchdogTimerRef.current = setTimeout(() => {
          isFrameInFlightRef.current = false;
          webViewRef.current?.injectJavaScript(
            'window.resetFrameProcessing && window.resetFrameProcessing(); true;'
          );
          if (isLoopActiveRef.current && isMountedInModalRef.current) {
            scheduleNextFrameCapture();
          }
        }, 2500);

        webViewRef.current.injectJavaScript(
          `window.processBase64Frame && window.processBase64Frame(${JSON.stringify(
            photo.base64
          )}, ${ts}, ${frameId}); true;`
        );
      } else {
        isFrameInFlightRef.current = false;
        scheduleNextFrameCapture();
      }
    } catch {
      isTakingPictureRef.current = false;
      isFrameInFlightRef.current = false;
      if (isLoopActiveRef.current && isMountedInModalRef.current) {
        scheduleNextFrameCapture();
      }
    }
  }, 140);
}, []);
```

**Line-by-Line Explanation (Taglish):**
* **Lines 150–162:** **Re-entrancy Guards:** Bago kumuha ng bagong litrato, sinisiguro na bukas ang modal (`isMountedInModalRef`), aktibo ang session (`isLoopActiveRef`), walang kasalukuyang frame na pinoproseso sa worker (`!isFrameInFlightRef`), at hindi pa kasalukuyang tumatakbo ang camera hardware (`!isTakingPictureRef`).
* **Lines 166–171:** Kinukunan ng frame ang camera gamit ang `takePictureAsync`. Ang `quality: 0.25` at `skipProcessing: true` ay nagbibigay-daan para lumiit ang image size sa humigit-kumulang 45 KB upang hindi bumagal ang pagpasa nito sa memory bridge.
* **Line 183:** `const frameId = ++frameSequenceRef.current;` — Nagbibigay ng unique na numero sa bawat frame (1, 2, 3...) para matukoy kung may late o stale response.
* **Lines 185–197:** **Active Dedicated Watchdog:** Dito inilalagay ang 2500ms timer. Kung sa loob ng 2.5 segundo ay hindi nagpadala ng mensahe pabalik ang WebView, mag-e-execute ang callback: i-re-reset ang flag sa `false`, tatawagin ang `window.resetFrameProcessing()` sa loob ng web page para tanggalin ang pagkaka-stuck nito, at muling itutuloy ang camera loop.
* **Lines 200–204:** Ipinapasa ang base64 image data sa pamamagitan ng `webViewRef.current.injectJavaScript()`.

---

# Chapter 13: Exercise Assessment Algorithms

Ang computer vision detection ay nagbibigay lamang ng coordinates (mga numero mula 0.0 hanggang 1.0). Ang trabaho ng **Exercise Assessment Algorithm** sa [src/utils/poseAssessmentEngine.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/poseAssessmentEngine.ts) ay suriin kung ang mga numerong ito ay kumakatawan sa tamang ehersisyo.

### 13.1 Mathematical Foundations

#### 1. 2D Joint Interior Angle Calculation
Upang masukat ang anggulo ng kasukasuan (halimbawa, ang tuhod na binubuo ng Hip $A$, Knee $B$, at Ankle $C$), ginagamit natin ang **Arctangent 2 (atan2)** function:

$$\theta = |\text{atan2}(C_y - B_y, C_x - B_x) - \text{atan2}(A_y - B_y, A_x - B_x)| \times \frac{180}{\pi}$$

Kung ang anggulo $\theta$ ay lumampas sa $180^\circ$, kinukuha ang interior angle nito: $\theta = 360^\circ - \theta$.

```typescript
export function calculateJointAngle(
  a: PoseLandmark,
  b: PoseLandmark,
  c: PoseLandmark
): number {
  const radians =
    Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) {
    angle = 360.0 - angle;
  }
  return angle;
}
```

#### 2. Exponential Moving Average (EMA) Smoothing
Ang hilaw na camera output ay madalas may "jitter" (maliit na panginginig ng coordinates dahil sa sensor noise o mahinang ilaw). Kung hindi ito gagamutin, magkakaroon ng maling bilang ng repetitions. Ginagamit natin ang **EMA filter** na may smoothing factor na $\alpha = 0.38$:

$$S_t = \alpha \cdot X_t + (1 - \alpha) \cdot S_{t-1}$$

Kung saan ang $S_t$ ay ang smoothed angle sa kasalukuyang frame, at ang $X_t$ ay ang bagong hilaw na sukat mula sa MediaPipe.

### 13.2 Movement Phase State Machine
Bawat repetition-based exercise ay sumusunod sa isang **Finite State Machine (FSM)** na may hysteresis confirmation:

```mermaid
stateDiagram-v2
    [*] --> Calibrating: Buksan ang Assessment
    Calibrating --> Ready: Nakatayo nang Tuwid (Angle >= 158°)
    Ready --> Descending: Pagsisimula ng Pagbaba (Angle <= 142°)
    Descending --> Bottom: Nakaabot sa Tamang Lalim (Angle <= 112°)
    Bottom --> Ascending: Pagsisimula ng Pag-angat (Angle > 120°)
    Ascending --> Ready: Nakaunat Muli (Angle >= 158°) : REP COUNT + 1!
    Ready --> OutOfFrame: Natakpan ang Kasukasuan
    OutOfFrame --> Calibrating: Bumalik sa Camera
```

### 13.3 Pagsusuri sa Limang (5) Thesis Exercises

```
┌────────────────────────────────────────────────────────────────────────┐
│                        5 THESIS EXERCISE RULES                         │
├──────────────┬──────────────────┬─────────────────┬────────────────────┤
│ Exercise     │ Primary Joint    │ Threshold Valid │ Form Criteria      │
├──────────────┼──────────────────┼─────────────────┼────────────────────┤
│ 1. Squat     │ Knee Angle (B)   │ Bottom <= 112°  │ Hip angle >= 45°   │
│              │ Hip-Knee-Ankle   │ Standing >= 158°│ Torso upright      │
├──────────────┼──────────────────┼─────────────────┼────────────────────┤
│ 2. Push-up   │ Elbow Angle (B)  │ Bottom <= 102°  │ Bodyline >= 145°   │
│              │ Shoulder-Elbow-W │ Top >= 152°     │ Straight back      │
├──────────────┼──────────────────┼─────────────────┼────────────────────┤
│ 3. Jumping J │ Ankle Spread (D) │ Open >= 1.28x   │ Wrists higher than │
│              │ Ratio to Shoulder│ Closed <= 0.98x │ shoulders in Y     │
├──────────────┼──────────────────┼─────────────────┼────────────────────┤
│ 4. Lunges    │ Lead Knee Angle  │ Bottom <= 112°  │ Knee separation    │
│              │ Rear Knee Angle  │ Rear <= 132°    │ distance >= 0.05   │
├──────────────┼──────────────────┼─────────────────┼────────────────────┤
│ 5. Plank     │ Bodyline Angle   │ Collinear line  │ Max frame delta    │
│              │ Shoulder-Hip-Ank │ 152° to 198°    │ cap <= 0.5s        │
└──────────────┴──────────────────┴─────────────────┴────────────────────┘
```

#### 1. Squat Evaluation
* **Landmarks:** Hip (23 o 24), Knee (25 o 26), Ankle (27 o 28).
* **Standing Phase:** Nakaunat ang tuhod sa anggulong $\ge 158^\circ$.
* **Descent & Bottom:** Bumababa ang balakang hanggang ang anggulo ng tuhod ay umabot sa $\le 112^\circ$. Tinitingnan din ang torso hip angle ($\ge 45^\circ$) upang masigurong hindi lumuluhod nang patagilid o yumuyukod nang sobra.
* **Repetition Trigger:** Kapag naabot ang bottom at muling nakatayo nang tuwid sa $\ge 158^\circ$, mag-i-increment ang `repCount` kung lumipas na ang minimum interval na $650\text{ ms}$ (upang maiwasan ang double-counting sa mabilis na pagtalbog).

#### 2. Push-up Evaluation
* **Landmarks:** Shoulder (11 o 12), Elbow (13 o 14), Wrist (15 o 16).
* **Plank Starting Position:** Nakaunat ang siko sa $\ge 152^\circ$.
* **Chest Descent:** Bumababa ang dibdib hanggang ang siko ay bumaluktot sa $\le 102^\circ$.
* **Body Alignment Defense:** Sinusuri ang shoulder-hip-ankle collinearity ($\ge 145^\circ$). Kung lumalundo ang tiyan o nakatirik ang puwet (pike), minamarkahan itong posture warning at hindi bibilangin ang rep.

#### 3. Jumping Jack Evaluation
* **Landmarks:** Wrists (15, 16), Shoulders (11, 12), Ankles (27, 28).
* **Closed Position:** Magkalapit ang mga paa kung saan ang distansya ng bukong-bukong ay $\le 0.98\times$ ng lapad ng balikat.
* **Open Position:** Tumatalon palabas ang mga paa sa distansyang $\ge 1.28\times$ ng lapad ng balikat, habang ang mga pulso (wrists) ay umaangat nang mas mataas kaysa sa mga balikat (`wrist.y < shoulder.y - 0.02`).

#### 4. Lunges Evaluation
* **Landmarks:** Both Left at Right Hips, Knees, at Ankles.
* **Pagsusuri:** Sinusuri ang lead knee flexion ($\le 112^\circ$) at rear knee flexion ($\le 132^\circ$). May kasama itong normalized spatial separation check (`dx >= 0.05`) upang hindi maipagkamali ang Lunge sa isang regular Squat.

#### 5. Plank Hold Evaluation (Duration-based)
* **Landmarks:** Shoulder (11), Hip (23), Ankle (27).
* **Straight Line Requirement:** Ang anggulo ng buong katawan mula balikat, balakang, hanggang bukong-bukong ay dapat nasa pagitan ng $152^\circ$ at $198^\circ$.
* **Timer Accumulation:** Habang valid ang postura, nagdaragdag ang hold timer batay sa actual elapsed time sa pagitan ng mga frames:
  $$\Delta t = \min(0.5, \frac{t_{\text{current}} - t_{\text{last}}}{1000})$$
  Kung lumundo ang likod o tumayo ang user, **hihinto ang timer** at magpapakita ng babala: *"Straighten your back — hips sagging or too high!"*

---

# Chapter 14: Important Technical Decisions

Bawat desisyon sa arkitektura ng PEMotion ay may kaakibat na benepisyo at trade-off:

| Technical Decision | Bakit Ito Ginawa? | Benepisyo (Pros) | Trade-off (Cons) | Ebidensya sa Codebase |
| :--- | :--- | :--- | :--- | :--- |
| **1. TypeScript over Vanilla JavaScript** | Malaki at kumplikado ang application na may maraming interfaces sa poses at backend. | Compile-time error catching; autocomplete sa IDE; zero missing property bugs. | Nangangailangan ng compilation step; mas matagal isulat sa simula. | Buong `src/` directory; `tsconfig.json` |
| **2. Expo Framework over Bare React Native** | Kailangan ng mabilisang development para sa thesis nang hindi nag-aayos ng native Android Gradle files. | Standardized camera at vector icons; madaling distribution gamit ang Expo Go. | Hindi maaaring mag-link ng arbitrary C++ libraries nang walang development build. | `app.json`, `package.json` |
| **3. Supabase over Custom Node.js Express Server** | Nag-iisa o maliit lamang ang development team ng thesis project. | May instant authentication, PostgreSQL RLS, auto-generated REST APIs, at real-time sync. | Vendor lock-in sa Supabase BaaS ecosystem. | `src/services/supabaseClient.ts` |
| **4. On-Device MediaPipe via Headless WebView** | Bawal mag-upload ng video dahil sa data privacy ng estudyante at cloud storage cost. | Walang video upload; 100% private; real-time audio at visual guidance. | Nangangailangan ng internet sa first load para i-download ang model sa cache ng WebView. | `src/utils/mediapipePoseHtml.ts` |
| **5. Decoupled Activity Status from Student State** | Ang activity ay pag-aari ng klase; ang submission ay pag-aari ng estudyante. | Hindi nasasara ang activity sa ibang kaklase kapag may isang estudyanteng nag-submit. | Kinailangan magdagdag ng hiwalay na `determineAssessmentEligibility` helper. | `src/services/backendMappers.ts#L325` |
| **6. Active 2.5s Watchdog & Frame Sequence IDs** | Maaaring mag-drop ng frame ang mobile camera o mag-lag ang WebView garbage collection. | Hindi na permanenteng nagfi-freeze ang camera feed; naitatapon ang mga lumang (stale) frames. | May kaunting CPU overhead sa pagpapatakbo ng timer sa bawat frame dispatch. | `CameraAssessmentPreviewModal.tsx#L145` |
| **7. Centralized Design System with Green Palette** | Sumasalamin sa official branding ng CvSU at nagbibigay ng athletic academic look. | Isang palitan lamang sa `theme.ts`, magbabago ang kulay sa lahat ng screens at modals. | Bawal maglagay ng hardcoded hex colors (`#359C48`) sa mga components. | `src/constants/theme.ts` |


---

# Chapter 15: UI, Styling, and Design System

Ang visual presentation ng PEMotion ay hindi gumagamit ng mga random na kulay. Ito ay nakabatay sa isang standardized **Centralized Design System** na matatagpuan sa [src/constants/theme.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/constants/theme.ts).

### 15.1 Ang 11-Step Green Color Palette
Sumasalamin ang berde sa opisyal na kulay ng Cavite State University (CvSU) at nagbibigay ng sariwa, pampalakas, at pang-atletikong pakiramdam:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        GREEN THEME PALETTE                             │
├─────────┬──────────┬───────────────────────────────────────────────────┤
│ Token   │ Hex Code │ Semantic Role sa PEMotion                         │
├─────────┼──────────┼───────────────────────────────────────────────────┤
│ 50      │ #ECF8EE  │ Main screen canvas backdrop; soft chip background │
│ 100     │ #CAEDD0  │ Surface secondary; card borders; inactive pills   │
│ 200     │ #A8E1B2  │ Structural dividers; input borders                │
│ 300     │ #85D594  │ Active posture skeleton bones (Svg line)          │
│ 400     │ #63CA76  │ Accent highlights; success feedback banners       │
│ 500     │ #41BE58  │ Bright green call-to-action indicators            │
│ 600     │ #359C48  │ Primary Brand Color (Buttons, active tabs)        │
│ 700     │ #2D853D  │ Primary Pressed / Active Touch feedback           │
│ 800     │ #1E5728  │ Subtitle text, body copy (> 7:1 contrast)         │
│ 900     │ #123519  │ Primary Headings, Titles, Dark surfaces (> 10:1)  │
│ 950     │ #071309  │ Deep dark canvas; HUD backdrop; shadows           │
└─────────┴──────────┴───────────────────────────────────────────────────┘
```

### 15.2 Accessibility at WCAG 2.1 AA+ Compliance
Sa mobile development, ang accessibility ay napakahalaga. Hindi sapat na maganda ang kulay; dapat ay nababasa ito ng mga estudyanteng may visual impairments o kapag nasisinagan ng matinding sikat ng araw sa gym o oval.
* **Heading Text (`textPrimary: #123519`) against White (`#FFFFFF`):** Contrast ratio ay **13.6:1** (lumampas sa standard na 4.5:1).
* **Body Text (`textSecondary: #1E5728`) against Canvas (`#ECF8EE`):** Contrast ratio ay **8.6:1** (lumampas sa standard na 4.5:1).
* **Button Text (`#FFFFFF`) against Primary Green (`#359C48`):** Contrast ratio ay **3.5:1** (lumampas sa requirement para sa large, bold interactive buttons).

### 15.3 Reusable Component Architecture
Sa halip na magsulat ng mahahabang `StyleSheet` blocks sa bawat screen, gumawa tayo ng modular UI building blocks sa `src/components/common/`:

```
┌────────────────────────────────────────────────────────┐
│             Reusable Atomic Components                 │
├────────────────────────────────────────────────────────┤
│ • Button.tsx: Primary, Secondary, Outline, Disabled    │
│ • Input.tsx: Textbox with Feather icons & error labels │
│ • Card.tsx: Rounded elevated surfaces with shadows     │
│ • Badge.tsx: Color-coded status pills (Graded/Ongoing) │
│ • Header.tsx: Avatar, title, initials, & notification  │
│ • FilterTabs.tsx: Horizontal scrollable category tabs  │
│ • RoleToggle.tsx: Student vs Teacher interactive switch│
│ • BottomTabBar.tsx: Floating bottom navigation bar     │
└────────────────────────────────────────────────────────┘
```

### 15.4 Animated Wave Background
Sa mga authentication screens (Login, Register, Forgot Password, Reset Password), makikita ang isang eleganteng umaalong wave background na gawa sa SVG:
* **File:** [src/components/auth/AnimatedWaveBackground.tsx](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/components/auth/AnimatedWaveBackground.tsx)
* **Paano ito gumagana:** Gumagamit ito ng React Native `Animated.timing` API na nag-i-interpolate ng horizontal transform values mula 0 hanggang 1 sa isang infinite loop (`useNativeDriver: true`). Hindi nito pinapabagal ang UI dahil ang animation ay kinakalkula direkta sa GPU compositor thread.

---

# Chapter 16: Environment Variables and Configuration

Upang mapanatiling ligtas ang source code kapag ini-upload sa GitHub o ipinapasa sa mga kaklase, ang mga configuration keys ay hindi dapat i-hardcode sa loob ng TypeScript files.

### 16.1 Supported Environment Variables Table

| Variable Name | Purpose sa PEMotion | Required? | Saan Ito Ginagamit? | Sample Placeholder Value |
| :--- | :--- | :--- | :--- | :--- |
| `EXPO_PUBLIC_SUPABASE_URL` | Ang HTTPS REST API endpoint ng iyong Supabase cloud project | **OO (Strict)** | [supabaseClient.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/supabaseClient.ts#L17) | `https://your-ref.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Ang public client access key (o publishable key) para sa Supabase Auth at RLS | **OO (Strict)** | [supabaseClient.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/supabaseClient.ts#L18) | `sb_publishable_xxxxxx...` |
| `EXPO_PUBLIC_RESET_REDIRECT_URL` | Runtime override para sa deep link redirection sa password reset | **HINDI (Optional)** | [authService.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/authService.ts#L22) | `pemotion://reset-password` |

### 16.2 Paano binabasa ng Expo ang Variables?
Sa Expo SDK 58, ang anumang environment variable na may prefix na **`EXPO_PUBLIC_`** ay awtomatikong binabasa ng Metro bundler at ginagawang available sa pamamagitan ng `process.env.EXPO_PUBLIC_...` nang hindi nangangailangan ng `react-native-dotenv` o third-party native libraries.

### 16.3 Ligtas na Pagsusuri Gamit ang `checkSupabaseConfig()`
Sa [src/services/supabaseClient.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/supabaseClient.ts#L16):
May validator tayo na sumusuri kung ang environment variables ay nawawala o nananatiling unedited placeholder (halimbawa kung naglalaman pa ito ng string na `"YOUR_PROJECT_REF"`):
```typescript
export function evaluateSupabaseEnv(rawUrl?: string, rawAnonKey?: string): SupabaseConfigStatus {
  const isPlaceholderUrl = !url || url.includes('<YOUR_PROJECT_REF>') || !url.startsWith('https://');
  const isPlaceholderKey = !anonKey || anonKey.length < 20;

  if (isPlaceholderUrl || isPlaceholderKey) {
    return { isConfigured: false, errorMessage: 'Please configure .env.local with valid Supabase credentials.' };
  }
  return { isConfigured: true, errorMessage: null };
}
```
Hindi nito inilalantad ang credentials sa console logs; nagbabalik lamang ito ng boolean flag na nagbababala sa developer kung may kulang.

---

# Chapter 17: Testing and Quality Assurance

Ang pagsusuri sa PEMotion ay binubuo ng static analysis, dependency diagnostics, unit testing, at production bundling.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PEMotion Test Suite                             │
├─────────────────────┬───────────────────┬──────────────┬───────────────┤
│ Test Command        │ Target Script     │ Test Count   │ Status        │
├─────────────────────┼───────────────────┼──────────────┼───────────────┤
│ npm run test:pose   │ poseAssessment... │ 7 Tests      │ 7/7 PASSED    │
│ npm run test:phase3 │ phase3Backend...  │ 13 Tests     │ 13/13 PASSED  │
│ npm run test:theme  │ greenTheme...     │ 5 Tests      │ 5/5 PASSED    │
│ npx tsc --noEmit    │ TypeScript Comp.  │ 912 Modules  │ 0 ERRORS      │
│ npx expo-doctor     │ Project Doctor    │ 20 Checks    │ 20/20 PASSED  │
│ npx expo export     │ Metro Hermes      │ Full Bundle  │ 3.1MB HBC OK  │
└─────────────────────┴───────────────────┴──────────────┴───────────────┘
```

### 17.1 Detalyadong Paliwanag sa Bawat Test Suite

#### 1. Pose Engine Unit Test Suite (`npm run test:pose`)
* **File:** [src/utils/__tests__/poseAssessmentEngine.test.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/utils/__tests__/poseAssessmentEngine.test.ts)
* **Ano ang sinusubukan:** Ang mathematical calculations ng mga angles, EMA smoothing filter, at phase transitions para sa 5 thesis exercises gamit ang mock synthetic landmark data.
* **Mga Kaso:**
  - *Test 1:* Ang taong nakatayo lang nang tuwid ay hindi dapat mag-produce ng repetitions.
  - *Test 2:* Ang kalahating squat (hindi bumaba sa $112^\circ$) ay ibinabasura at hindi binibilang.
  - *Test 3:* Ang buong push-up cycle ay binibilang lamang kapag nakaunat ang likod.
  - *Test 4:* Ang jumping jack ay binibilang lamang kapag sabay na bumuka ang paa at tumaas ang kamay sa itaas ng balikat.
  - *Test 5:* Ang lunges ay sinusuri ang lead knee at rear knee angles nang hiwalay.
  - *Test 6:* Ang plank hold timer ay naiipon lamang kapag tuwid ang katawan ($152^\circ$ to $198^\circ$).
  - *Test 7:* Ang occluded o nawawalang kasukasuan ay ligtas na minamarkahang `out_of_frame` nang hindi nagka-crash.

#### 2. Phase 3 Backend Test Suite (`npm run test:phase3`)
* **File:** [src/services/__tests__/phase3Backend.test.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/services/__tests__/phase3Backend.test.ts)
* **Ano ang sinusubukan:** Ang data transformations, deep link parsing, activity gating, at offline conflict deduplication.
* **Mga Kaso:**
  - *Test 11:* Sinusuri ang pag-parse ng PKCE recovery codes, token fragments, at error codes (`otp_expired`).
  - *Test 12:* Sinusuri ang `determineAssessmentEligibility` para sa open, closed, graded, at pending activities.
  - *Test 13:* Sinusuri na ang `target_reps` ay napupunuan para sa rep exercises, `target_duration_seconds` para sa Plank, at may backward compatibility para sa lumang rows.

#### 3. Green Theme Test Suite (`npm run test:theme`)
* **File:** [src/constants/__tests__/greenTheme.test.ts](file:///c:/Users/paulj/Documents/THESIS%20FILES/PEMotion/src/constants/__tests__/greenTheme.test.ts)
* **Ano ang sinusubukan:** Sinisigurong kumpleto ang 11 green tokens (50 hanggang 950) at sumusunod ang visual contrast sa WCAG 2.1 AA requirements.

### 17.2 Pagsusuri ng Antas ng Pagsusulit (Testing Pyramid)

| Antas ng Test | Ano ang Pinapatunayan Nito? | Ano ang HINDI Nito Pinapatunayan? |
| :--- | :--- | :--- |
| **Unit Test (`npm run test:*`)** | Tama ang math, formulas, transformations, at state machine logic sa memory. | Hindi nito pinapatunayan kung gumagana ang camera hardware ng cellphone o kung maganda ang signal ng WiFi. |
| **Type Checking (`npx tsc --noEmit`)** | Walang missing properties, type mismatches, o maling parameter names sa buong code. | Hindi nito sinusubukan ang actual business logic o kung maganda ang takbo ng UI animation. |
| **Expo Doctor (`npx expo-doctor`)** | Compatible ang lahat ng installed libraries sa kasalukuyang Expo SDK version. | Hindi nito sinusubukan kung may bug sa loob ng iyong sariling components. |
| **Metro Export (`npx expo export`)** | Nabubuo ang buong JavaScript bundle nang walang missing imported files o syntax errors. | Hindi nito pinapatunayan ang actual FPS (frames per second) ng camera sa lumang smartphone. |
| **Physical Device Test** | Gumagana ang tunay na camera sensor, mabilis ang MediaPipe pose tracking, at naririnig ang audio cues sa totoong mundo. | Nangangailangan ng pisikal na Android device at actual na ehersisyo ng tao sa harap ng camera. |

---

# Chapter 18: Debugging and Troubleshooting Guide

Kapag may pumalyang feature habang nagde-develop, sundin ang gabay na ito:

### 1. "MediaPipe Pose Landmarker model failed to initialize"
* **Dahilan:** Walang internet connection ang cellphone sa pinakaunang pagbukas ng camera modal, o kaya ay na-block ng firewall ang jsDelivr CDN.
* **Paano I-investigate:** Tingnan kung nakakonekta ang phone sa WiFi. Pindutin ang bagong button na **"Retry Pose Model"** sa warning banner ng modal.
* **Lunas:** Siguraduhing may active internet sa unang pagbukas ng app upang ma-download at mai-cache ng Android WebView ang ~6MB na WASM at model files.

### 2. "Camera Feed Freezes / Stuck in In-Flight Frame"
* **Dahilan:** Nabigo ang camera hardware sa pagpasa ng frame o nag-drop ang memory bridge.
* **Paano I-investigate:** Panoorin kung nag-re-recover ang feed matapos ang 2.5 segundo.
* **Bakit naayos:** Dahil sa ating **Active 2.5s Watchdog**, kapag hindi sumagot ang worker sa loob ng 2500ms, kusa nitong tinatawag ang `window.resetFrameProcessing()` at muling ini-schedule ang capture loop.

### 3. "Password Reset Link does not open the app"
* **Dahilan:** Sinusubukan ang link sa **Expo Go** nang walang custom scheme routing, o kaya ay hindi naidagdag ang `pemotion://*` sa Supabase Redirect Allowlist.
* **Lunas:**
  1. Buksan ang Supabase Dashboard > Authentication > URL Configuration > Redirect URLs.
  2. Idagdag ang `pemotion://*` at `pemotion://reset-password`.
  3. Para sa Expo Go testing, mag-set ng temporary HTTPS redirect o mag-build ng EAS development client gamit ang `npx expo run:android`.

### 4. "Activity Closed: Cannot Start Assessment"
* **Dahilan:** Ang assignment ay minarkahan nang `Closed` ng guro o lumipas na ang deadline.
* **Paliwanag:** Normal na pag-uugali ito ng system alinsunod sa **DEF-04** fix. Ang closed activity ay hindi na tumatanggap ng mga bagong submission upang masunod ang academic deadlines.

### 5. "TypeScript Error TS2345: Argument of type is not assignable"
* **Dahilan:** May naipasa kang property sa component na hindi tumutugma sa interface sa `src/types/index.ts`.
* **Lunas:** Patakbuhin ang `npx tsc --noEmit` sa terminal upang makita ang eksaktong file at line number kung saan may mismatch.

---

# Chapter 19: Rebuilding PEMotion From Scratch
### The Sequential 13-Phase Development Roadmap

Kung bubuuin mo ang PEMotion mula sa isang blangkong folder, ito ang eksaktong pagkakasunod-sunod ng mga hakbang na dapat mong gawin:

```mermaid
flowchart TD
    P1["Phase 1: Requirements & Thesis Scope"] --> P2["Phase 2: Project Init & Tools"]
    P2 --> P3["Phase 3: Folder Structure & Types"]
    P3 --> P4["Phase 4: Design Tokens & Base UI"]
    P4 --> P5["Phase 5: Supabase Setup & Migrations"]
    P5 --> P6["Phase 6: Auth & Session Management"]
    P6 --> P7["Phase 7: Navigation & Role Routing"]
    P7 --> P8["Phase 8: Student & Teacher Screens"]
    P8 --> P9["Phase 9: Camera & Headless WebView"]
    P9 --> P10["Phase 10: MediaPipe Pose WASM Worker"]
    P10 --> P11["Phase 11: Angle Math & Rep Engine"]
    P11 --> P12["Phase 12: Gating, Persistence & Tests"]
    P12 --> P13["Phase 13: Android Build & Field Testing"]
```

### Phase 1: Requirements and Thesis Scope
* **Layunin:** Tukuyin kung ano lamang ang kayang gawin ng thesis project upang maiwasan ang feature creep.
* **Gagawin:** I-finalize ang 5 ehersisyo (Squat, Push-up, Jumping Jack, Lunges, Plank). I-define ang roles: Student at Teacher lamang.

### Phase 2: Environment and Project Initialization
* **Layunin:** Gumawa ng bagong Expo React Native project gamit ang pinakabagong stable SDK.
* **Commands:**
  ```bash
  npx create-expo-app PEMotion --template blank-typescript
  cd PEMotion
  npx expo install expo-camera expo-font expo-status-bar react-native-safe-area-context react-native-svg react-native-webview @react-native-async-storage/async-storage @expo/vector-icons
  npm install @supabase/supabase-js
  ```

### Phase 3: Folder Structure and Data Types
* **Layunin:** Ihanda ang `src/types/index.ts` bago magsulat ng anumang UI.
* **Gagawin:** I-define ang `Activity`, `Submission`, `PoseLandmark`, `ExerciseSessionMetrics`, at `UserProfileRecord` interfaces.

### Phase 4: Design Tokens and Base UI Components
* **Layunin:** Buuin ang `src/constants/theme.ts` gamit ang 11-step green palette.
* **Gagawin:** Gumawa ng atomic components: `Button.tsx`, `Card.tsx`, `Input.tsx`, `Badge.tsx`, at `Header.tsx`.

### Phase 5: Supabase Setup and Database Migrations
* **Layunin:** Gumawa ng project sa Supabase at patakbuhin ang SQL schema migration.
* **Gagawin:** I-execute ang tables para sa `profiles`, `classes`, `activities`, at `submissions`, kasama ang triggers at RLS policies.

### Phase 6: Authentication and Session Management
* **Layunin:** Ikonekta ang Supabase client gamit ang AsyncStorage singleton sa `supabaseClient.ts`.
* **Gagawin:** Buuin ang `authService.ts` para sa sign-up, login gamit ang password, session restoration, at password reset deep-linking.

### Phase 7: Navigation and Role-Based Routing
* **Layunin:** Buuin ang central screen orchestrator sa `AppNavigator.tsx`.
* **Gagawin:** Maglagay ng state para sa authenticated user; kung student, i-load ang student tab bar; kung teacher, i-load ang instructor dashboard.

### Phase 8: Student and Teacher Management Screens
* **Layunin:** Buuin ang screens para sa pagpapakita ng assignments at submissions.
* **Gagawin:** Buuin ang `StudentDashboardScreen`, `StudentActivitiesScreen`, `TeacherDashboardScreen`, at `TeacherSubmissionsScreen` (na may dynamic section filtering).

### Phase 9: Camera and Headless WebView Integration
* **Layunin:** Kunin ang native camera stream at i-link ito sa WebView worker.
* **Gagawin:** Buuin ang `CameraAssessmentPreviewModal.tsx` gamit ang `CameraView` mula sa `expo-camera`, at maglagay ng hidden `<WebView>` element.

### Phase 10: MediaPipe Pose WASM Worker Script
* **Layunin:** Ipatupad ang in-DOM browser script sa `mediapipePoseHtml.ts`.
* **Gagawin:** I-load ang `@mediapipe/tasks-vision` bundle, i-initialize ang `PoseLandmarker` gamit ang `GPU` delegate (may fallback sa `CPU`), at gumawa ng `window.processBase64Frame` function.

### Phase 11: Angle Mathematics and Exercise State Machine
* **Layunin:** Buuin ang purong mathematical analysis logic sa `poseAssessmentEngine.ts`.
* **Gagawin:** Isulat ang `calculateJointAngle` gamit ang `atan2`, ang EMA filter gamit ang $\alpha = 0.38$, at ang FSM para sa pag-detect ng descent, bottom, at rep completion.

### Phase 12: Assessment Gating, Persistence, and Unit Testing
* **Layunin:** Ikabit ang camera assessment sa Supabase repository at gumawa ng unit tests.
* **Gagawin:** Isulat ang `determineAssessmentEligibility` upang harangan ang closed activities, ipatupad ang `persistSubmissionToCloud`, at patakbuhin ang `npm run test:pose` at `npm run test:phase3`.

### Phase 13: Android Build and Field Deployment
* **Layunin:** Subukan ang application sa totoong mga estudyante at guro.
* **Gagawin:** I-compile ang production bundle gamit ang `npx expo export --platform android` at mag-build ng standalone APK gamit ang EAS Build para sa field testing sa campus.


---

# Chapter 20: Deployment and Physical-Device Testing

Bago dalhin ang PEMotion sa physical education classes para sa aktwal na thesis data gathering, kailangang maunawaan kung paano ito i-deploy at subukan sa totoong mga Android smartphones.

```mermaid
flowchart LR
    Dev["1. Local Source Code (TypeScript)"] --> Bundler["2. Metro Bundler (npx expo export)"]
    Bundler --> Bytecode["3. Hermes Bytecode (.hbc & Assets)"]
    Bytecode --> EAS["4. EAS Build Cloud (eas build --platform android)"]
    EAS --> APK["5. Standalone Android APK / AAB"]
    APK --> Device["6. Physical Android Phone (Campus Field Testing)"]
```

### 20.1 Expo Go vs EAS Standalone Development Build
* **Expo Go (Sandbox Testing):**
  Napakagandang gamitin habang nagde-develop sa computer dahil mabilis itong mag-reload (Fast Refresh) tuwing may binabago sa code. Subalit may limitasyon ito: **hindi nito sinusuportahan ang custom scheme deep linking** tulad ng `pemotion://reset-password` dahil naka-sandbox ito sa loob ng Expo client app.
* **EAS Development Build (Custom Native APK):**
  Para sa opisyal na thesis evaluation at pagsubok sa mga estudyante, inirerekomenda ang pag-build ng standalone development APK gamit ang Expo Application Services (EAS):
  ```bash
  # 1. I-install ang EAS CLI
  npm install -g eas-cli

  # 2. Mag-login sa iyong Expo account
  eas login

  # 3. I-configure ang EAS build profile
  eas build:configure

  # 4. Mag-build ng installable APK para sa Android testing
  eas build --profile development --platform android
  ```

### 20.2 Field Testing Checklist sa Campus
Kapag susubukan na ang app sa physical education class sa CvSU, sundin ang sumusunod na pamantayan:
1. **Posisyon ng Camera:** Ilagay ang cellphone sa tripod o patayo sa sahig nang may distansyang 2 hanggang 3 metro mula sa estudyante upang makita ang buong katawan mula ulo hanggang paa.
2. **Kalinawan ng Ilaw (Lighting):** Siguraduhing maliwanag ang paligid. Ang malabong ilaw ay nagdudulot ng mababang landmark visibility score ($< 0.45$) na magti-trigger ng `"Key joints partially occluded"` warning sa app.
3. **Kasuotan:** Mas mabilis makita ng MediaPipe ang kasukasuan kapag fit o standard athletic PE uniform ang suot kaysa sa sobrang luluwang na pantalon o jacket na nagtatago sa hugis ng tuhod at siko.
4. **Internet sa First Load:** Tiyaking nakakonekta ang phone sa WiFi o mobile data sa unang pagbukas ng camera modal upang mai-cache ng WebView ang MediaPipe model file.

---

# Chapter 21: Security, Limitations, and Technical Debt

Ang isang matapat at de-kalidad na thesis document ay hindi nagtatago ng mga limitasyon ng system. Narito ang tapat na pagsusuri sa kasalukuyang estado ng PEMotion:

### 21.1 Security Controls Implemented
* **No Secret Leaks:** Ang client code ay gumagamit lamang ng public `anon` key. Ang privileged `service_role` key ay hindi kailanman inilagay sa frontend repository.
* **Database-Enforced Authorization:** Ang Row Level Security (RLS) sa PostgreSQL ang nagpapatupad ng access limits, kaya kahit i-modify ng estudyante ang source code sa kanyang cellphone, hindi niya mababago ang grades o activities sa database.
* **Privilege Escalation Prevention:** May database trigger (`enforce_profile_update_security`) na awtomatikong humaharang sa anumang pagtatangkang palitan ang `role` mula `student` patungong `teacher`.
* **Restricted WebView Sandbox:** Ang MediaPipe WebView ay may mahigpit na `originWhitelist` (`cdn.jsdelivr.net`, `storage.googleapis.com`, at `about:blank`), may `mixedContentMode="never"`, at may navigation guard laban sa malicious external redirects.

### 21.2 Technical Limitations and Unfinished Tasks
1. **First-Load Internet Dependency:** Bagamat tumatakbo ang AI inference nang lokal sa device nang walang video upload, nangangailangan pa rin ito ng internet sa pinakaunang pagkakataon na buksan ang camera upang ma-download ang ~6 MB MediaPipe WASM package sa local cache ng WebView.
2. **Hardware Variance at Thermal Throttling:** Sa mga modernong Android phone (e.g. Snapdragon 700/800 series o Dimensity series), ang frame processing ay pumapalo sa smooth 15–20 FPS. Subalit sa mga low-end o lumang budget phones, maaaring mag-init ang device at bumaba ang speed sa 8–10 FPS habang nagtatagal ang ehersisyo.
3. **Deferred Legacy Code:** Ang `localAssessmentRepository.ts` at `mockData.ts` ay nananatili sa repo bilang deferred cleanup candidates. Bagamat hindi nakakaapekto sa production, kailangan itong pormal na alisin sa hinaharap matapos ang thesis defense.

---

# Chapter 22: Glossary for Beginners

Narito ang madaling maunawaang gabay sa mga teknikal na salitang ginagamit sa PEMotion:

* **API (Application Programming Interface):** Ang tulay na nagpapahintulot sa mobile app na makipag-usap sa cloud database ng Supabase upang kumuha o magpasa ng datos.
* **Async / Await:** Isang paraan sa TypeScript upang magsagawa ng matagal na gawain (tulad ng pagkuha ng data sa internet) nang hindi pinapatigil o pinapa-freeze ang screen ng cellphone.
* **Component:** Isang modular at reusable na bahagi ng user interface sa React Native (halimbawa: isang button, card, o modal).
* **Computer Vision:** Sangay ng Artificial Intelligence (AI) na nagtuturo sa mga computer at cellphone na "makakita" at umintindi ng mga imahe o video tulad ng tao.
* **Deep Linking:** Isang specialized URL scheme (tulad ng `pemotion://reset-password`) na nagbubukas ng partikular na screen sa loob ng mobile app sa halip na sa karaniwang web browser.
* **EMA (Exponential Moving Average):** Isang mathematical formula na nagpapakinis sa mga nanginginig na koordinasyon ng camera upang maging stable ang pagsukat ng anggulo.
* **Expo:** Isang framework na nagpapadali sa pagbuo, pagpapatakbo, at pag-test ng React Native apps sa totoong cellphone nang hindi kailangang mag-compile ng kumplikadong Java code.
* **Hermes:** Ang optimized JavaScript engine na binuo ng Meta para sa React Native sa Android na nagko-convert ng code patungong compact bytecode (`.hbc`).
* **Hysteresis:** Isang disenyong pang-engineering kung saan nangangailangan ng ilang magkakasunod na frames bago tanggapin ang pagbabago ng estado (phase transition), upang maiwasan ang maling pagbilang dulot ng mabilisang sensor flickers.
* **Inference:** Ang proseso kung saan sinusuri ng neural network model ang isang camera frame upang ilabas ang mga coordinates ng kasukasuan.
* **JSON Web Token (JWT):** Isang secure at cryptographically signed digital token na ibinibigay ng Supabase matapos mag-login ang user, na nagpapatunay ng kanyang identity.
* **Landmark:** Isang partikular na coordinate sa katawan (may $x$, $y$, $z$, at visibility) na natutukoy ng MediaPipe (halimbawa: kaliwang tuhod o kanang balikat).
* **MediaPipe:** Ang machine learning library mula sa Google Research na nagpapatakbo ng Pose Landmarker neural network sa device.
* **PostgreSQL:** Ang makapangyarihang open-source relational database engine na nag-iimbak ng mga talaan ng PEMotion sa Supabase.
* **Props (Properties):** Ang mga datos o configuration parameters na ipinapasa mula sa parent component patungo sa child component (halimbawa: ang `title` o `onPress` ng Button).
* **Row Level Security (RLS):** Isang security feature kung saan ang PostgreSQL database mismo ang sumusuri kung may karapatan ang kasalukuyang user na magbasa o magbago ng partikular na row sa talahanayan.
* **State (`useState`):** Ang memorya ng isang component sa React Native na nag-iingat ng datos na maaaring magbago sa paglipas ng panahon (halimbawa: ang bilang ng nagawang squats).
* **Supabase:** Ang open-source Backend-as-a-Service platform na nagbibigay ng database, authentication, at cloud APIs para sa PEMotion.
* **TypeScript:** Ang programming language na nagdaragdag ng strict static type checking sa JavaScript upang maiwasan ang mga bugs sa production.
* **Watchdog Timer:** Isang background recovery mechanism na nagre-reset sa frame processing flag kapag hindi sumagot ang worker sa loob ng 2.5 segundo, upang maiwasan ang pag-freeze ng camera feed.
* **WebAssembly (WASM):** Isang mabilis at compact na binary code format na nagbibigay-daan upang tumakbo ang MediaPipe neural network sa loob ng WebView sa bilis na halos katumbas ng native C++ code.

---

# Chapter 23: Learning Roadmap for the Developer

Kung nais mong maging master sa pag-maintain at pagpapalawak ng PEMotion para sa iyong thesis defense at sa iyong hinaharap bilang mobile software engineer, sundin ang 13-stage learning roadmap na ito:

```
┌────────────────────────────────────────────────────────────────────────┐
│                     DEVELOPER LEARNING ROADMAP                         │
├───────┬───────────────────────────┬────────────────────────────────────┤
│ Stage │ Topic to Master           │ Recommended File to Study sa Repo  │
├───────┼───────────────────────────┼────────────────────────────────────┤
│ 1     │ Modern TypeScript Types   │ src/types/index.ts                 │
│ 2     │ Centralized Design System │ src/constants/theme.ts             │
│ 3     │ Reusable UI Components    │ src/components/common/Button.tsx   │
│ 4     │ Pure Business Logic Mapp. │ src/services/backendMappers.ts     │
│ 5     │ Trigonometry & Angle Math │ src/utils/poseAssessmentEngine.ts  │
│ 6     │ Mobile Camera & Permissions│ src/components/modals/Camera...    │
│ 7     │ Headless WebView & WASM   │ src/utils/mediapipePoseHtml.ts     │
│ 8     │ Supabase Client & Storage │ src/services/supabaseClient.ts     │
│ 9     │ Authentication & Deep Link│ src/services/authService.ts        │
│ 10    │ Relational DB & Cloud Repo│ src/services/cloudAssessment...    │
│ 11    │ Screen Routing & Lifecycle│ src/navigation/AppNavigator.tsx    │
│ 12    │ Automated Unit Testing    │ src/services/__tests__/phase3...   │
│ 13    │ Android Packaging & EAS   │ app.json & package.json            │
└───────┴───────────────────────────┴────────────────────────────────────┘
```

### Detalyadong Gabay sa Bawat Stage:

#### Stage 1: TypeScript Interfaces at Data Modeling
* **Ano ang aaralin:** Interfaces, Union Types (`'student' | 'teacher'`), Optional properties (`?`), at Type Assertions (`as const`).
* **Bakit kailangan:** Ito ang blueprint ng buong system. Kapag naiintindihan mo ang `src/types/index.ts`, alam mo na kung anong data ang dumadaloy sa bawat sulok ng app.
* **Practice Task:** Subukang magdagdag ng bagong property sa `UserProfileRecord` (halimbawa: `yearLevel: string;`) at patakbuhin ang `npx tsc --noEmit` para makita kung saang files maghahanap ng update ang compiler.

#### Stage 2: Centralized Styling at Design Tokens
* **Ano ang aaralin:** Semantic mapping ng kulay, WCAG contrast ratios, at pag-iwas sa hardcoded styling.
* **Bakit kailangan:** Kapag hiningi ng iyong thesis adviser na gawing bahagyang mas matingkad ang berde, isang linya lang sa `src/constants/theme.ts` ang babaguhin mo sa halip na mag-edit ng 20 magkakahiwalay na screens.

#### Stage 3: Atomic Component Design
* **Ano ang aaralin:** React Native primitives (`View`, `Text`, `TouchableOpacity`, `StyleSheet`), props destructuring, at conditional styles.
* **Bakit kailangan:** Pinipigilan nito ang code duplication at pinapanatiling malinis ang mga screen files.

#### Stage 4: Pure Functions at Data Mappers
* **Ano ang aaralin:** Deterministic functions (functions na palaging pareho ang output kapag pareho ang input nang walang side effects), string regex parsing, at eligibility gating.
* **Bakit kailangan:** Ang pure functions ang pinakamadaling i-test at hindi nagiging sanhi ng kakaibang bugs sa mobile app.

#### Stage 5: Applied Biomechanics at Joint Angle Math
* **Ano ang aaralin:** 2D Cartesian coordinates, Arctangent 2 (`atan2`), Radian-to-Degree conversion, at Exponential Moving Average (EMA) filtering.
* **Bakit kailangan:** Ito ang pinaka-kakaibang siyentipikong kontribusyon ng iyong thesis. Dito mo maipapaliwanag sa panel kung paano nako-convert ang camera feed patungong numerical scores.

#### Stage 6: Camera Lifecycle at Concurrency Guards
* **Ano ang aaralin:** `expo-camera`, asynchronous photo capture, `useRef` para sa thread flags nang hindi nagti-trigger ng unneeded re-renders, at `AppState` lifecycle listeners.
* **Bakit kailangan:** Upang maiwasan ang battery drain, camera crashes, at memory leaks habang nag-e-ehersisyo ang estudyante.

#### Stage 7: Headless WebView at Browser Bridges
* **Ano ang aaralin:** `react-native-webview`, JavaScript injection (`injectJavaScript`), and two-way postMessage communication protocol.
* **Bakit kailangan:** Nagbibigay-daan ito para magamit ang makapangyarihang web-based machine learning tools sa loob ng mobile app nang hindi nagiging sanhi ng UI stutter.

#### Stage 8: Persistent Session State at AsyncStorage
* **Ano ang aaralin:** Mobile local storage, JWT token lifecycles, and automatic session restoration.
* **Bakit kailangan:** Para maging maganda ang user experience at hindi kailangang mag-login ng mag-aaral sa bawat pagbukas ng cellphone.

#### Stage 9: Deep Linking at PKCE Auth Flows
* **Ano ang aaralin:** OS intent filters, custom URL schemes (`pemotion://`), and handling dynamic link events on cold-boot vs background resumption.
* **Bakit kailangan:** Para gumana nang propesyonal ang password recovery mula sa email patungo sa mobile screen.

#### Stage 10: PostgreSQL Schema at Row Level Security
* **Ano ang aaralin:** SQL Primary Keys, Foreign Key cascades, database triggers, security definer functions, and RLS policies.
* **Bakit kailangan:** Ito ang panangga laban sa data tampering at nagtitiyak na ligtas at pribado ang grades ng bawat estudyante.

#### Stage 11: Navigation Orchestration
* **Ano ang aaralin:** Multi-role conditional screen rendering, modal dialog coordination, and tab state management.
* **Bakit kailangan:** Pinagdurugtong nito ang lahat ng screens upang maging isang buo at maayos na mobile application.

#### Stage 12: Automated Quality Assurance
* **Ano ang aaralin:** Node.js assertion testing, unit testing methodologies, mock synthetic data generation, and static diagnostic tools.
* **Bakit kailangan:** Nagbibigay ng matibay na ebidensya sa iyong thesis defense na ang iyong software ay dumaan sa masusing pagsusuri at hindi lamang umaasa sa "suwerte" na gumagana ito.

#### Stage 13: Mobile Distribution at Field Deployment
* **Ano ang aaralin:** Android APK/AAB compilation, Hermes bytecode generation, app signing certificates, and physical field testing.
* **Bakit kailangan:** Ito ang huling yugto upang maipagamit ang application sa mga totoong estudyante at guro sa Cavite State University, at magtagumpay sa iyong thesis defense!

---
*End of PEMotion From-Scratch Development, Architecture, and Engineering Guide.*
