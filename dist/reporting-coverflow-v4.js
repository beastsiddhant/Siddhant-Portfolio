"use strict";

{
  const gallery = document.querySelector(".report-gallery");
  if (gallery) {
    const section = gallery.closest(".reporting");
    const controls = gallery.nextElementSibling;
    const autoplay = controls.querySelector(".report-autoplay");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const captions = controls.querySelector(".report-caption");
    const title = captions.querySelector("h3");
    const description = captions.querySelector("p");
    const dots = controls.querySelector(".report-dots");
    const cards = [...gallery.querySelectorAll(".report-card")].map(element => ({
      element,
      title: element.querySelector("h3").textContent,
      description: element.querySelector("figcaption p").textContent,
      offset: 0,
    }));
    let current = -1;
    let position = 0;
    let gesture;
    let inView = false;
    let paused = false;
    let frame = 0;
    let lastFrame;
    const slideDuration = 3000;

    const wrap = index => (index % cards.length + cards.length) % cards.length;
    const buttons = cards.map((card, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", card.title);
      button.addEventListener("click", () => navigate(index));
      return button;
    });
    dots.append(...buttons);

    function render() {
      const half = cards.length / 2;
      cards.forEach((card, index) => {
        const offset = wrap(index - position + half) - half;
        const distance = Math.abs(offset);
        const x = (Math.min(distance, 1) * 60 + Math.max(distance - 1, 0) * 43) * Math.sign(offset);
        card.element.classList.toggle("is-wrapping", Math.abs(card.offset - offset) > cards.length / 2);
        card.element.style.setProperty("--report-x", `${x}%`);
        card.element.style.setProperty("--report-turn", `${Math.max(-1, Math.min(1, offset)) * -21}deg`);
        card.element.style.setProperty("--report-scale", 1 - distance * .15);
        card.element.style.setProperty("--report-opacity", Math.max(0, Math.min(1 - distance * .4, (half - distance) * 1.1)));
        card.element.style.zIndex = String(Math.round((cards.length - distance) * 100));
        card.offset = offset;
      });
    }

    function updateCaption(index) {
      const selectedIndex = wrap(index);
      if (selectedIndex === current) return;
      current = selectedIndex;
      cards.forEach((card, position) => {
        const selected = position === current;
        card.element.setAttribute("aria-hidden", String(!selected));
        buttons[position].setAttribute("aria-current", String(selected));
      });
      title.textContent = cards[current].title;
      description.textContent = cards[current].description;
    }

    function tick(now) {
      if (lastFrame !== undefined) {
        position = wrap(position + Math.min(now - lastFrame, 50) / slideDuration);
        render();
        updateCaption(Math.round(position));
      }
      lastFrame = now;
      frame = requestAnimationFrame(tick);
    }

    function syncAutoplay() {
      autoplay.hidden = reducedMotion.matches;
      const focused = document.activeElement;
      const keyboardFocus = focused !== autoplay && section.contains(focused) && focused.matches(":focus-visible");
      const running = inView && !paused && !reducedMotion.matches && !document.hidden && !gesture && !keyboardFocus;
      captions.setAttribute("aria-live", running ? "off" : "polite");
      gallery.classList.toggle("is-looping", running);
      if (running && !frame) frame = requestAnimationFrame(tick);
      if (!running && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        lastFrame = undefined;
      }
    }

    function navigate(index) {
      captions.setAttribute("aria-live", "polite");
      position = wrap(index);
      render();
      updateCaption(index);
      syncAutoplay();
    }

    autoplay.addEventListener("click", () => {
      paused = !paused;
      autoplay.textContent = paused ? "Resume autoplay" : "Pause autoplay";
      syncAutoplay();
    });
    section.addEventListener("focusin", syncAutoplay);
    section.addEventListener("focusout", () => queueMicrotask(syncAutoplay));
    document.addEventListener("visibilitychange", syncAutoplay);
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches) navigate(current);
      else syncAutoplay();
    });
    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= .45;
      syncAutoplay();
    }, { threshold: .45 }).observe(gallery);

    controls.querySelectorAll("button[data-report-step]").forEach(button => {
      button.addEventListener("click", () => navigate(current + Number(button.dataset.reportStep)));
    });
    gallery.parentElement.addEventListener("keydown", event => {
      if (!gallery.contains(event.target) && !controls.contains(event.target)) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      navigate(current + step);
      if (dots.contains(event.target)) buttons[current].focus();
    });

    gallery.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, start: position, dragging: false };
      syncAutoplay();
    });
    gallery.addEventListener("pointermove", event => {
      if (event.pointerId !== gesture?.id) return;
      const dx = event.clientX - gesture.x;
      if (!gesture.dragging) {
        if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(event.clientY - gesture.y)) return;
        gesture.dragging = true;
        gallery.setPointerCapture(event.pointerId);
        gallery.classList.add("is-dragging");
      }
      const stepWidth = cards[current].element.offsetWidth * .6;
      position = gesture.start + Math.max(-1, Math.min(1, -dx / stepWidth));
      render();
    });

    function endGesture(event) {
      if (event.pointerId !== gesture?.id) return;
      const { dragging, x, start } = gesture;
      gesture = undefined;
      gallery.classList.remove("is-dragging");
      if (event.type !== "pointerup") {
        if (dragging) navigate(Math.round(start));
        else syncAutoplay();
        return;
      }
      if (dragging) {
        const dx = event.clientX - x;
        const threshold = Math.min(65, gallery.clientWidth * .12);
        navigate(Math.round(start) + (Math.abs(dx) >= threshold ? -Math.sign(dx) : 0));
      } else {
        const card = event.target.closest(".report-card");
        const index = cards.findIndex(({ element }) => element === card);
        if (index >= 0 && index !== current) navigate(index);
        else syncAutoplay();
      }
    }
    window.addEventListener("pointerup", endGesture);
    window.addEventListener("pointercancel", endGesture);
    gallery.addEventListener("lostpointercapture", endGesture);
    gallery.addEventListener("contextmenu", event => {
      if (event.target.closest(".report-image")) event.preventDefault();
    });

    gallery.tabIndex = 0;
    gallery.setAttribute("role", "group");
    gallery.setAttribute("aria-label", "Looker Studio dashboards. Use the left and right arrow keys to browse.");
    render();
    updateCaption(0);
    gallery.classList.add("is-coverflow");
    controls.hidden = false;
  }
}
