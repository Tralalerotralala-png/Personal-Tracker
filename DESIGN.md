# Pack and Calendar medication tracking

Usage and scheduled dose logs use separate account-scoped settings rows. Stock changes and log writes commit in one local transaction; past logs retain item-name snapshots. The application records user-entered information, not prescribed dosage recommendations. Health logs are excluded from wallpaper snapshots.


## Workflow

Pharmacy and consumption-enabled items expose Use in the Backpack. Use records an as-needed log or fulfills a pending linked dose. Calendar Taken and Skipped actions update the same stock and log; Undo refunds recorded quantities. Multi-box stock consumes the first box before additional boxes. The daily health panel records observations and measurements supplied by the user, not calculated blood levels or treatment recommendations. Schedule estimates are approximate inventory forecasts. Changes commit atomically in the local store; Supabase synchronizes individual records using its existing last-write-wins protocol, not a distributed transaction.

## Startup

The shell and Overview load first; secondary routes load native ESM modules on demand and retain instantiated views. The shell buffers supported deep-link events until the owning view exists. Offline precache includes the lazy modules. Wallpaper code remains statically bundled; detailed medication and health settings are not included in its snapshot.
