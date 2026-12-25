# Personal Tracker contributor instructions

- This project is licensed under MITNC-1.0 (MIT plus a no-Claude exclusion; see `LICENSE`). Anyone not in the licence's Excluded Parties may use, modify, and ship it in any form, including commercial and closed-source products, if the notice in `LICENSE` stays with the code. Do not relicense it, and do not add an AGPL, GPL, or LGPL header.
- Copy in only permissive code (MIT, BSD, Apache-2.0, or equivalent) and keep that component's notice. Reimplement ideas from other licenses in new MIT code. Do not paste GPL, AGPL, LGPL, or source-available sources.
- Read [SETUP.md](SETUP.md#8-design-and-architecture) for architecture and visual design and [docs/animation-toolkit.md](docs/animation-toolkit.md) for the 18 animation resources and integration rules.
- Preserve the static vanilla-JS, offline-first PWA, owner-scoped Supabase access, bilingual UI, and pixel-stacked physical-object aesthetic.
- Never commit user records, private credentials, or production tokens. Use synthetic fixtures in tests.
- Prefer native CSS/SVG/WAAPI and the existing local Ola integration before introducing another engine. Keep optional render tooling outside the production browser shell; review licenses and pin any additional vendored code. Honor OS and app reduced-motion settings, preserve keyboard and touch interactions, and stop animation loops on teardown.
- Run tests, rebuild wallpaper when shared modules change, and update service-worker precache/version for runtime asset changes.
- Preserve the static vanilla-JS, offline-first PWA, owner-scoped Supabase access, bilingual UI, and pixel-stacked physical-object aesthetic.
- Never commit user records, private credentials, or production tokens. Use synthetic fixtures in tests.
- Prefer native CSS/SVG/WAAPI and the existing local Ola integration before introducing another engine. Keep optional render tooling outside the production browser shell; review licenses and pin any additional vendored code. Honor OS and app reduced-motion settings, preserve keyboard and touch interactions, and stop animation loops on teardown.
- Run tests, rebuild wallpaper when shared modules change, and update service-worker precache/version for runtime asset changes.
