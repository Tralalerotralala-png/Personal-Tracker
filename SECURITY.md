# Security Policy

## Reporting a vulnerability

Do not open a public GitHub issue for a security vulnerability. That includes owner-policy bypasses, feed-proxy request abuse, and flaws in the journal encryption. Use [private vulnerability reporting](https://github.com/Tralalerotralala-png/Personal-Tracker/security/advisories/new) on this repository.

## Scope

- IndexedDB storage and JSON or TAR exports are not encrypted at rest.
- The private journal uses client-side AES-GCM with PBKDF2. A forgotten passphrase cannot be recovered.
- A self-hosted Supabase project must apply the owner-only policies in `supabase/schema.sql`.
- This project is licensed under the [MIT + NO CLAUDE License (`MITNC-1.0`)](LICENSE). See [LICENSE](LICENSE) for full terms and exclusions. A report does not change that license.
