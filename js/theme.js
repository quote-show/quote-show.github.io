const KEY = "quote-show-estate-theme";

function savedMode() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function applyTheme(mode) {
  const dark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  const button = document.querySelector("#themeToggle");
  if (button) button.textContent = dark ? "淺色模式" : "深色模式";
}

export function bindThemeToggle() {
  applyTheme(savedMode() || "system");
  const button = document.querySelector("#themeToggle");
  if (button) {
    button.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch { /* 無法寫入時仍切換這一頁 */ }
      applyTheme(next);
    });
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    const saved = savedMode();
    if (saved !== "light" && saved !== "dark") applyTheme("system");
  });
  window.addEventListener("storage", (event) => {
    if (event.key === KEY) applyTheme(event.newValue || "system");
  });
}

bindThemeToggle();
