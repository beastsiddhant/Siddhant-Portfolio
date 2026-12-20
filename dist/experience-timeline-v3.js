"use strict";

{
  const timeline = document.querySelector(".experience");
  if (timeline) {
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const items = [...timeline.querySelectorAll(".experience-step, [data-experience-slide]")];
    let frame = 0;

    function update() {
      frame = 0;
      const revealLine = window.innerHeight * .82;
      const progress = items.map(item => {
        const { top, height } = item.getBoundingClientRect();
        const distance = Math.max(44, Math.min(height * .92, 132));
        return Math.max(0, Math.min(1, (revealLine - top) / distance)).toFixed(3);
      });

      items.forEach((item, index) => {
        item.style.setProperty("--experience-progress", progress[index]);
      });
      timeline.classList.add("is-scroll-linked");
    }

    function scheduleUpdate() {
      if (motion.matches && !frame) frame = requestAnimationFrame(update);
    }

    function updatePreference() {
      if (motion.matches) {
        scheduleUpdate();
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        timeline.classList.remove("is-scroll-linked");
      }
    }

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("pageshow", scheduleUpdate);
    document.fonts?.ready.then(scheduleUpdate);
    motion.addEventListener("change", updatePreference);
    updatePreference();
  }
}
