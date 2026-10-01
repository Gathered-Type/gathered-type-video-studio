// Shared runtime helpers for Gladframe video compositions. Load after GSAP:
//   <script src="../../lib/khmer.js"></script>
// and call unmaskSettled() in window.renderFrame right after the timeline seek.

// Reveal masks (.m) clip their sliding child so it can wipe into view. Once the child has landed
// (no y / yPercent offset left) the mask opens, so text-shadows and glows are never cut off at rest;
// it closes again as soon as the child moves (e.g. exiting upward).
const __masks = [...document.querySelectorAll('.m')];
function unmaskSettled() {
  for (const m of __masks) {
    const c = m.firstElementChild;
    if (!c) continue;
    const moving = Math.abs(gsap.getProperty(c, 'yPercent')) > 0.5 || Math.abs(gsap.getProperty(c, 'y')) > 0.5;
    m.style.overflow = moving ? 'hidden' : 'visible';
  }
}
