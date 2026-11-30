# Cell-by-cell compare of two .xlsx files (values, merges, number formats, fonts, fills, borders, widths, heights, print setup).
import sys, openpyxl, warnings
warnings.filterwarnings("ignore")
def snap(p):
    wb = openpyxl.load_workbook(p); ws = wb.worksheets[0]; out = {}
    for row in ws.iter_rows():
        for c in row:
            if c.value is None and not c.has_style: continue
            out[c.coordinate] = (c.value, c.number_format, repr(c.font), repr(c.fill), repr(c.border), repr(c.alignment))
    return dict(cells=out, merges=sorted(str(m) for m in ws.merged_cells.ranges),
                cols={k: v.width for k, v in ws.column_dimensions.items()}, rows={k: v.height for k, v in ws.row_dimensions.items() if v.height},
                pa=ws.print_area, pt=ws.print_title_rows, fit=ws.sheet_properties.pageSetUpPr.fitToPage if ws.sheet_properties.pageSetUpPr else None,
                images=len(ws._images), title=ws.title)
a, b = snap(sys.argv[1]), snap(sys.argv[2]); bad = 0
for k in a:
    if a[k] != b[k]:
        if k == "cells":
            ks = set(a[k]) | set(b[k]); d = [x for x in ks if a[k].get(x) != b[k].get(x)]
            print("cells differ:", len(d), sorted(d)[:10]); bad += len(d)
        else: print(k, "differs:", a[k], "|", b[k]); bad += 1
print("SAME" if not bad else "DIFF", len(a["cells"]), "cells,", len(a["merges"]), "merges")
sys.exit(1 if bad else 0)
