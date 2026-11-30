# fix/coc-xlsx: COC .xlsx that MPL / Envirolab can open (30 Nov 2026 AWST)

**Report:** MPL could not open the app-generated Form 302 for 0019145-001 (sent three times, 27 and 30 Nov) and 0019185-001 (24 Nov).
The 0019185 COC re-saved through Google Sheets (25 Nov) opened without trouble.

**Root cause:** ExcelJS 4.4.0 writes `<sheetPr>` as `<pageSetUpPr/>` then `<outlinePr/>`. The schema order is tabColor, outlinePr, pageSetUpPr, and desktop Excel
rejects the sheet when they're the wrong way round. `pageSetUpPr` has been written since the v45c layout set `fitToPage`, and `outlinePr` comes from the Form 302 template.
The Open XML SDK validator also flags ExcelJS's font child order and `editAs` on `oneCellAnchor`. Because of the `editAs`, openpyxl drops the logo. LibreOffice and Google Sheets accept all of these.

**Fix:**
- `buildCocV45c` drops the template's `outlinePr`. It only restates Excel's defaults, so this alone fixes the sheet order with no extra library.
- The output is then put through `coc-xlsx-fix.js`, which uses JSZip (already in the offline cache) to:
  - reorder `sheetPr`, `font` and `rPr`;
  - drop `editAs` from `oneCellAnchor`;
  - make Print_Area absolute.
- If JSZip can't load, the ExcelJS bytes are used as they are. They still have the root-cause fix.
- Cell content, styles, merges, widths, heights and print setup are unchanged. The compare is in `compare.py`.

**Tests:** run `node work/coc-xlsx/coc-xlsx.test.mjs`. Optional settings:
- `BEFORE=<main worktree>` adds a before and after comparison.
- `VALIDATOR=<validator.dll>` runs the Open XML SDK 3.1.0 validator, built from `Validator.Program.cs`.

Not covered by these tests: desktop Excel itself (there's no Excel on the box). The SDK validator is the strict stand-in.
