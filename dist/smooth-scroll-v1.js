"use strict";

if (typeof window.Lenis === "function") {
  new window.Lenis({
    autoRaf: true,
    lerp: 0.16,
    syncTouch: false,
    respectReducedMotion: true,
  });
}
