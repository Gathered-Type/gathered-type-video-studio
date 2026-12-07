// Closed-form springs for GSAP. Load after GSAP: <script src="../../lib/motion.js"></script>
//
//   tl.fromTo(el, { yPercent: 110 }, { yPercent: 0, ...spring({ response: 0.5 }) }, t)
//
// A spring has mass: it accelerates, decelerates and settles, where a fixed curve (power3, back.out) just slides.
// spring() returns { duration, ease } for a GSAP tween. The ease is the exact solution of a damped spring, so the
// timeline stays a pure function of time and seeks like any other tween.
//   response  seconds for one oscillation (SwiftUI's definition): 0.35 snappy UI, 0.5 default, 0.7 heavy/large
//   damping   1 = critically damped, no overshoot - use it for text (never bounce words people must read)
//             0.8 = ~1.5% overshoot - buttons, badges, cards, chips
//             below 0.7 bounces visibly - the "template" look; avoid
// duration is the settle time (within 0.1% of the target), so tweens can be chained like any other.

function springStep(t, response = 0.5, damping = 1) {
  if (t <= 0) return 0;
  const w = 2 * Math.PI / response;
  if (damping >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - damping * damping);
  return 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + (damping * w / wd) * Math.sin(wd * t));
}

const __springCache = new Map();
function spring({ response = 0.5, damping = 1 } = {}) {
  const key = response + ':' + damping;
  if (!__springCache.has(key)) {
    let settle = 0;
    for (let t = 0; t < 5; t += 0.002) if (Math.abs(1 - springStep(t, response, damping)) >= 0.001) settle = t;
    const duration = Math.round((settle + 0.002) * 1000) / 1000;
    __springCache.set(key, { duration, ease: p => (p >= 1 ? 1 : springStep(p * duration, response, damping)) });
  }
  return { ...__springCache.get(key) };
}

// A value that changes target several times (a sun that rises and later settles, a camera drift, a counter):
// the sum of one spring per change, each starting at its own time. It stays continuous and is still a pure
// function of t, so any frame can be drawn without simulating the ones before it. For canvas code (drawFx).
//   const sunY = track(t, 2350, [[T.s3 - 0.1, 1760], [T.s6, 1840]], { response: 1.6 });
function track(t, v0, keys, { response = 0.8, damping = 1 } = {}) {
  let v = v0, prev = v0;
  for (const [at, target] of keys) {
    v += (target - prev) * springStep(t - at, response, damping);
    prev = target;
  }
  return v;
}
