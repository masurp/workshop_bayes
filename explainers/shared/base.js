/* Sets the two body classes every explainer understands:
     dark      when the address carries ?dark (used on dark slides)
     embedded  when the page sits in an iframe (transparent ground)        */
(function () {
  "use strict";
  var q = window.location.search || "";
  function apply() {
    if (/[?&]dark\b/.test(q)) document.body.classList.add("dark");
    if (window.self !== window.top) document.body.classList.add("embedded");
  }
  if (document.body) apply(); else document.addEventListener("DOMContentLoaded", apply);
})();
