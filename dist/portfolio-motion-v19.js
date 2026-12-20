"use strict";

{
  const grid = document.querySelector("#brand-experience .brand-grid");
  const gsap = window.gsap;

  if (grid && gsap && "IntersectionObserver" in window) {
    const tiles = [...grid.children];

    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", context => {
      let entrance;

      context.add("slideIn", () => {
        const viewportWidth = document.documentElement.clientWidth;
        const offsets = tiles.map((tile, index) => {
          const { left, right } = tile.getBoundingClientRect();
          const fromLeft = index % 2 === 0;
          return fromLeft ? -right - 24 : viewportWidth - left + 24;
        });

        entrance = gsap.fromTo(tiles, { x: index => offsets[index] }, {
          x: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform",
        });
      });

      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) {
          context.slideIn();
        } else {
          entrance?.revert();
          entrance = undefined;
        }
      });

      observer.observe(grid);
      return () => observer.disconnect();
    });
  }
}

{
  const motion = window.gsap?.matchMedia();

  motion?.add("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
    const gsap = window.gsap;
    const limit = gsap.utils.clamp(-1, 1);
    const maximumTilt = 12;
    const easing = { duration: 0.16, ease: "power3.out" };
    const cleanups = [...document.querySelectorAll(".brand-grid > li")].map(item => {
      const tile = item.querySelector(".brand-tile");
      gsap.set(tile, { transformPerspective: 720 });
      const rotateX = gsap.quickTo(tile, "rotationX", easing);
      const rotateY = gsap.quickTo(tile, "rotationY", easing);

      function tilt(event) {
        if (event.pointerType !== "mouse") return;
        const bounds = item.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
        const y = (event.clientY - bounds.top) / bounds.height * 2 - 1;
        rotateX(-limit(y) * maximumTilt);
        rotateY(limit(x) * maximumTilt);
      }

      function level() {
        rotateX(0);
        rotateY(0);
      }

      item.addEventListener("pointermove", tilt);
      item.addEventListener("pointerleave", level);
      item.addEventListener("pointercancel", level);
      return () => {
        item.removeEventListener("pointermove", tilt);
        item.removeEventListener("pointerleave", level);
        item.removeEventListener("pointercancel", level);
      };
    });

    return () => cleanups.forEach(cleanup => cleanup());
  });

  motion?.add("(prefers-reduced-motion: no-preference)", () => {
    if (!("IntersectionObserver" in window)) return;

    const gsap = window.gsap;
    const hero = document.querySelector("#hero");
    const details = document.querySelector(".campaign-showcase-details");
    const groups = new Map();

    function addCounters(group) {
      const counters = [...group.querySelectorAll("[data-count]")].map(metric => {
        const original = metric.textContent;
        const [, prefix, number, suffix] = original.match(/^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/);
        const decimals = number.split(".")[1]?.length ?? 0;
        const formatter = new Intl.NumberFormat("en-IN", {
          useGrouping: number.includes(","),
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
        const spoken = document.createElement("span");
        spoken.className = "visually-hidden";
        spoken.textContent = original;
        const display = document.createElement("span");
        display.setAttribute("aria-hidden", "true");
        metric.replaceChildren(spoken, display);

        const units = 10 ** decimals;
        const target = Math.round(Number(number.replaceAll(",", "")) * units);
        const count = { value: 0 };
        function render() {
          const value = count.value >= target ? original
            : `${prefix}${formatter.format(Math.floor(count.value) / units)}${suffix}`;
          if (display.textContent !== value) display.textContent = value;
        }
        render();
        const tween = gsap.to(count, {
          value: target, duration: 0.9, ease: "power2.out", paused: true, onUpdate: render,
        });
        return { metric, original, tween };
      });
      const state = { counters, playing: false, intersecting: false };
      groups.set(group, state);
      return state;
    }

    function playWhenVisible(state, visible) {
      if (state.playing === visible) return;
      state.playing = visible;
      for (const { tween } of state.counters) {
        if (visible) tween.restart();
        else tween.pause(0, false);
      }
    }

    function removeCounters(group) {
      const state = groups.get(group);
      if (!state) return;
      for (const { metric, original, tween } of state.counters) {
        tween.kill();
        metric.textContent = original;
      }
      groups.delete(group);
    }

    function updateStaticGroup(group) {
      const state = groups.get(group);
      const chapter = group.closest("[data-chapter]");
      const chapterVisible = !chapter || !hero.classList.contains("is-animated") || chapter.classList.contains("is-current");
      playWhenVisible(state, state.intersecting && chapterVisible);
    }

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        groups.get(entry.target).intersecting = entry.intersectionRatio >= 0.25;
        updateStaticGroup(entry.target);
      }
    }, { threshold: 0.25 });
    const chapterObserver = new MutationObserver(() => {
      for (const group of staticGroups) updateStaticGroup(group);
    });
    const staticGroups = document.querySelectorAll(".hero-copy, .story-metrics, .results-overview");
    for (const group of staticGroups) {
      addCounters(group);
      observer.observe(group);
      const chapter = group.closest("[data-chapter]");
      if (chapter) chapterObserver.observe(chapter, { attributes: true, attributeFilter: ["class"] });
    }
    chapterObserver.observe(hero, { attributes: true, attributeFilter: ["class"] });

    let activeSummary;
    function updateSummary() {
      const summary = details.firstElementChild;
      const visible = details.dataset.countVisible === "true";
      if (activeSummary !== summary) {
        removeCounters(activeSummary);
        activeSummary = summary;
      }
      if (!summary || (!visible && !groups.has(summary))) return;
      playWhenVisible(groups.get(summary) ?? addCounters(summary), visible);
    }
    const summaryObserver = new MutationObserver(updateSummary);
    summaryObserver.observe(details, { childList: true, attributes: true, attributeFilter: ["data-count-visible"] });
    updateSummary();

    return () => {
      observer.disconnect();
      chapterObserver.disconnect();
      summaryObserver.disconnect();
      for (const group of groups.keys()) removeCounters(group);
    };
  });

  motion?.add("(prefers-reduced-motion: no-preference)", () => {
    const about = document.querySelector("#about");
    const gsap = window.gsap;
    if (!about || !("IntersectionObserver" in window)) return;

    const paragraphs = [...about.querySelectorAll("p:not(.eyebrow)")].map(paragraph => {
      const text = paragraph.textContent;
      const words = [];
      const content = text.match(/\s+|\S+/g).map(piece => {
        if (/^\s/.test(piece)) return piece;
        const word = document.createElement("span");
        word.textContent = piece;
        words.push(word);
        return word;
      });
      paragraph.replaceChildren(...content);
      const reveal = gsap.fromTo(words,
        { opacity: 0.56 },
        { opacity: 1, duration: 0.16, stagger: { amount: 0.84 }, ease: "none", paused: true });
      return { paragraph, text, reveal };
    });
    const clampProgress = gsap.utils.clamp(0, 1);
    let frame = 0;
    let visible = false;

    function animateAbout() {
      frame = 0;
      const viewportHeight = window.innerHeight;
      const textProgress = paragraphs.map(({ paragraph }) => {
        const { top, height } = paragraph.getBoundingClientRect();
        const start = viewportHeight * 0.94;
        const distance = height + viewportHeight * 0.24;
        return clampProgress((start - top) / distance);
      });

      paragraphs.forEach(({ reveal }, index) => reveal.progress(textProgress[index]));
    }

    function scheduleAbout() {
      if (visible && !frame) frame = requestAnimationFrame(animateAbout);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      scheduleAbout();
    });
    observer.observe(about);
    window.addEventListener("scroll", scheduleAbout, { passive: true });
    window.addEventListener("resize", scheduleAbout);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleAbout);
      window.removeEventListener("resize", scheduleAbout);
      paragraphs.forEach(({ paragraph, text }) => { paragraph.textContent = text; });
    };
  });
}
