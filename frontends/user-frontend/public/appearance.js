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
    root.style.colorScheme = dark ? "dark" : "light";
    document
      .querySelectorAll("meta[name=theme-color]")
      .forEach((el) => (el.content = dark ? "#080F20" : "#FFFFFF"));
    root.classList.toggle("dark", dark);
  }
  apply();
  system.addEventListener("change", apply);
  window.addEventListener("cx:appearance", apply);
}
window.addEventListener("storage", (event) => {
  if (event.key !== "cx-theme" && event.key !== null) return;
  document.documentElement.dataset.preference = ["light", "dark"].includes(
    event.newValue,
  )
    ? event.newValue
    : "system";
  window.dispatchEvent(new Event("cx:appearance"));
});
