(function () {
  var key = "quote-show-estate-theme";
  var saved = null;
  try { saved = localStorage.getItem(key); } catch (error) { saved = null; }
  var dark = saved === "dark" || (saved !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
})();
