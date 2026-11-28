# Pack and Calendar medication tracking

Usage and scheduled dose logs use separate account-scoped settings rows. Stock changes and log writes commit in one local transaction; past logs retain item-name snapshots. The application records user-entered information, not prescribed dosage recommendations. Health logs are excluded from wallpaper snapshots.
