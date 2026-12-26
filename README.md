# Personal Tracker

Offline-first, single-owner web dashboard built with vanilla JavaScript, CSS, and IndexedDB, with optional Supabase synchronization and a Wallpaper Engine desktop view.

## Features

- **Dashboard:** Configurable widget grid, themes, per-module tab visibility toggles, and optional Classic pixel, Kubai layered, or minimal navigation and dashboard icons. The Overview bot list keeps Voltaire and Kemonito at the top.

- **Inventory & Media Library:** Track items, low-stock restock list, printable deep-linked box labels (`#inventory?place=<id>`), photos, games, books, films, albums, and optional cloud-backed audio or game saves.
- **Calendar & Tracking:** Recurring events, ICS import, reminders, habit strength scoring, medication schedules, currency-isolated budgets & rules, notes, and a v4 passphrase-encrypted journal.
- **Weather, Feed & Clock:** Color-coded 24h weather clock, 5-segment EPA AQI meter (full view + Weather widget) & NWP model selector, OPML 2.0 + conditional ETag feeds, and `.tar.gz` compressed portable backups.
- **Shortcuts & Command Palette:** `Ctrl/⌘+K` command palette & search, `Ctrl/⌘+Shift+K` quick capture, `Alt+1–9` opens a nav section, `j`/`k`/`m`/`s`/`v` feed triage, `?` lists shortcuts.
- **Offline & Desktop:** Installable PWA with pinned offline dependencies; optional read-only Wallpaper Engine & Lively Wallpaper bundle.

See [setup and design guide](SETUP.md#8-design-and-architecture) for the visual system, 24-hour weather clock grammar, and architecture specification.

## Quick Start

Serve the repository over HTTP (do not open `index.html` via `file://`):

```bash
git clone https://github.com/<your-username>/Personal-Tracker.git
cd Personal-Tracker
python3 -m http.server 8080
```

Open `http://localhost:8080`.

- **Local-only mode:** Runs out of the box with sample data in IndexedDB (the committed `config.js` contains placeholders only).
- **Cloud sync mode:** Connect your own Supabase project either directly inside **Settings → Account and sync** (saved in `localStorage`), via an untracked, git-ignored `config.local.js` copied from the placeholder `config.js`, then follow [SETUP.md](SETUP.md). Do not commit live credentials or reuse another deployment's backend.

## Development

Requires Node.js 22+:

```bash
npm test                     # Run 10 consolidated domain test suites
npm run build:wallpaper      # Rebuild wallpaper/ assets (< 380 KiB bundle)
npm run verify               # Run test suite and verify wallpaper build
```

Entry point: `index.html`, modules in `js/`, styles in `css/app.css`, generated desktop bundle in `wallpaper/`.

## Animation development

See [Animation toolkit](docs/animation-toolkit.md) and [agent instructions](AGENTS.md) for the curated 18-repository reference, runtime choices, offline requirements and pixel-stack motion guidance. Ola is bundled locally for physical media dragging; other tools are opt-in references, not browser dependencies.

## Privacy & Security

- General IndexedDB storage and JSON/TAR exports are not encrypted at rest.
- The encrypted journal uses client-side AES-GCM with PBKDF2; forgotten passphrases cannot be recovered.
- Cloud deployments must configure Row Level Security and single-owner policies as described in [SETUP.md](SETUP.md).
- Report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Support

If you find my open-source tools and projects useful, you can support ongoing development on [Ko-fi](https://ko-fi.com/jukenews). Donations are completely optional and never required.

- **[GoFundMe](https://gofund.me/267a0abd9)** — help me pay for my medical bills (optional and never required).

## License

[MIT + NO CLAUDE License (`MITNC-1.0`)](LICENSE). See [LICENSE](LICENSE) for full terms and exclusions. The locally bundled [Kubai Icons](https://github.com/kubai087/kubai-icons) subset retains its separate MIT copyright and permission notice in [`js/ui/kubai-icons.js`](js/ui/kubai-icons.js). Previously distributed versions remain subject to their original license.


## Repository map

- `js/app.js`: shell, routing, global search and on-demand views.
- `js/data/`: local store, synchronized account records and portable archives.
- `js/ui/`: Backpack, Calendar, Library and other interactive views.
- `js/calendar/`: recurring event expansion.
- `js/weather/`: forecasts, wetness and celestial calculations.
- `js/widgets/`: shared dashboard widgets.
- `css/`: theme and view styles; `sw.js`: offline shell.
- `supabase/`: database policies and optional server functions.
- `wallpaper/`: generated desktop companion; `scripts/`: build tools.
- `tests/`: unit, browser and security regression checks.
