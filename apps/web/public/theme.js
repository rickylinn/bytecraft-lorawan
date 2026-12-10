// Applies the stored theme before first paint. External file so the CSP can
// keep script-src 'self'. Stores only the non-sensitive theme preference.
(function () {
  try {
    var stored = localStorage.getItem("bytecraft.theme");
    var dark =
      stored === "dark" ||
      (stored !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  } catch {
    // Storage may be unavailable; the app falls back to the system theme.
  }
})();
