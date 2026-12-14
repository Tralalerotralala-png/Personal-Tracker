# Security Policy

## Reporting a Vulnerability
Please do not open public GitHub issues for security vulnerabilities (including RLS bypasses, edge-function SSRF, or journal cryptography flaws). Use GitHub Private Vulnerability Reporting or contact the repository maintainer directly.

## Scope Notes
- Local IndexedDB storage and `.tar.gz` exports are unencrypted at rest.
- Encrypted journal entries use client-side AES-GCM + PBKDF2.
- Self-hosted Supabase deployments must apply `supabase/schema.sql` owner-only RLS policies.
