# ShutterPact

<img src="public/images/brand.svg" width="260" alt="ShutterPact">

ShutterPact is a photography studio booking system. Customers compare services, reserve dates, pay, sign a service agreement, follow production and receive finished work. The studio manages people, schedules, payments and delivery in the same application.
See the [Vercel Services deployment guide](docs/VERCEL.md) for the web, API and worker configuration.


**Shutterpact-React** is an independent npm workspace. React, the Node API, the background worker, database migrations and the mobile projects all live here. No Java service, legacy database connection or legacy checkout is needed to run it.

## Run locally

Use Node 24, npm and a standard user account. The included launcher starts a private PostgreSQL 18 cluster on loopback, applies migrations, seeds initial content, creates a super administrator, and starts the API, worker and Vite.

```sh
cd Shutterpact-React
npm ci
npm run local
```

Open [the local studio](http://localhost:5173) or [staff sign-in](http://localhost:5173/admin/login). Use the same hostname throughout checkout. The launcher uses ports 5173 and 4100 and chooses a free database port. Use Ctrl+C to stop it. Restarting preserves local records.

* Register a customer with a unique email. Choose a service, fill in the event and use an available date. Local payments run in the simulator. Select success, draw a signature and accept within five minutes.
* In another browser profile, sign in as the local administrator. The generated `user`, `password` and separate `consolePassword` are in `.local/access.json`. This ignored file also contains database and session secrets. Keep it private. Approve the signed booking and assign work. Admins can assign themselves work and finish it under My tasks.
* Provider credentials are intentionally blank in this local mode. For live mail, OAuth, Drive or a remote database use the configured setup below. A manual Drive link can be submitted after task completion. The studio must manage folder permissions for manually shared links when Drive is disabled.
* The embedded database requires a supported operating system and a non-root process. If an organization blocks native npm packages, use a separately managed PostgreSQL server. Do not run two local launchers against the same data directory.

## Architecture

| Area | Responsibility |
|---|---|
| `src/app` | React Router routes, role guards, header, footer, assistant, install prompt, deep links and the notification stream |
| `src/features` | Marketing, catalog, legal, portfolio, careers, cart, checkout, availability, authentication, account, bookings, payments, employee and admin screens |
| `src/components` and `src/styles` | Shared accessible dialogs, async controls, load and retry states, error boundaries, typography, design tokens and responsive layout |
| `src/services` and `src/platform` | TanStack Query cache, Zustand session and cart, HTTP refresh coordination, native storage, external browser and downloads |
| `shared/contracts` | Shared Zod input models, role and lifecycle helpers, DTOs and currency formatting |
| `server/src/http` | NestJS on Fastify, explicitly permissioned routes, request IDs, validation errors and mutation audit |
| `server/src/modules` | Identity, studio catalog, booking, availability, payments, delivery, messaging, workforce and operations |
| `server/src/db` and `server/db` | PostgreSQL, Drizzle schema and migration journal, parameterized queries, transactional locks and optional seed |
| `server/src/integrations` and `server/src/jobs` | Documents, Paytm, Google, communications, reminders, expiry, queued delivery and retry |
| `web.mjs` and `src/entry-server.tsx` | Production static server, streamed API proxy and server rendering for home, policies and current careers openings |
| `ios` and `android` | Capacitor projects. Native clients use the same responsive React bundle and HTTPS API |
| `tests` and `scripts` | Unit tests, HTTP workflow tests, Playwright, isolated databases and platform configuration |

The web app uses React 19, strict TypeScript, Vite, React Hook Form, local variable fonts, CSS and Lucide icons. TanStack Query owns server state. Zustand holds the basket and active identity. Payment prices and capacity are recalculated on the server. The API and worker have separate entry points and share PostgreSQL. The worker claims encrypted jobs with row locks, cleans up expiring records and handles provider retries. PostgreSQL notifications fan out live events across API instances.

See [HTTP operations](docs/API.md) and the [acceptance checklist](docs/ACCEPTANCE.md).

## Catalogue search

Search indexes the active catalogue in memory on each device. It matches words across the service name, category, slug and description. For example, "wedding candid" finds "Candid Wedding Photography" and "prewedding" finds "Pre-Wedding Shoot". Results prioritize name matches and accept small spelling mistakes. A selected category limits results until you choose All.

After applying the database migrations, changes to services trigger a PostgreSQL notification at commit. Connected clients refresh the active list and rebuild the index automatically, keeping the search text. No separate indexing task is needed. Keep `/api/catalog/stream` unbuffered for immediate updates. The app refreshes after reconnecting and polls every ten seconds while the stream is unavailable and the page is visible.

## Navigating the studio

The browser home pairs a photography gallery with studio services, the booking process and client reviews. The carousel advances every five seconds on the web, iOS and Android. Use the center control to pause or play, the arrows to step through photos, or swipe on a touch screen. Rotation pauses during interaction and while the page is hidden. With Reduce Motion enabled, the carousel starts paused. Pick a category, search the catalogue and select up to three services to compare. Open the studio assistant for WhatsApp support.

Capacitor and installed standalone browsers use the app layout in `src/app/AppShell.tsx`. Home offers category shortcuts and resumes a draft cart. The navigation bar moves to the side on larger screens and short landscape displays. Bookings becomes Work for studio staff. Profile opens account, team, hiring and policy links. Detail screens have a back control and Android also handles system back. Use the speech bubble for help.

`src/styles/design.css` contains the palette, typography and edge masks for display photographs. `public.css` handles the public screens, `app.css` the shared controls and workspaces, and `mobile.css` the installed layout. Image masks affect presentation only. They leave source files, downloads, QR codes and signatures intact.

All 56 studio photos come from [Google Drive](docs/PHOTOGRAPHY.md). Web, Android and iOS request them through the API. The repository contains file IDs and checksums. Set `GOOGLE_PHOTO_SERVICE_ACCOUNT_FILE` to a read-only credential path outside the checkout, or run `npm run photos:pull` with Drive access to populate the Git-ignored development cache. No photo binaries are required to build or run the automated tests.

## Feature guide

### Discovery and booking

* **Home and navigation** provide the wedding hero, animated figures, four production steps, equipment story, six featured services, reviews by category, responsive menu, cart count, profile, alerts, WhatsApp support and the studio assistant.
* **Services** support category filters, comparison of up to three packages, add and remove, slug detail, duration, hero image, rating and approved review count. The date checker combines service limits with general capacity. The month view shows remaining availability, suggests alternatives and accepts waitlist entries.
* **Portfolio and team** show ordered projects, service tags, client feedback, active staff, designations, specialisations and image fallbacks. **Careers** shows active openings, relative posting ages, details, application anchors, portfolio link, experience and contact fields. Reapplying updates the corresponding application. Terms, privacy and refund policies have permanent links.
* **Identity** supports registration, password login, email OTP, Google, staff login, forced password changes, return paths, refresh rotation, logout and role-specific navigation. The account page edits contact data and handles photo cropping, zoom, HEIC conversion, removal, password changes, authenticator QR setup, recovery codes and disabling the second factor.
* **Checkout** at `/cart` and `/book` resumes the event, date and payment steps. The cart supports whole-line removal, quantity pricing and catalog reconciliation. The API enforces positive quantities, the signed-in customer's email, nonpast dates, per-service and global capacity, price snapshots, promo eligibility and payment ownership. A draft uses a unique reference and an idempotency key. Discounts apply before 18% GST. The invoice separates CGST and SGST. A 30% advance starts the signing window. Promo use counts at draft creation.
* **Gateways** support explicit simulator, mock, Paytm and disabled modes. The Paytm adapter signs outbound fields and verifies receipts and provider status. Failed payments preserve the draft. Captured funds that cannot be allocated go into reconciliation. Duplicate receipts do not create duplicate payments. No automatic refund is initiated.

### Customer workspace and delivery

* **Dashboard** lists non-draft bookings with counts, totals, open revisions and reference tracking. Booking detail shows event contact and venue information, services, prices, status, milestones, notes, assignees, activity and payment history.
* **Agreement** shows terms and a live deadline, editable signer name, touch or mouse drawing, clear and submit, signed time and PDF download. The worker cancels expired unsigned pending bookings. The studio confirms signed work. Eligible customers can cancel or request a different date. Admin approval rechecks availability. Calendar and GST invoice downloads use authenticated requests.
* **Conversations** support text, keyboard submission, typing feedback, live notifications, polling fallback and read-only terminated work. The inbox has a per-user fallback, new-item count, individual delete and clear-all.
* **Payments** show advances, outstanding balance, transaction status, verification and invoices. A ready folder enables balance payment. Final access requires a fully paid booking and admin verification. Final files are accessed through folder membership checks, authenticated previews and downloads. The customer can request revisions up to the configured cap and submit one moderated review.

### Crew and administration

* **Crew** at `/employee` and `/employee/events/:id` see assigned pending tasks and distinct assigned deliveries. Completion records the note, actor and time. The folder workflow supports private creation, writer sharing, external uploads, explicit content checks, upload milestone completion, send, resend and numbered revision folders.
* **Overview and analytics** cover pipeline value, recent bookings, visitors, conversion, bookings by state, upcoming events, abandoned carts, revenue, outstanding balance, twelve-month trends, funnel, leading cities and services. Retention actions target drafts, cancelled or rejected bookings and older visits.
* **Bookings** include reschedule decisions, signed approval, rejection, milestones, crew conflicts and reassignment, Drive delivery, conversation clearing, revisions, optional AI summary and editable draft replies. Booking records add draft-inclusive server pagination, sorting, search, date filters, CSV, edit and permanent deletion.
* **Payment records** include customer and reference search, type, paid-date and status filters, CSV, expanded amounts, invoice, transaction history, final verification and timed deletion. **My tasks** require a folder when configured. **Completed tasks** archive the reference, milestone, actor, note and timestamp.
* **Studio configuration** covers services, daily caps, deactivation, milestone template ordering and flags, date ranges, blocks and reopening, heatmap, manual reminders, promotion limits and activation, and review moderation. Overlapping open ranges use the highest capacity. Close all overlapping ranges to close a day.
* **Hiring and people** includes Quill position descriptions with server sanitisation, activation and deletion, applicant review, rejection, offer and salary details, hiring, termination, rehiring, archived applications, designation groups, active and inactive employee records, specialties and admin grants or revocation. Customers can be edited, deactivated or permanently deleted subject to booking checks. Administrators can reset a locked-out customer's second factor.
* **Operations** includes audit history, readiness for ten integrations, failed job retry and receipts requiring reconciliation. The super-admin console requires a separate password, grants a short-lived table browser ticket, masks sensitive fields, previews dependent tables and has separate scoped and full wipe flows. Full wipe preserves migration history and super administrators. Back up first.

## Configured installation

1. Install Node 24 and PostgreSQL 18, create an empty database owned by the application role and run `npm ci`. Work from this repository root.
2. Copy `.env.example` to `.env` and `server/.env.example` to `server/.env`. The Node processes load server settings separately. Never give a server secret a `VITE_` prefix. Generate two independent secrets with separate calls to `openssl rand -hex 32`. Set `JWT_SECRET` and `ENCRYPTION_KEY` respectively. Keep the encryption key stable and backed up. Generate a different `DATA_CONSOLE_PASSWORD` for console access.
3. Set `DATABASE_URL` to the new PostgreSQL database. Set `PUBLIC_ORIGIN` to the browser origin, default `http://localhost:5173`. Include that exact origin and the two native origins `capacitor://localhost` and `https://localhost` in `ALLOWED_ORIGINS`. Use a comma-separated list. Leave `VITE_API_BASE_URL` blank for the same-origin web proxy. The development proxy expects the API at `127.0.0.1:4100`.
4. Run `npm run db:migrate`. For a new installation run `npm run db:seed` once. For an existing studio snapshot, follow [data transfer](docs/TRANSFER.md) instead of seeding.
5. For an empty installation, set `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` in a private shell or secret store. The password must be at least 14 characters. Run `npm run admin -w server` once and unset those variables. No administrator password is shipped.
6. Run `npm run dev` for web, API and worker. `GET /actuator/health` checks database availability. `GET /actuator/info` identifies the service. Metrics require admin access.

The optional snapshot seeds 53 services, four time-limited promotions, twelve portfolio projects, 75 reviews, six openings, twelve milestone templates, one calendar range and eight non-password team profiles. Check dates and permissions before opening sales. Seed dates are fixed. Open additional calendar ranges as needed.

### Provider configuration

| Feature | Settings and operating notes |
|---|---|
| Session and clock | `BUSINESS_ZONE` defaults to Asia/Kolkata. Access TTL uses seconds. Refresh uses days. Configure OTP lifetime and attempts, revision cap, sweep milliseconds and reminder hour in server settings. |
| Mail and staff invites | Configure `SMTP_HOST`, `SMTP_PORT`, `MAIL_USERNAME` and `MAIL_PASSWORD`. Email OTP and delivery of temporary credentials require working mail. The worker skips recipients ending in `.invalid`. |
| SMS and WhatsApp | `FAST2SMS_API_KEY`, `FAST2SMS_WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_SUPPORT_NUMBER`. Replace the existing studio support number if ownership changes. |
| Sign-in | Configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register the HTTPS public origin plus `/login/oauth2/code/google` as the callback. Configure both reCAPTCHA site and secret keys together. |
| Customer Drive | Follow [Gmail delivery setup](docs/DRIVE.md) for owner authorization, gallery access and worker verification. Keep customer files separate from studio photos. |
| Calendar | Enable Calendar API, set `GOOGLE_CALENDAR_ID` and grant the calendar service account access. Use `GOOGLE_SERVICE_ACCOUNT_FILE` outside the checkout or `GOOGLE_SERVICE_ACCOUNT_JSON` in production. |
| Payments | `PAYMENT_MODE` is `disabled`, `simulator`, `mock` or `paytm`. Set PAYTM_MID, PAYTM_KEY and PAYTM_WEBSITE from the merchant dashboard. Use PAYTM_HOST=https://secure.paytmpayments.com in production. Keep payments disabled until staging checkout and signed status checks pass. Configure the callback at `/api/payments/paytm/callback`. The separate capture webhook requires `WEBHOOK_SECRET`. Never enable sandbox modes in production. |
| Assistant | Configure the compatible chat completions base URL, model and optional API key. The administrator should review the provider's handling of customer content before enabling it. Draft replies require a manual send. |
| Web push | `VAPID_PUBLIC_KEY` is exposed as public configuration. The worker displays received messages and handles clicks. There is no native push enrollment or subscription management workflow. |

## Production web build

```sh
npm run build
npm run start -w server
# In a separate terminal
npm run start:worker -w server
# In a third terminal
npm start
```

Set the server's `NODE_ENV=production`, an HTTPS public origin and a live or disabled gateway. Terminate HTTPS at the edge. The web process uses `WEB_HOST`, `WEB_PORT` and a private HTTP `API_ORIGIN`. Its default port is 4173. Forward the public origin to this process, including OAuth, API, callback and streaming paths. Keep streaming unbuffered. Verify the public origin matches web and mobile settings. Rebuild the web assets after changing any Vite settings.

The PWA uses a standalone manifest, install prompt when supported, safe-area insets, flexible grids, touch controls and a cached home shell. Private endpoints and callbacks are excluded from offline storage. Offline mode does not submit bookings or payments.

## Brand assets

The six diagonal strokes and outlined ShutterPact lettering in [scripts/brand.mjs](scripts/brand.mjs) are the source for every size. The compact mark works on launchers and favicons. The horizontal signature is used in navigation, the footer, email, payment handoff and generated documents. Sign-in and launch screens use the stacked version.

Run `npm run brand` after editing the artwork. Commit the generated SVGs and PNGs together. The command regenerates the web icons, opaque iOS AppIcon, launch artwork, Android launcher layers and the server logo in `server/resources/brand`. Include the entire `server/resources` directory with server deployments. Shared CSS tokens in `src/styles/design.css` define the violet and pink gradients, dark ink and accessible primary actions. Preserve distinct success, error, warning and third-party contact colors.

## iOS and Android

### Run a local test on this Mac

Keep `npm run local` running. In a second terminal in the repository, use **one** of the following commands. Start one virtual device at a time on memory-constrained machines.

| Command | Result |
| --- | --- |
| `npm run local:ios` | Builds the Debug app in `.local/xcode`, installs ShutterPact and opens the selected iPhone in Device Hub or Simulator. To reopen it while the server is running, tap the ShutterPact icon on the simulated Home Screen. Use `IOS_UDID=<id>` to choose a specific simulator from `xcrun simctl list devices available`. |
| `npm run local:android` | Builds the debug APK, starts the `ShutterPact_API37` emulator, forwards its loopback port 5173 to the Mac over ADB and installs the app. Use `ANDROID_AVD=<name>` for another existing virtual device. |

The iOS launcher uses Xcode’s local ad hoc signature so the simulator can use Keychain for sessions and booking drafts. It needs no distribution certificate. Both commands regenerate the embedded bundle with the local origin and sync both native projects. They leave the selected simulator or emulator running. Append `-- --headless` for a run without opening a window. Repeat the Android command after restarting the emulator to restore the reverse port mapping. Only the debug Android manifest permits unencrypted traffic to localhost. The local builds use simulated payments and require a running local server.

The launchers detect Xcode in `/Applications/Xcode.app`, the SDK in `$HOME/Library/Android/sdk` and Java 21 in `$HOME/Library/Java/JavaVirtualMachines/shutterpact-temurin-21.jdk/Contents/Home`. Override with `DEVELOPER_DIR`, `ANDROID_HOME` or `JAVA_HOME` as needed. An Android platform-tools download supplies ADB alone. On another Apple silicon Mac, install the SDK command-line tools and Java 21, then prepare the matching emulator using the Android tools on your PATH.

```sh
sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;36.0.0" "build-tools;37.0.0" "emulator" "system-images;android-37.0;default;arm64-v8a"
avdmanager create avd -n ShutterPact_API37 -d pixel_7 -k "system-images;android-37.0;default;arm64-v8a"
```

### Configure physical devices and distribution

Run `npm run mobile:production` to sync both platforms for shutterpact.qonicsystems.com. For other domains set `VITE_PUBLIC_ORIGIN` to the reachable HTTPS domain before building. If the API uses another HTTPS origin set `VITE_API_BASE_URL` as well. The native app uses the system browser for OAuth and payment handoffs. Secure storage holds refresh credentials and the saved native draft. File downloads are shared from a short-lived cache.

1. Run `npm run mobile` to build `dist/native`, derive the associated domain from the configured hostname and sync both Capacitor projects. Run this again after code, plugin or domain changes. Always sync again with the deployment origin after testing locally.
2. **iOS** requires macOS, full Xcode and an installed simulator runtime. Run `npx cap open ios`. Select the App target, a signing team and the associated domains capability. Use an iOS 16 or newer destination. For a simulator build run `xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS Simulator' CODE_SIGN_IDENTITY=- build`. Use Product → Archive for a signed distribution build.
3. **Android** requires a Java 21 toolchain and Android SDK platform 37. Configure `ANDROID_HOME` or the ignored `android/local.properties`. Run `npx cap open android` or `cd android && ./gradlew :app:assembleDebug :app:lintDebug`. The minimum Android API level is 26. Use an external signing configuration for a release bundle and run `./gradlew :app:bundleRelease` from `android`.
4. **Verified links** use the provisional identifier `com.shutterpact.studio`. Register or replace it consistently in both platforms, Capacitor and the web association responses. Set `APPLE_TEAM_ID` and comma-separated signing certificate fingerprints in `ANDROID_SHA256` on the web server. Check `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` on the public domain. Verify cold and warm returns on real devices, session recovery, keyboard, back, rotation, photo picker and PDF sharing.

## Quality checks

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium webkit
npm run test:e2e
npm run mobile
npm audit
```

Unit tests cover contracts, routing permissions, currency, dates and export formatting. The API suite provisions a separate temporary database and uses the local simulator. The browser suite builds production assets and starts another isolated API and web server. It runs Chromium and WebKit with desktop, phone and tablet layouts. No customer accounts, provider credentials or existing database are required. CI also defines Android and iOS compile jobs. See [verification results and remaining release checks](docs/ACCEPTANCE.md).

