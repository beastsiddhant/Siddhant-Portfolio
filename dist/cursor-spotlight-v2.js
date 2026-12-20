"use strict";

{
  const motion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const exclusions = [...document.querySelectorAll("[data-spotlight-exclude]")];
  const surface = document.body;
  let controller;

  function updatePreference() {
    controller?.abort();
    if (!motion.matches) return;
    controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    let pointer;
    let x = 0;
    let y = 0;
    let frame = 0;

    function clear() {
      surface.classList.remove("has-spotlight");
      pointer = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
    }

    function draw() {
      frame = 0;
      let start = -96;
      let end = -96;
      let blocked = false;
      for (const section of exclusions) {
        const bounds = section.getBoundingClientRect();
        if (!bounds.height) continue;
        if (pointer.y >= bounds.top && pointer.y < bounds.bottom) {
          blocked = true;
          break;
        }
        if (bounds.bottom <= pointer.y) start = Math.max(start, bounds.bottom);
        if (bounds.top > pointer.y) end = Math.max(end, innerHeight - bounds.top);
      }
      surface.classList.toggle("spotlight-blocked", blocked);
      if (blocked) {
        surface.classList.remove("has-spotlight");
        return;
      }

      if (!surface.classList.contains("has-spotlight")) {
        x = pointer.x;
        y = pointer.y;
      }
      x += (pointer.x - x) * .22;
      y += (pointer.y - y) * .22;
      surface.style.setProperty("--spotlight-x", `${x.toFixed(1)}px`);
      surface.style.setProperty("--spotlight-y", `${y.toFixed(1)}px`);
      surface.style.setProperty("--spotlight-start", `${start.toFixed(1)}px`);
      surface.style.setProperty("--spotlight-end", `${end.toFixed(1)}px`);
      surface.classList.add("has-spotlight");
      if (Math.hypot(pointer.x - x, pointer.y - y) > .35) schedule();
    }

    function schedule() {
      if (pointer && !frame && !document.hidden) frame = requestAnimationFrame(draw);
    }

    surface.classList.add("spotlight-ready");
    document.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse") {
        clear();
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    }, options);
    document.documentElement.addEventListener("pointerleave", clear, options);
    document.addEventListener("visibilitychange", clear, options);
    window.addEventListener("blur", clear, options);
    window.addEventListener("scroll", schedule, options);
    window.addEventListener("resize", schedule, options);
    controller.signal.addEventListener("abort", () => {
      clear();
      surface.classList.remove("spotlight-ready", "spotlight-blocked");
      for (const property of ["x", "y", "start", "end"]) surface.style.removeProperty(`--spotlight-${property}`);
    }, { once: true });
  }

  motion.addEventListener("change", updatePreference);
  updatePreference();
}
