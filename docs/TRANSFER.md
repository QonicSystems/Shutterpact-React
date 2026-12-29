# Transferring an existing studio

A clean installation needs no import. The standalone import utility reads only a PostgreSQL snapshot. It does not call the legacy service, execute legacy migrations, transfer provider credentials or read a developer's existing database automatically.

## Prepare

1. Use an authorized, point-in-time copy. Grant a dedicated account read-only access to the source public schema. Take a separate restorable backup. Establish the timezone used by the old application for timestamp columns without offsets.
2. Provision a different database with its own credentials. Configure the new installation's `server/.env` including `DATABASE_URL`, a new JWT secret and the encryption key. Store a backup of that encryption key separately. Run `npm run db:migrate`. Do not seed or bootstrap an administrator before the import.
3. Keep the target API and worker stopped. In a private terminal supply `SOURCE_DATABASE_URL` and `SOURCE_TIMEZONE` as environment variables. Remove those variables after the transfer. Use a private network or certificate-verified database transport.

## Rehearse and apply

```sh
npm run import -w server
npm run import -w server -- --apply
```

The first command validates through a real transaction and rolls everything back. The second commits. Both require an empty migrated target, acquire table locks, read a repeatable read-only source snapshot, and stream rows in bounded batches. They preserve UUIDs, references, price snapshots, roles, password hashes, recovery records, dates and foreign keys. TOTP secrets are sealed with the new encryption key. Old refresh credentials and email OTP challenges are excluded. All users sign in again.

The importer compares source columns, imported row counts and aggregate booking and payment amounts. Delivered records require a confirmed full payment, verification timestamp, paid balance and a Drive link before release fields are populated. The reported exceptions need individual review. The command does not grant external Drive permissions.

## Reconcile before switching traffic

- Compare per-booking balances, currencies, transaction references, statuses, payment events and verifier identities with the snapshot and provider reports. Resolve pending gateway callbacks and prevent new legacy orders during final transfer.
- Sample sign-ins, 2FA, account and staff mappings, event dates across midnight, signatures, PDFs, calendar IDs, private file permissions and historical delivery entitlements. Compare template order, catalog slugs, calendar capacity, waitlists, reviews and notification counts.
- Rehearse restoration. Freeze legacy writes, stop the old scheduler and repeat the transfer into a fresh target using the final snapshot. Do not run both schedulers against real customers. Start the new worker once.
- Change routing, OAuth and payment callbacks only after acceptance. Monitor failed jobs and review receipts. On rollback stop new writes and account for all post-cutover changes and external side effects before reopening the previous service.
- Revoke the credential exposed by the legacy checkout and issue a separate, least-privilege credential for this application. Keep secrets, backups and import output outside source control. Decommission the previous deployment only after operational acceptance and the recovery window.

The implementation was exercised with disposable seed fixtures. No live customer or provider data was transferred.
