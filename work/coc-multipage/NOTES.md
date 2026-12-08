# Create COC never blocks (draft, not published)

Ben Adcock, 8 Dec 2026, job 0019408, event 0019408-NSEOC-ACA-001, Chromebook, v48.23.11:
`Form 302 has room for 15 analytes; this event has 18.`

**Cause.** `buildCocV45c` threw when an event asked for more than 15 different analytes (the form has 15 analyte columns), and
`createCoc` / the send screen refused events over 58 samples. Both were hard stops, not data errors.

**What 0019408 had.** 18 analyte codes: INH, NI, CRM, MN, ZN, WLD, CR, CUF, FEO, MNF, MO, ZNF, HCL, TOL, XYL, IPA, IBA, **CO2**.
CO2 is the Entis Pro5 gas-monitor reading entered as static sample S23 (not a lab sample). The other 17 are all real lab tests
(MN/MNF, ZN/ZNF and CR/CRM are different tests, not spellings).

**Fix.**
- One CoC file, always. Analytes over 15 are split into equal parts (17 = 9 + 8). Each part is its own set of pages in the same
  sheet: same header, same Sample ID / date / type columns, run time, volume and comments. A part lists only the samples that
  need one of its analytes (voided samples sit in part 1). Pages after the first start with
  "Chain of custody (continued) · Job NNNNNNN · tests required, part x of y". One relinquished / received block, on the last page.
- No row limit. 60 or 120 samples just run onto more pages, each with its own header (page breaks are explicit, fixed scale).
- Footer fixed to "Page x of y" (the template had "Page  of &P").
- Voided / rejected / not-used samples are listed with the note and get no X, and a column is never added only for them.
- Gas-only direct readings (CO2, CO, O2, LEL, CH4) are left off the CoC, and the app says so after the download.
- The send screen (coc-send.js / coc-send-core.js) uses the same rules: no row cap, reads all parts back, draws every page.
- An event of 15 analytes or fewer that fits one page is unchanged (fit to width, repeated title rows).

Test: `node work/coc-multipage/coc-multipage.test.mjs` (Chrome, LibreOffice, poppler).
