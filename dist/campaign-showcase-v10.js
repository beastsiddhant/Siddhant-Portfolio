"use strict";

{
  const showcase = document.querySelector(".campaign-showcase");
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const compact = matchMedia("(max-width: 730px)");
  const pin = showcase.querySelector(".campaign-showcase-pin");
  const credit = document.querySelector(".campaign-credit");
  const stage = showcase.querySelector(".campaign-showcase-stage");
  const deck = stage.querySelector(".campaign-showcase-deck");
  const details = stage.querySelector(".campaign-showcase-details");
  const results = document.querySelector("#campaign-cases");
  const cards = [...results.children];
  const summaries = cards.map(card => card.querySelector(".campaign-summary").cloneNode(true));
  const slides = cards.map(card => {
    const slide = document.createElement("div");
    slide.className = "campaign-showcase-slide";
    const dashboard = card.querySelector(".campaign-image").cloneNode(true);
    const image = dashboard.querySelector("img");
    dashboard.style.setProperty("--original-ratio", image.width / image.height);
    slide.append(dashboard);
    return { element: slide, previousX: null, tilt: 0 };
  });

  let pendingFrame = 0;
  let displayedProgress = null;
  let previousTime = 0;
  let currentIndex = -1;
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => value * value * (3 - 2 * value);

  function drawShowcase(time) {
    pendingFrame = 0;
    if (!motion.matches) return;
    const bounds = showcase.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) {
      if (displayedProgress !== null) {
        details.dataset.countVisible = "false";
        resetShowcase();
      }
      return;
    }
    const elapsed = Math.min(32, Math.max(1, time - previousTime));
    previousTime = time;
    const creditVisibility = clamp((bounds.bottom - window.innerHeight) / 72);
    pin.style.setProperty("--showcase-credit-opacity", creditVisibility.toFixed(3));
    const travel = bounds.height - pin.offsetHeight;
    // Finish slightly before the sticky stage releases so the last result can settle.
    const target = clamp((16 - bounds.top) / Math.max(1, travel * 0.95));
    const previousProgress = displayedProgress;
    displayedProgress ??= target;
    const remaining = target - displayedProgress;
    displayedProgress = Math.abs(remaining) < 0.0002
      ? target
      : displayedProgress + remaining * (1 - Math.exp(-elapsed / 105));
    const progress = displayedProgress;
    let settling = progress !== target;
    if (progress === previousProgress && !slides.some(card => card.tilt !== 0)) return;

    const stackEnd = 0.15;
    const opening = ease(clamp(progress / stackEnd));
    stage.style.setProperty("--showcase-glow", opening * 0.5);
    stage.style.setProperty("--showcase-title-scale", 1 - opening * 0.62);
    const track = clamp((progress - stackEnd) / (1 - stackEnd)) * (slides.length - 1);
    // Slow gently near each featured card without stopping between results.
    const position = track - 0.075 * Math.sin(2 * Math.PI * track);
    const activeIndex = Math.round(position);
    const focusX = compact.matches ? 48 : 31;
    const spacing = compact.matches ? 96 : 92;

    slides.forEach((card, index) => {
      const slide = card.element;
      const offset = index - position;
      const distance = Math.abs(offset);
      slide.style.visibility = opening < 1 || distance < 2 ? "visible" : "hidden";
      if (opening === 1 && distance >= 2) {
        card.previousX = null;
        card.tilt = 0;
        return;
      }

      // Start with all seven cards in one compact stack, then spread them into a track.
      const stackX = 50 - index * 0.65;
      const x = stackX + (focusX + offset * spacing - stackX) * opening;
      const y = (index * 0.34 - 0.8) * (1 - opening);
      // The top edge leans against the slide's horizontal motion and settles when it stops.
      const deltaX = card.previousX === null ? 0 : x - card.previousX;
      card.previousX = x;
      const targetTilt = Math.max(-4, Math.min(4, -deltaX * 32 / elapsed));
      card.tilt += (targetTilt - card.tilt) * (1 - Math.exp(-elapsed / 95));
      if (Math.abs(card.tilt) < 0.06) card.tilt = 0;
      settling ||= card.tilt !== 0;
      const rotation = (-5 + index * 1.4) * (1 - opening) + card.tilt;
      const stackScale = compact.matches ? 0.73 : 0.61;
      const scale = stackScale + (1 - stackScale) * opening;
      slide.style.transform = `translate3d(calc(${x}cqw - 50%), calc(${y}cqw - 50%), 0) rotate(${rotation}deg) scale(${scale})`;
      slide.style.zIndex = String(100 - Math.round(distance * 12));
    });

    if (activeIndex !== currentIndex) {
      details.replaceChildren(summaries[activeIndex]);
      currentIndex = activeIndex;
    }
    const alignment = 1 - ease(clamp(Math.abs(position - activeIndex) / 0.22));
    const detailOpacity = ease(clamp((opening - 0.82) / 0.18)) * alignment;
    details.style.setProperty("--details-opacity", detailOpacity);
    const countVisible = String(detailOpacity >= 0.4);
    if (details.dataset.countVisible !== countVisible) details.dataset.countVisible = countVisible;
    if (settling) scheduleShowcase();
  }

  function scheduleShowcase() {
    if (motion.matches && !pendingFrame) pendingFrame = requestAnimationFrame(drawShowcase);
  }

  function resetShowcase() {
    displayedProgress = null;
    for (const card of slides) {
      card.previousX = null;
      card.tilt = 0;
    }
  }

  function refreshShowcase() {
    resetShowcase();
    scheduleShowcase();
  }

  function updateShowcasePreference() {
    showcase.hidden = !motion.matches;
    results.classList.toggle("visually-hidden", motion.matches);
    if (!motion.matches) {
      if (credit) results.after(credit);
      return;
    }
    if (credit) pin.append(credit);
    if (!deck.firstElementChild) deck.append(...slides.map(card => card.element));
    refreshShowcase();
  }

  stage.addEventListener("contextmenu", event => {
    if (event.target.closest(".campaign-image")) event.preventDefault();
  });
  window.addEventListener("scroll", scheduleShowcase, { passive: true });
  window.addEventListener("resize", refreshShowcase);
  motion.addEventListener("change", updateShowcasePreference);
  updateShowcasePreference();
}
