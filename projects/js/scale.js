// Scales the 1440px design to the window width so every position keeps its proportions.
// data-mode="page" scales the whole page; data-mode="nav" scales only the nav (for the full-window opening page).
(function () {
  var DESIGN_WIDTH = 1440;
  var root = document.documentElement;
  var navOnly = document.currentScript && document.currentScript.dataset.mode === 'nav';
  root.classList.add(navOnly ? 'scale-nav' : 'scale-page');

  // Mobile browsers fire 'resize' whenever the address bar/toolbar shows or hides during ordinary
  // scrolling -- that changes window height, not the page's own width, so it is not a real layout
  // change here (the scale only depends on width). Reacting to it anyway used to re-run every
  // 'pagescale' listener on the page on every such toggle, including ones that re-fetch and re-decode
  // whole PNG sequences (e.g. the garden animation) -- on an image-heavy page like Projects, repeated
  // scrolling on a phone could fire that storm often enough to exhaust memory and crash/reload the tab.
  var lastWidth = null;

  function apply() {
    var width = root.clientWidth || window.innerWidth;
    if (width === lastWidth) return;
    lastWidth = width;
    var scale = width / DESIGN_WIDTH;
    window.pageScale = scale;
    root.style.setProperty('--page-scale', scale);
    window.dispatchEvent(new Event('pagescale'));
  }

  apply();
  window.addEventListener('resize', apply);
  // Fonts/images can still be settling when apply() first runs (this script is
  // synchronous, in <head>, before layout) -- re-run once everything has
  // actually loaded so fixed-position elements (e.g. the resume download
  // ribbon) don't end up a few px off from where they settle on repeat visits.
  window.addEventListener('load', apply);
})();
