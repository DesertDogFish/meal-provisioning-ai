/**
 * Boot-скрипт до загрузки React (внешний файл ради CSP без 'unsafe-inline').
 *
 * 1) Тема: data-theme на <html> до первой отрисовки, персист localStorage['pv-theme'],
 *    дефолт dark — по design-pack tokens.json → themeSwitch.
 * 2) Ошибка boot-паруса: раньше это был inline onerror; capture-фаза на document
 *    ловит error от <img> (событие не всплывает, но проходит фазу перехвата)
 *    и прячет сломанную картинку.
 */
(function () {
  var theme = "dark";
  try {
    var stored = localStorage.getItem("pv-theme");
    if (stored === "light" || stored === "dark") theme = stored;
  } catch (e) { /* localStorage недоступен — остаёмся на дефолте */ }
  document.documentElement.setAttribute("data-theme", theme);

  document.addEventListener("error", function (event) {
    var target = event.target;
    if (!target || target.tagName !== "IMG") return;
    var parent = target.parentElement;
    if (parent && String(parent.className || "").indexOf("boot-loader") !== -1) {
      target.style.display = "none";
    }
  }, true);
})();
