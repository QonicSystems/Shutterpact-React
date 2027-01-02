# ShutterPact on Vercel

Import `QonicSystems/Shutterpact-React` from `main` into the QONIC team as one Services project named `shutterpact`. Keep the repository root as `./`. Use the root [vercel.json](../vercel.json) and [Dockerfile](../Dockerfile) together. Discard the earlier Render rewrite template. Do not set global framework, install, build or output overrides.

| Runtime | Responsibility |
| --- | --- |
| app | Vite bundle, React server rendering, links, app shell, service worker and brand assets |
| server | NestJS API, Google sign-in, health, info, authenticated metrics and indexed WebP images |
| worker | One daemon in Singapore (sin1), no HTTP ingress. Polls the same database for work. |

Both HTTP services build from the repository root because they depend on workspace packages. The app uses the runtime service binding `SERVER_URL` when rendering careers. Leave this variable unset in the dashboard. Leave `API_ORIGIN` and `VITE_API_BASE_URL` unset too. Browser calls use the shared origin. The production web origin is built into the app stage. Local development can still use the Vite proxy or the standalone web server's `API_ORIGIN`.

## Production checklist

1. In Vercel Storage, connect a dedicated Neon Postgres database through Marketplace. Choose Singapore if available. Set `DATABASE_URL` to the **direct, unpooled** TLS connection string because the API holds a PostgreSQL LISTEN session. If the integration supplies a pooled URL under that name, use a custom integration prefix and set the direct URL separately. Isolate Preview data, credentials and payment settings from Production. Do not run preview workers against production data.
2. Set the following runtime values. The two HTTP containers both listen on port 8080. Set PORT in Vercel so its router uses that port.

```dotenv
PORT=8080
PUBLIC_ORIGIN=https://shutterpact.qonicsystems.com
ALLOWED_ORIGINS=https://shutterpact.qonicsystems.com,capacitor://localhost,https://localhost
BUSINESS_ZONE=Asia/Kolkata
PAYMENT_MODE=disabled
```

3. Store independent secret values for `JWT_SECRET` and `ENCRYPTION_KEY` (run `openssl rand -hex 32` twice). Back up the encryption key. Set a unique `DATA_CONSOLE_PASSWORD`. Keep credentials out of Git, Docker build arguments and Vite variables.
4. For [studio photography](PHOTOGRAPHY.md), provide the raw credential JSON in the sensitive runtime variable `GOOGLE_PHOTO_SERVICE_ACCOUNT_JSON`. The account needs read access to the studio collection. For customer deliveries follow [Gmail delivery setup](DRIVE.md). Calendar uses a separate `GOOGLE_SERVICE_ACCOUNT_JSON` and `GOOGLE_CALENDAR_ID`. Use newly issued credentials. File-based local settings take precedence over JSON variables. For Google sign-in, configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with the redirect URI `https://shutterpact.qonicsystems.com/login/oauth2/code/google`. Configure SMTP and other providers as described in the README.
5. From a trusted workstation with Node 24 and the target database and server variables loaded securely, run `npm ci` and `npm run db:migrate` before serving traffic. For a fresh installation only, review sample data and optionally run `npm run db:seed` **before** creating users. Run `npm run admin -w server` once with temporary ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD settings. Clear these settings afterwards. Builds do not modify the database.
6. Deploy through Services. Verify `/actuator/health`, `/api/config/public`, `/careers`, `/images/weddings/udaipur.webp`, a refreshed nested page and the worker logs. Confirm the deployment shows a single worker. Test email, login and reminder processing before accepting bookings. Check plan suitability and usage, especially daemon memory.
7. Assign only `shutterpact.qonicsystems.com` in Settings → Domains. Verify the existing DNS record first and use the project-specific record supplied by Vercel if needed. Preserve the apex and www project assignments.

## Local checks

With Docker running, use `vercel dev --local` at the repository root. Daemons run separately. For a native Node fallback run `npm test` and `npm run test:e2e` with an isolated database, or use `npm run local` for local interactive testing. The Node fallback does not verify Vercel's container routing or binding injection.

See [Services](https://vercel.com/docs/services), [Container Runtime](https://vercel.com/docs/functions/runtimes/container), [Daemons](https://vercel.com/docs/daemons) and [Neon](https://vercel.com/marketplace/neon).

## Verify the production integrations

* **Drive**. Follow [the delivery checks](DRIVE.md) with synthetic content. A configured flag checks only that variables exist. Validate the root permissions, upload and download, and customer isolation separately.
* **Calendar**. Enable the Google Calendar API in the Google Cloud project. Create a dedicated secondary bookings calendar in the studio account. Share only that calendar with a dedicated service account using **Make changes to events**. The service account needs no project IAM roles. Copy the calendar ID from **Settings and sharing → Integrate calendar** into `GOOGLE_CALENDAR_ID`. Store the full service account key JSON as sensitive `GOOGLE_SERVICE_ACCOUNT_JSON` for the API and worker. Keep the distinct Drive reader, delivery owner and photo credentials configured. Redeploy. Check **Admin → Integrations** and confirm a test booking, approve a reschedule, then cancel. Verify one all-day event appears, moves and disappears. Earlier confirmations are not automatically backfilled.
* **Worker**. Confirm a single active daemon in Vercel. Look for `ShutterPact worker ready`, check failed jobs in administration, and verify a fresh OTP arrives. Confirm the Calendar and Drive actions separately. Never retry a customer notification solely for testing.
* **Mobile**. Run `npm run mobile:production` before archiving. Use the registered Apple team ID for `APPLE_TEAM_ID`. The public Android association file covers the directly distributed APK. When enabling Play App Signing, add the Play app signing certificate SHA-256 fingerprint alongside the direct certificate in `public/.well-known/assetlinks.json`. The web service variable `ANDROID_SHA256` overrides the file if set and must then include both fingerprints separated by a comma. Keep the upload certificate out of this list. After redeployment both association endpoints must return JSON for the registered application ID. Test a signed build on each platform, including OAuth and booking links. See the [mobile instructions](../README.md).
* **Paytm**. Use a nonproduction server with isolated data and stage merchant credentials to test hosted checkout, cancellation, callback retries and matching transaction status. Set `PAYTM_HOST=https://securestage.paytmpayments.com` and `PAYTM_WEBSITE=WEBSTAGING` for that test. Production rejects staging. After merchant approval set `PAYTM_MID`, sensitive `PAYTM_KEY`, the assigned live `PAYTM_WEBSITE` and `PAYTM_HOST=https://secure.paytmpayments.com`. The server supplies the HTTPS callback at `/api/payments/paytm/callback`. Set `PAYMENT_MODE=paytm` only when ready to collect funds and redeploy. Reconcile an authorized live transaction against the merchant dashboard and verify that a repeated callback creates no duplicate receipt. To stop new checkouts, return to `disabled` and redeploy. Reconcile outstanding orders before switching modes.
