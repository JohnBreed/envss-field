using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;
foreach (var path in args) {
  Console.WriteLine("=== " + Path.GetFileName(path));
  try {
    using var doc = SpreadsheetDocument.Open(path, false);
    foreach (var ver in new[]{FileFormatVersions.Office2010, FileFormatVersions.Office2019}) {
      var v = new OpenXmlValidator(ver);
      var errs = v.Validate(doc).ToList();
      Console.WriteLine($"  [{ver}] errors: {errs.Count}");
      foreach (var e in errs.Take(25)) Console.WriteLine($"   - {e.ErrorType} {e.Part?.Uri} {e.Path?.XPath} :: {e.Description}");
    }
  } catch (Exception ex) { Console.WriteLine("  OPEN FAIL: " + ex.GetType().Name + ": " + ex.Message); }
}
