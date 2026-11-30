/* ENVSS Field: COC .xlsx clean-up (v48.22 draft, fix/coc-xlsx). Pure: no DOM, no app globals, no network.
   Works in the browser (window.ENVSS_COC_XLSX) and in Node (module.exports) so it can be unit tested.

   Why: MPL / Envirolab could not open the app-generated Form 302 (0019145, 0019185; "corrupted file", Nov 2026).
   ExcelJS 4.4.0 writes parts of the workbook out of the order the Office Open XML schema requires. LibreOffice and
   Google Sheets don't mind, but desktop Excel reports the file as damaged. The same COC re-saved by Google Sheets opened fine.
     1. <sheetPr>: ExcelJS writes <pageSetUpPr> before <outlinePr>; the schema order is tabColor, outlinePr, pageSetUpPr.
        (Root cause. buildCocV45c also drops the template's outlinePr, which only restates Excel's defaults.)
     2. <font> / <rPr>: children reordered to the schema sequence (b, i, strike, ..., sz, color, name, family, charset, scheme).
     3. <xdr:oneCellAnchor editAs="..">: editAs is only allowed on twoCellAnchor; removed.
     4. Print_Area / Print_Titles: ExcelJS writes 'Client'!$A1:$W34; made fully absolute ('Client'!$A$1:$W$34).
   fixXlsx(bytes, JSZip) -> Promise<Uint8Array>. Content (cells, styles, merges, image) is unchanged. */
(function (root) {
  "use strict";
  const VERSION = "48.22-cocx1";
  const FONT_ORDER = ["b", "i", "strike", "condense", "extend", "outline", "shadow", "u", "vertAlign", "sz", "color", "name", "family", "charset", "scheme"];
  const RPR_ORDER = ["rFont", "charset", "family", "b", "i", "strike", "outline", "shadow", "condense", "extend", "color", "sz", "u", "vertAlign", "scheme"];
  const SHEETPR_ORDER = ["tabColor", "outlinePr", "pageSetUpPr"];

  /* split simple child elements (<x .../> or <x ...>...</x> with no nesting of the same tag); null if anything else is inside */
  function children(inner) {
    const out = [];
    const re = /<([A-Za-z][\w:.-]*)(\s[^<>]*?)?(\/>|>([\s\S]*?)<\/\1>)/y;
    let pos = 0;
    while (pos < inner.length) {
      const ws = /\s*/y; ws.lastIndex = pos; ws.exec(inner); pos = ws.lastIndex;
      if (pos >= inner.length) break;
      re.lastIndex = pos;
      const m = re.exec(inner);
      if (!m) return null;
      out.push({ name: m[1].replace(/^\w+:/, ""), xml: m[0] });
      pos = re.lastIndex;
    }
    return out;
  }
  function reorder(xml, tag, order) {
    const re = new RegExp("<" + tag + "(\\s[^<>]*)?>([\\s\\S]*?)</" + tag + ">", "g");
    return xml.replace(re, (all, attrs, inner) => {
      const kids = children(inner);
      if (!kids || kids.some(k => order.indexOf(k.name) < 0)) return all;          /* unknown content: leave as is */
      const sorted = kids.slice().sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
      return "<" + tag + (attrs || "") + ">" + sorted.map(k => k.xml).join("") + "</" + tag + ">";
    });
  }
  function fixStyles(xml) { return reorder(xml, "font", FONT_ORDER); }
  function fixSharedStrings(xml) { return reorder(xml, "rPr", RPR_ORDER); }
  function fixSheet(xml) { return reorder(xml, "sheetPr", SHEETPR_ORDER); }
  function fixDrawing(xml) {
    return xml.replace(/<((?:xdr:)?(?:oneCellAnchor|absoluteAnchor))(\s[^<>]*)?>/g, (a, t, attrs) => "<" + t + String(attrs || "").replace(/\s+editAs="[^"]*"/g, "") + ">");
  }
  /* $A1:$W34 -> $A$1:$W$34 inside _xlnm.Print_Area; leaves whole-row/column refs ($16:$17) alone */
  function absRefs(s) { return s.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g, (a, d1, c, d2, r) => "$" + c + "$" + r); }
  function fixWorkbook(xml) {
    return xml.replace(/(<definedName\b[^>]*name="_xlnm\.Print_Area"[^>]*>)([\s\S]*?)(<\/definedName>)/g, (a, o, body, c) => {
      const q = body.match(/^((?:&apos;[^&]*(?:&apos;&apos;[^&]*)*&apos;|'[^']*'|[^!]+)!)([\s\S]*)$/);
      if (!q) return a;
      return o + q[1] + q[2].split(",").map(absRefs).join(",") + c;
    });
  }
  async function fixXlsx(bytes, JSZip) {
    if (!JSZip) throw new Error("JSZip is needed to tidy the COC file.");
    const zip = await JSZip.loadAsync(bytes);
    const edit = async (path, fn) => { const f = zip.file(path); if (!f) return; const s = await f.async("string"); const t = fn(s); if (t !== s) zip.file(path, t); };
    await edit("xl/styles.xml", fixStyles);
    await edit("xl/sharedStrings.xml", fixSharedStrings);
    await edit("xl/workbook.xml", fixWorkbook);
    const names = Object.keys(zip.files);
    for (const n of names.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))) await edit(n, fixSheet);
    for (const n of names.filter(n => /^xl\/drawings\/drawing\d+\.xml$/.test(n))) await edit(n, fixDrawing);
    /* [Content_Types].xml must stay the first entry (some readers sniff it); JSZip keeps insertion order */
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 },
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  const api = { VERSION, fixXlsx, fixStyles, fixSharedStrings, fixSheet, fixDrawing, fixWorkbook, _children: children };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ENVSS_COC_XLSX = api;
})(typeof window !== "undefined" ? window : globalThis);
