const languageLink = document.querySelector(".language-switch");
const translatedProjects = new URL(languageLink.href);

function syncProjectAnchor() {
  translatedProjects.hash = location.hash;
  languageLink.href = translatedProjects.href;
}

syncProjectAnchor();
window.addEventListener("hashchange", syncProjectAnchor);
window.addEventListener("pageshow", syncProjectAnchor);
