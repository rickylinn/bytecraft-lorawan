// Apply appearance before first paint. The CSP allows only local scripts.
(function () {
  try {
    var root = document.documentElement;
    var theme = localStorage.getItem("bytecraft.theme");
    var accent = localStorage.getItem("bytecraft.accent");
    root.classList.toggle(
      "dark",
      theme === "dark" ||
        (theme === "system" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches),
    );
    if (accent === "green" || accent === "indigo") root.dataset.accent = accent;
    if (localStorage.getItem("bytecraft.motion") === "reduced")
      root.dataset.motion = "reduced";
  } catch {
    // Storage may be unavailable. The default is light with a teal accent.
  }
})();
