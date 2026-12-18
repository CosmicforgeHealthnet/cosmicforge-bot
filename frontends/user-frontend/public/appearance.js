{
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  let pref = "system";
  try {
    pref = localStorage.getItem("cx-theme") || pref;
  } catch {}
  root.dataset.preference = ["dark", "light", "system"].includes(pref)
    ? pref
    : "system";
  function apply() {
    const value = root.dataset.preference;
    const dark = value === "dark" || (value === "system" && system.matches);
    root.dataset.theme = dark ? "dark" : "light";
    root.classList.toggle("dark", dark);
  }
  apply();
  system.addEventListener("change", apply);
  window.addEventListener("cx:appearance", apply);
}
