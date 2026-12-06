# v48.23.9: hide in-app project and event creation

Branch feat/v48-23-9-hide-manual-create, from live main v48.23.8 (`1c27bbb`). Not merged or published.

John t1012u / t1013u: events should only be created in Podio for now, and the only way to create an event is from a project in Podio.

## Hidden (code left in place, flags to reverse)
- **New project** on the project list (Layout A in `work/projlist/review.js`, plus the fallback dash HTML). Flag: `ALLOW_MANUAL_PROJECTS` (default false). Set `window.ENVSS_ALLOW_MANUAL_PROJECTS = true` before load to bring it back. `openNewProject()` and `createProject()` no-op when the flag is off; the New project page redirects to the list.
- **New project event** and **Add event not in Podio** were already hidden (v48.19, `ALLOW_MANUAL_EVENTS`, default false). They stay hidden. The top button is no longer even rendered when the flag is off. `window.ENVSS_ALLOW_MANUAL_EVENTS = true` still brings the ☰ item back.

## Kept
- Start fieldwork (and auto-create) from a planned Podio hygiene event.
- Start AFM from Podio from a planned AFM event.
- Add sample, the bottom Add tab on an event/train (label "Sample"), the event-page FAB, and every other action inside an existing event.
- Hire requests, Refresh projects, Refresh from Podio, Sync, filters.
- Existing hand-made projects and events still open, edit, sync and export.

## Keep-fix
Since v48.20 the project ☰ menu was omitted entirely when both "Add event not in Podio" and "Import field CSV" were off, which also left **Start AFM from Podio** with nowhere to appear. The menu is now created when a planned AFM event needs that item. It is not shown as an empty ☰.

## Tests
`ROOT=<worktree> node work/v48-23-9/hide-create.test.mjs [pixel7|chromebook]` (30 checks). SHOTS=<dir> writes screenshots. Supabase is mocked; Podio is never called.

Screenshots: `work/v48-23-9/shots/before` (v48.23.8, New project visible) and `shots/after`.

## Storage early warning wording (John t1022u)
The 70% early warning no longer always says "Tap Sync now when you have signal".
- Online, nothing pending: "Device storage N% used. Older synced copies are being tidied automatically; nothing for you to do."
- Something waiting, online: same tidy note, then "Tap Sync now."
- Something waiting, offline: "Tap Sync now when you have signal."
Threshold and tidy logic are unchanged. Test: `work/v48-23-9/storage-warning.test.mjs` (14 checks). Screenshots: `shots/after/storage-online-idle-*`, `storage-online-pending-*`, `storage-offline-pending-*`.
