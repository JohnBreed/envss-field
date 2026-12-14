/* Public client config only. Never put service_role here. */
window.ENVSS_CONFIG = {
  googleClientId: "774855253897-dfb6mm9j2bi14uig1lg06pbi43qdp4bf.apps.googleusercontent.com",
  allowedDomain: "envss.com.au",
  appTitle: "ENVSS Field",
  rpdOnsite: true,         /* v48.29.0: Respirators (RPD) onsite event card + Pick from the onsite RPD list. false = card and pickers off */
  afmSampleWrite: true,    /* v48.26.0 (John approved 13 Dec 2026): AFM "Podio push" card on Podio-linked AFM events. Server switch app_settings.afm_sample_write must also be on */
  afmStatusWrite: false,   /* v48.23.11: change Podio AFM status from the app. OFF: keep false until John approves write-back (server switch app_settings.afm_status_write must also be on) */
  afmLabels: "new",        /* v48.23.11 (John 6 Dec): "new" = 0017889-011 / AFM 11 · Boundary · Mon 7 Dec, "old" = v48.23.10 labels */
  supabaseUrl: "https://luyprcmjyruznluboyms.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1eXByY21qeXJ1em5sdWJveW1zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA0MDY1MjcsImV4cCI6MjEwNTk4MjUyN30.KXAKx97ceIAsdfmiKpORwGrBI1SpGOAUto-FryayjvE"
};
