const selected = localStorage.getItem("dockiln-theme");
document.documentElement.dataset.theme =
  selected === "light" ? "light" : "dark";
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-theme-toggle]")) {
    const value =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = value;
    localStorage.setItem("dockiln-theme", value);
  }
});
