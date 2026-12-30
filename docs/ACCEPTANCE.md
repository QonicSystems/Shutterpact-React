# Release verification

## Local test build

This build runs against the standalone API and PostgreSQL on the development Mac. Start `npm run local`, then run `npm run local:ios` or `npm run local:android` in a second terminal. Both launchers generate a local build without public domain associations. Production signing and live external services are outside this local test.

The source artwork lives in `scripts/brand.mjs`. Check the launcher, launch screen, header, footer, account sign-in and assistant button together. Check document headers on an invoice, agreement and employment offer. The email template embeds the horizontal logo by content ID. Provider delivery still requires a live mail check.

| Platform | Verified locally |
| --- | --- |
| iOS | Xcode 27.3, iPhone 18 Pro and iPad mini (A20 Pro) simulators on the 27.3 runtime. Compiled the Debug project with Xcode local signing, installed and launched it, and checked the stacked launch artwork and rendered home screen. Local signing supplies the simulator application identifier needed for Keychain. |
| Android | Pixel 7 AVD on Android 17, API 37. Built and verified a debug-signed APK. Android lint reported no issues. Both instrumentation tests passed on the earlier local build. On the redesigned build, opened the drone category, checked the profile sheet and swiped through home photographs. Confirmed that Back closes the profile sheet and navigates from Services to Home. |
| Web | Checked both navigation layouts for horizontal page overflow and clipped heading bounds on eight public routes at widths from 320 to 2560 pixels. Browser tests verify the logo loads on public routes and the cached home page. |

The redesigned builds, screenshots and checksums live in the ignored `release-artifacts/redesign/` directory on the build Mac. The parent folder retains the earlier build. The Android APK targets API 37 with a minimum of API 26. The Apple simulator ZIP contains one locally signed `App.app` for both iPhone and iPad simulators. These builds are configured for local testing only. The commands below repeat the checks on a booted local AVD after `npm run local:android`. Select the serial shown by the launcher.

```sh
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest :app:lintDebug
adb -s emulator-5554 install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s emulator-5554 shell am instrument -w com.shutterpact.studio.test/androidx.test.runner.AndroidJUnitRunner
```

Android lint reports no issues. Gradle and Xcode emit separate toolchain diagnostics. The upstream Android library plugin reports a deprecated Gradle configuration method during secure storage setup. Xcode can report skipped App Intents metadata and a warning from the legacy Capacitor Filesystem source. Recheck these dependencies when upgrading the native toolchains.

## Automated checks

| Evidence | What the checks cover |
|---|---|
| Vitest | Search ranking, word order, spelling tolerance, active catalogue changes, registration, booking and catalog schemas, prices, discounts, roles, month rollover, CSV, HTTP route uniqueness, transparent native launch artwork, opaque iOS and PWA icon sizes and mask-safe Android icons at five densities |
| PostgreSQL and HTTP | Fresh migrations and seed, ownership, draft pricing, duplicate simulator receipts, agreement and document generation, rescheduling, messaging, 12 milestones, assignment, completion, manual folder, balance verification, delivery access, revisions, review, admin endpoints, refresh reuse, console, competing captures, expiry, OTP, authenticator codes, hiring, firing and rehiring |
| Browser | Twenty-four cases across Chromium desktop, touch tablet and WebKit phone. Public deep links, SSR careers, errors, registration, cancel and retry payment, signed agreement, invoice download, chat, payment history, admin navigation, console browsing, service comparison, date checking, offline home, installed layout navigation, photo browsing, category search, profile sheet, input focus and live creation, renaming and deactivation during an active search, carousel autoplay, pause, wraparound and reduced motion |
| Installation | Clean npm install and production build in a separate directory, local launcher, disposable fixture import rehearsal and applied import, native bundle and Capacitor project sync |

## Still required for release

- Exercise signed builds on physical iOS and Android devices, signing, associated domains, OAuth and payment returns, background and resume, accessibility, soft keyboard, rotation, download sharing and HEIC from device libraries. WebKit emulation is separate from an iOS device build.
- Verify authorized staging credentials for payment settlement, webhook delivery, reCAPTCHA, SMTP, SMS and WhatsApp, Google Sign-In, Drive and Calendar. Inspect external permissions with separate crew and customer accounts. Test queued provider failures, retries, notification recipients and AI configuration.
- Rehearse a representative data migration and independent restore. Inspect financial balances, historic records, role mappings and private files. Run destructive console acceptance only in a dedicated disposable installation.
- Compare all screens and business scenarios against the original acceptance criteria and record device, build and reviewer evidence. A passing automated suite does not certify complete parity.

## Original scenario register

These identifiers preserve the audit baseline. The group names identify review areas. The list is not a pass report.

| Story | Scenario | Group |
|---|---|---|
| SP-A1 | Customer submits a review | `reviews` |
| SP-A2 | Public site shows only approved reviews | `reviews` |
| SP-A3 | Admin moderates reviews | `reviews` |
| SP-B1 | Search, filter, date-range, CSV export on DB tables | `admin-tables-and-visits` |
| SP-B2 | Enriched analytics dashboard | `admin-tables-and-visits` |
| SP-B3 | Page-visit tracking | `admin-tables-and-visits` |
| SP-C1 | Admin sets a per-service daily cap | `availability` |
| SP-C2 | Capacity is enforced at booking | `availability` |
| SP-C3 | Customer checks availability for a date | `availability` |
| SP-C4 | Availability heatmap (customer) | `availability` |
| SP-C5 | Smart next-available suggestion | `availability` |
| SP-D1 | Join a waitlist for a full/closed date | `waitlist` |
| SP-D2 | Auto-notify on cancel / reject | `waitlist` |
| SP-D3 | Auto-notify on capacity increase & calendar re-open | `waitlist` |
| SP-E1 | Pre-shoot reminders (scheduled T-7/T-1) + manual "send to all upcoming" | `reminders-and-messages` |
| SP-E2 | Booking message thread (real-time) | `reminders-and-messages` |
| SP-E3 | In-app notifications: bell list, delete, and "Clear all" | `reminders-and-messages` |
| SP-F1 | Self-service cancellation reopens the slot | `booking-lifecycle` |
| SP-F2 | Cancelled milestones display | `booking-lifecycle` |
| SP-F3 | Reschedule with live availability | `booking-lifecycle` |
| SP-F4 | Add booking to calendar (.ics) | `booking-lifecycle` |
| SP-F5 | Download GST invoice | `booking-lifecycle` |
| SP-F6 | Add to Cart from service detail | `booking-lifecycle` |
| SP-F7 | Cancelled / rejected booking locks messaging & milestones | `booking-lifecycle` |
| SP-G1 | Service rating (social proof) | `discovery` |
| SP-G2 | Service comparison | `discovery` |
| SP-G3 | Careers "Explore all opportunities" | `discovery` |
| SP-G4 | Service detail hero shows a stock photo | `discovery` |
| SP-H1 | Open availability per date | `slot-management` |
| SP-H2 | Admin capacity heatmap + filling-fast alert | `slot-management` |
| SP-I1 | Registration & login | `identity` |
| SP-I2 | Refresh tokens (rotation, reuse-detection, logout) | `identity` |
| SP-I3 | HttpOnly cookie / CSRF posture | `identity` |
| SP-I4 | Account self-service | `identity` |
| SP-I5 | Default-deny authorization | `identity` |
| SP-I6 | Stored-XSS is escaped | `identity` |
| SP-J1 | Request correlation id | `operations` |
| SP-J2 | Actuator endpoints | `operations` |
| SP-J3 | Integrations status surface | `operations` |
| SP-J4 | Server-side pagination (Booking DB) | `operations` |
| SP-J5 | Tests & CI | `operations` |
| SP-K1 | Friendly 404 page | `recovery-and-responsive` |
| SP-K2 | SSE stream timeout handled | `recovery-and-responsive` |
| SP-K3 | Static assets & alignment | `recovery-and-responsive` |
| SP-K4 | Mobile / small-screen responsiveness (UI-only) | `recovery-and-responsive` |
| SP-L1 | Raising a service's capacity notifies its waitlisters | `waitlist-reopening` |
| SP-L2 | Re-opening a calendar date notifies its waitlisters | `waitlist-reopening` |
| SP-M1 | Google Sign-In (OAuth) | `google-integrations` |
| SP-M2 | Sign-In through a tunnel (ngrok) | `google-integrations` |
| SP-M3 | Calendar event on booking confirm | `google-integrations` |
| SP-M4 | Drive folder per booking | `google-integrations` |
| SP-M5 | Integrations status reflects real readiness | `google-integrations` |
| SP-N1 | SUPER_ADMIN-only, password-gated DB console | `data-console` |
| SP-N2 | Per-table wipe (with cascade preview) | `data-console` |
| SP-N3 | Full database wipe (triple-confirm + preserve) | `data-console` |
| SP-O1 | Messages cleaned on booking delete + explicit delete-conversation | `conversation-removal` |
| SP-P1 | Redesigned analytics with charts | `analytics-and-maintenance` |
| SP-P2 | Data-hygiene hard deletes | `analytics-and-maintenance` |
| SP-Q1 | Inline photo gallery on a delivered booking | `gallery` |
| SP-R1 | Employee creates the folder after finishing tasks | `delivery` |
| SP-R2 | Content-gated Send / Resend | `delivery` |
| SP-R3 | Revisions (Revision_NN) + auto upload task | `delivery` |
| SP-S1 | Double-booking warning (warn but allow) | `crew-conflicts` |
| SP-T1 | Customer signs the service agreement at booking confirmation | `contract` |
| SP-U1 | Enrol / enable / disable | `two-factor` |
| SP-U2 | Login requires the code | `two-factor` |
| SP-U3 | Backup / recovery codes (one-time) | `two-factor` |
| SP-U4 | Admin can reset a user's 2FA (lockout safety net) | `two-factor` |
| SP-V1 | Installable, offline-capable app | `pwa` |
| SP-W1 | Provider-agnostic config | `assistant` |
| SP-W2 | "Ask ShutterPact" website chatbot | `assistant` |
| SP-W3 | Admin booking summary | `assistant` |
| SP-W4 | Auto-draft reply in the message thread | `assistant` |
| SP-X1 | Service detail hero image | `visual-and-audit` |
| SP-X2 | Audit log no longer noisy / shows IP | `visual-and-audit` |
