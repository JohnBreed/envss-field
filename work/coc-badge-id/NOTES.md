# fix/coc-badge-id

Passive badges (trainKind airborne_passive) keep their number in `badgeId`; the CoC builders only read `mediaId`, so the
Sample ID column on the Form 302 was blank for badges (0019389-001 sample 35, DIBK badge 3859).
Fix: use `mediaId || badgeId` in buildCocV45c, the legacy CoC builder, coc-send gather, the CSV/workbook exports and the lab-sync field id.
Test: `ROOT=$PWD node work/coc-badge-id/badge.test.mjs` (needs puppeteer-core in /tmp/pw). Prints the Sample ID cells: expect ["IESS216","3859"].
