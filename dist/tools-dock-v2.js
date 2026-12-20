"use strict";

{
  const dock = document.querySelector(".tools-tech");
  const gsap = window.gsap;
  const springValue = window.Motion?.springValue;
  if (dock && gsap && springValue) {
    gsap.matchMedia().add("(min-width: 851px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
      const controller = new AbortController();
      const options = { signal: controller.signal };
      let visible = false;
      const rows = [...dock.querySelectorAll(".tool-window")].map((viewport, index) => {
        const track = viewport.querySelector(".tool-track");
        const original = track.firstElementChild;
        const duplicate = original.cloneNode(true);
        duplicate.setAttribute("aria-hidden", "true");
        track.append(duplicate);

        const items = [...track.querySelectorAll(".tool-tile")].map(tile => {
          const icon = tile.querySelector(".tool-icon");
          const springs = [
            ["--tool-scale", 1, ""],
            ["--tool-x", 0, "px"],
            ["--tool-y", 0, "px"],
          ].map(([property, initial, unit]) => {
            const value = springValue(initial, { stiffness: 360, damping: 28, mass: .65 });
            value.on("change", next => icon.style.setProperty(property, next + unit));
            return value;
          });
          if (original.contains(tile)) tile.tabIndex = 0;
          return { tile, icon, springs };
        });
        const reverse = index % 2 !== 0;
        const idle = gsap.fromTo(track, { xPercent: reverse ? -50 : 0 }, {
          xPercent: reverse ? 0 : -50,
          duration: Math.max(60, viewport.clientWidth / 10),
          repeat: -1,
          ease: "none",
          paused: true,
        });
        const row = { idle, hovering: false, focused: false, destroy };
        const light = gsap.quickTo(viewport, "--tool-light", { duration: .35, ease: "power2.out" });

        function place(item, scale = 1, x = 0, y = 0) {
          item.springs[0].set(scale);
          item.springs[1].set(x);
          item.springs[2].set(y);
        }

        function clearPointer() {
          light(0);
          for (const item of items) {
            item.tile.classList.remove("is-pointed");
            place(item);
          }
        }

        viewport.addEventListener("pointermove", event => {
          if (event.pointerType !== "mouse" || row.focused) return;
          row.hovering = true;
          syncMarquee();
          const viewportBounds = viewport.getBoundingClientRect();
          viewport.style.setProperty("--tool-light-x", `${event.clientX - viewportBounds.left}px`);
          const radius = Math.max(150, viewportBounds.width / original.childElementCount * 1.55);
          const bounds = items.map(item => item.tile.getBoundingClientRect());
          const hoveringTile = event.target.closest(".tool-tile");

          items.forEach((item, position) => {
            const box = bounds[position];
            const dx = event.clientX - (box.left + box.width / 2);
            const dy = event.clientY - (box.top + box.height / 2);
            const distance = Math.hypot(dx, dy * .6);
            const influence = Math.max(0, 1 - distance / radius) ** 2;
            const selected = item.tile === hoveringTile;
            item.tile.classList.toggle("is-pointed", selected);
            place(item, 1 + influence * .56, dx * influence * .16, dy * influence * .15 - influence * 4);
          });
          light(.18);
        }, options);

        viewport.addEventListener("pointerleave", () => {
          row.hovering = false;
          clearPointer();
          syncMarquee();
        }, options);

        viewport.addEventListener("focusin", event => {
          if (!event.target.matches(":focus-visible")) return;
          row.focused = true;
          row.hovering = false;
          clearPointer();
          idle.progress(reverse ? 1 : 0).pause();
          viewport.scrollLeft = 0;
        }, options);

        viewport.addEventListener("focusout", event => {
          if (viewport.contains(event.relatedTarget)) return;
          row.focused = false;
          syncMarquee();
        }, options);

        function destroy() {
          duplicate.remove();
          for (const { tile, icon, springs } of items) {
            tile.removeAttribute("tabindex");
            tile.classList.remove("is-pointed");
            for (const spring of springs) spring.destroy();
            for (const property of ["--tool-scale", "--tool-x", "--tool-y"]) icon.style.removeProperty(property);
          }
          viewport.style.removeProperty("--tool-light-x");
          viewport.style.removeProperty("--tool-light");
        }
        return row;
      });

      function syncMarquee() {
        for (const row of rows) row.idle.paused(!visible || row.hovering || row.focused);
      }

      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncMarquee();
      });
      observer.observe(dock);
      dock.classList.add("has-dock");

      return () => {
        observer.disconnect();
        controller.abort();
        for (const row of rows) row.destroy();
        dock.classList.remove("has-dock");
      };
    });
  }
}
