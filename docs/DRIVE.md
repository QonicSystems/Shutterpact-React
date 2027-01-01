# Customer deliveries with Gmail

The studio account `shutterpact@gmail.com` owns the delivery folders. Staff upload directly in Google Drive. Allow for storage on each uploader's account. The owner grants [drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) for app-created folders. A dedicated viewer reads files uploaded outside the app for the customer gallery.

**Before switching**, check existing bookings. Owner mode accepts only folders created by ShutterPact under the configured root and tagged for the current booking. Existing arbitrary links will fail validation. If you have older deliveries, keep the previous settings until you have planned and tested their migration. No database schema change is required.

## Connect the owner on your Mac

1. In [Google Cloud](https://console.cloud.google.com/apis/library/drive.googleapis.com?project=shutterpact-498413) enable Google Drive API. In Google Auth Platform → Data Access add `https://www.googleapis.com/auth/drive.file`. The helper also requests email and OpenID to verify the owner.
2. In Audience, add the studio Gmail address as a test user if External is in Testing. [Testing refresh tokens](https://developers.google.com/identity/protocols/oauth2#expiration) for this scope expire after seven days. Review the project's audience and publishing requirements before going live. Reconnect after publishing to Production. Publishing affects other OAuth clients in the same project.
3. Under [Clients](https://console.cloud.google.com/auth/clients?project=shutterpact-498413) create a **Desktop app** named ShutterPact Delivery. Leave the web sign-in redirect settings unchanged. Download its JSON outside the repository as `~/Downloads/shutterpact-drive-desktop.json`.
4. From the React repository root with dependencies installed run

   ```sh
   npm run drive:connect -- "$HOME/Downloads/shutterpact-drive-desktop.json"
   ```

5. Open the printed URL on the same Mac within five minutes, choose `shutterpact@gmail.com` and grant access. Check Terminal for success. The helper creates or finds its marked `Customer_Deliveries` folder in My Drive and writes a private `production.env` under a new hidden directory in your home folder. Keep the same client, folder name and location when reconnecting. Check the returned folder ID matches before replacing production settings.

## Configure gallery access and Vercel

1. In [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=shutterpact-498413) create `shutterpact-delivery-reader` with no project roles. Download a JSON key under Keys → Add key → Create new key. Store it outside the repository.
2. Open the folder link from Terminal. Keep general access **Restricted**. Share the root only with the new reader's email as **Viewer**. Keep the owner and reader as the only accounts on the root. Grant staff access only to assigned booking folders. Keep the public website photo viewer and customer reader separate.
3. Once this code is available for deployment, open QONIC → shutterpact → Environment Variables. Import the generated file for **Production only**. Verify `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN` and `GOOGLE_DRIVE_FOLDER_ID`. Add `GOOGLE_DRIVE_READER_JSON` with the entire reader JSON as its value. For local testing use `GOOGLE_DRIVE_READER_FILE` pointing to the key instead.
4. Keep credentials sensitive and available to the API and worker. Never use a VITE_ prefix, commit credentials or share them in chat. Store a secure backup and remove temporary copies. Redeploy with all five settings together. Partial owner configuration blocks Drive operations. Removing all owner and reader settings restores legacy service account mode if the previous credentials and root are restored.

## Verify with test data

Use a test customer and a second unrelated account. Create a booking folder through ShutterPact. Have assigned staff upload a small test file in Drive. Verify the customer cannot access it before release. Complete required approval and payment using a test workflow. Check worker logs for successful sharing, verify customer Viewer access and gallery content, and confirm the second account cannot open the file. Repeat with a revision. Never share the root with customers.
