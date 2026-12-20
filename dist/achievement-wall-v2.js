"use strict";

{
  const section = document.querySelector(".receipts");
  const wall = section?.querySelector(".receipt-wall");
  if (wall) {
    const dialog = section.querySelector(".receipt-lightbox");
    const title = dialog.querySelector("h3");
    const media = dialog.querySelector(".receipt-lightbox-media");
    const close = dialog.querySelector(".receipt-close");
    let opener;

    wall.addEventListener("click", event => {
      const link = event.target.closest(".receipt-preview");
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey ||
          event.altKey || typeof dialog.showModal !== "function") return;
      event.preventDefault();
      const original = link.querySelector("img");
      const full = document.createElement("img");
      full.src = link.href;
      full.alt = original.alt;
      title.textContent = link.getAttribute("aria-label").replace("Open screenshot: ", "");
      media.replaceChildren(full);
      opener = link;
      dialog.showModal();
      close.focus({ preventScroll: true });
    });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target === dialog || event.target === media) dialog.close();
    });
    dialog.addEventListener("close", () => {
      media.replaceChildren();
      opener?.focus({ preventScroll: true });
    });

    const gsap = window.gsap;
    if (gsap) {
      const motion = matchMedia("(prefers-reduced-motion: no-preference)");
      const angles = [-3, 2.3, -1.4, 3.2, -1.6];
      const depths = [3, 14, -8, 8, 0];
      const cards = [...wall.querySelectorAll(".receipt-slot")].map((slot, index) => ({
        slot,
        index,
        card: slot.querySelector(".receipt-card"),
        surface: slot.querySelector(".receipt-surface"),
        handle: slot.querySelector(".receipt-handle"),
        x: 0,
        y: 0,
        rank: index + 1,
      }));
      let drag;
      let stack = cards.length;
      let visible = false;
      let hovered;
      let focused;
      let mouseX = 0;
      let mouseY = 0;
      let ignoreClick;

      function position(card) {
        card.card.style.transform = card.x || card.y
          ? `translate3d(${card.x}px, ${card.y}px, 0)` : "";
      }

      function constrain(card, x, y) {
        const bounds = wall.getBoundingClientRect();
        const origin = card.slot.getBoundingClientRect();
        return {
          x: gsap.utils.clamp(bounds.left - origin.left, bounds.right - origin.right, x),
          y: gsap.utils.clamp(bounds.top - origin.top, bounds.bottom - origin.bottom, y),
        };
      }

      function moveCard(card, x, y, duration = 0) {
        card.glide?.kill();
        const destination = constrain(card, x, y);
        if (motion.matches && duration) {
          card.glide = gsap.to(card, {
            ...destination, duration, ease: "power3.out", onUpdate: () => position(card),
          });
        } else {
          Object.assign(card, destination);
          position(card);
        }
      }

      function updateDepth() {
        for (const card of cards) {
          const active = card === drag?.card || card === hovered || card === focused;
          card.slot.style.zIndex = String(card.rank + (active ? stack + cards.length : 0));
          if (!card.pose) continue;
          card.float.paused(!visible || active);
          card.pose.x(active ? mouseY : -1.5 + mouseY * 2);
          card.pose.y(active ? mouseX : mouseX * 3);
          card.pose.rotation(active ? 0 : angles[card.index]);
          card.pose.depth(active ? 30 : depths[card.index]);
          card.pose.scaleX(active ? 1.045 : 1);
          card.pose.scaleY(active ? 1.045 : 1);
        }
      }

      for (const card of cards) {
        const link = card.slot.querySelector(".receipt-preview");
        card.handle.hidden = false;
        function startDrag(event) {
          if (event.button !== 0 || drag) return;
          ignoreClick = undefined;
          card.glide?.kill();
          drag = {
            card, target: event.currentTarget, pointer: event.pointerId,
            startX: event.clientX, startY: event.clientY, x: card.x, y: card.y,
            lastX: event.clientX, lastY: event.clientY, time: performance.now(),
            vx: 0, vy: 0, moved: false,
          };
        }
        link.addEventListener("pointerdown", startDrag);
        card.handle.addEventListener("pointerdown", startDrag);
        card.handle.addEventListener("keydown", event => {
          const offsets = {
            ArrowLeft: [-18, 0], ArrowRight: [18, 0],
            ArrowUp: [0, -18], ArrowDown: [0, 18],
          };
          const offset = offsets[event.key];
          if (!offset && event.key !== "Home") return;
          event.preventDefault();
          card.rank = ++stack;
          moveCard(card, offset ? card.x + offset[0] : 0, offset ? card.y + offset[1] : 0);
          updateDepth();
        });
        card.slot.addEventListener("pointerenter", event => {
          if (event.pointerType !== "mouse") return;
          hovered = card;
          updateDepth();
        });
        card.slot.addEventListener("pointerleave", () => {
          if (hovered !== card) return;
          hovered = undefined;
          updateDepth();
        });
        card.slot.addEventListener("focusin", () => {
          focused = card;
          updateDepth();
        });
        card.slot.addEventListener("focusout", event => {
          if (card.slot.contains(event.relatedTarget)) return;
          focused = undefined;
          updateDepth();
        });
      }

      function trackDrag(event) {
        if (event.pointerId !== drag?.pointer) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < 6) return;
          drag.moved = true;
          drag.card.rank = ++stack;
          drag.target.setPointerCapture(event.pointerId);
          wall.classList.add("is-dragging");
          updateDepth();
        }
        if (event.cancelable) event.preventDefault();
        const now = performance.now();
        const elapsed = Math.max(8, now - drag.time);
        drag.vx = drag.vx * 0.32 + (event.clientX - drag.lastX) / elapsed * 0.68;
        drag.vy = drag.vy * 0.32 + (event.clientY - drag.lastY) / elapsed * 0.68;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;
        drag.time = now;
        moveCard(drag.card, drag.x + dx, drag.y + dy);
      }

      function finishDrag(event) {
        if (event.pointerId !== drag?.pointer) return;
        const { card, target, time, vx, vy, moved } = drag;
        drag = undefined;
        wall.classList.remove("is-dragging");
        if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
        if (moved) {
          ignoreClick = { card, time: performance.now() };
          if (event.type === "pointerup") {
            const travel = Math.exp(-(performance.now() - time) / 75) * 145;
            const limit = gsap.utils.clamp(-150, 150);
            moveCard(card, card.x + limit(vx * travel), card.y + limit(vy * travel), 0.65);
          }
        }
        updateDepth();
      }

      wall.addEventListener("click", event => {
        if (event.detail && ignoreClick?.card.slot.contains(event.target) &&
            performance.now() - ignoreClick.time < 500) {
          event.preventDefault();
          ignoreClick = undefined;
        }
      }, true);
      window.addEventListener("pointermove", trackDrag, { passive: false });
      window.addEventListener("pointerup", finishDrag);
      window.addEventListener("pointercancel", finishDrag);
      wall.addEventListener("pointermove", event => {
        if (event.pointerType !== "mouse" || !motion.matches || drag) return;
        const bounds = wall.getBoundingClientRect();
        mouseX = (event.clientX - bounds.left) / bounds.width * 2 - 1;
        mouseY = (event.clientY - bounds.top) / bounds.height * 2 - 1;
        updateDepth();
      });
      wall.addEventListener("pointerleave", () => {
        hovered = undefined;
        mouseX = mouseY = 0;
        updateDepth();
      });

      window.addEventListener("resize", () => {
        if (!drag) for (const card of cards) moveCard(card, card.x, card.y);
      });
      wall.classList.add("is-draggable");
      updateDepth();

      const ScrollTrigger = window.ScrollTrigger;
      if (ScrollTrigger) {
        gsap.registerPlugin(ScrollTrigger);
        gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
          for (const card of cards) {
            const makePose = property => gsap.quickTo(card.surface, property, { duration: 0.38, ease: "power3.out" });
            gsap.set(card.surface, {
              transformPerspective: 1050, rotation: angles[card.index], z: depths[card.index],
            });
            card.pose = {
              x: makePose("rotationX"), y: makePose("rotationY"),
              rotation: makePose("rotation"), depth: makePose("z"), scaleX: makePose("scaleX"), scaleY: makePose("scaleY"),
            };
            card.float = gsap.to(card.surface, {
              y: -(4 + card.index % 3), duration: 3.2 + card.index * 0.48,
              delay: card.index * 0.18, yoyo: true, repeat: -1, ease: "sine.inOut", paused: true,
            });
          }
          for (const row of gsap.utils.toArray(wall.querySelectorAll(".receipt-slot")).reduce((rows, slot) => {
            const top = slot.offsetTop - parseFloat(getComputedStyle(slot).marginTop);
            const row = rows.find(entry => Math.abs(entry.top - top) < 8);
            if (row) row.slots.push(slot);
            else rows.push({ top, slots: [slot] });
            return rows;
          }, [])) {
            gsap.from(row.slots, {
              opacity: 0, y: 21, duration: 0.6, stagger: 0.095, ease: "power2.out",
              scrollTrigger: { trigger: row.slots[0], start: "top 95%", once: true },
            });
          }
          ScrollTrigger.create({
            trigger: wall, start: "top bottom", end: "bottom top",
            onToggle: self => { visible = self.isActive; updateDepth(); },
          });
          return () => {
            visible = false;
            for (const card of cards) {
              card.pose = undefined;
              card.float = undefined;
              if (card.glide?.isActive()) moveCard(card, card.x, card.y);
            }
          };
        });
      }
    }
  }
}
