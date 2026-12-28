/* Polyfill minimal browser globals before loading official stages.js + td_engine.js inside Cloudflare Workers */
const noop = () => {};
if (typeof globalThis.window === "undefined") {
  globalThis.window = globalThis;
}
if (!globalThis.window.TacAudio) {
  globalThis.window.TacAudio = new Proxy({}, { get: () => noop });
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  globalThis.requestAnimationFrame = noop;
}
if (typeof globalThis.performance === "undefined") {
  globalThis.performance = { now: () => Date.now() };
}
