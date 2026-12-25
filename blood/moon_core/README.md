# moon_core — Blood rewrite evaluation (Personal Tracker)

Blood v0.0.23 pass. Only pure, DOM-free logic is rewritten; the PWA itself stays vanilla JS.

## Rewritten in Blood

`js/weather/moon-phase.js` — the synodic-month phase math, the day/night fallback and the
EN/ES label localization:

| JS | Blood (`blood/moon_core`, namespace `moon_phase`) |
|---|---|
| `moonPhase(date)` | `phase_at(unix_ms)` → `Phase { age_days, fraction, label }` |
| `isNightAtLocation(current, date)` | `is_night_at_location(Option<i64>, hour)` |
| `localizedMoonPhase(label, language)` | `localized_label(label, language)` + `label_en`/`label_es` |
| illumination `(1-cos(2π·f))/2` | `illumination(fraction)` |
| CLI to inspect a moment | `moon_phase.main`: `moon_phase <unix_ms> [en|es] [hour]` → JSON |

Parity with the JS was checked against the running module for 2026-11-21, 2026-12-25,
the reference new moon (2000-01-06T18:14Z), quarter/half-month points and a date before
the reference. 12 Blood tests pass.

```sh
blood check
blood lint
blood test --engine vm
blood build --release --emit ir -o ir-out
```

## Not worth rewriting in Blood

- **Service worker / IndexedDB / Supabase sync / DOM UI / Web Animations** — browser platform
  APIs; no benefit in moving.
- **Pixel-stack SVG rendering (`moonPhaseSvg`, `pixelStackIconSvg`)** — string/SVG output tied
  to the DOM pipeline; the Blood port deliberately stops at the numeric phase.
- **The 28 JS test files (561 tests)** already cover the app; adding a second runtime for
  UI-bound code would split the stack for no gain.

## Verification (2026-12-25, node G, Blood v0.0.23)

- `blood check` → `ok: check`
- `blood lint` → `ok: 0 lint findings`
- `blood test --engine vm` → `12 passed, 0 failed`
- `blood build --release --emit ir -o ir-out` → `emit-ir: 34 shards`
- `blood build --release` (native exe) → blocked at link on this machine: `msvcrt.lib`, `vcruntime.lib`, `legacy_stdio_definitions.lib` missing (VS 18 Community has LLVM but no MSVC C++ toolset libs). Installing the VS "Desktop development with C++" workload enables it.
