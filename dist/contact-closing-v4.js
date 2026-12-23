"use strict";

{
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const aboutTitle = document.querySelector("#about-title");
  if (aboutTitle) setupKineticTitle(aboutTitle, [aboutTitle], motion);

  const section = document.querySelector(".contact-closing");
  if (section) {
    const gsap = window.gsap;
    const email = section.querySelector(".closing-cta");
    const starter = section.querySelector(".closing-starter");
    const response = starter.querySelector(".closing-response");
    const message = response.querySelector("p");
    const reply = response.querySelector("a");
    const hello = message.textContent;
    const topics = {
      hiring: {
        subject: "A role for Siddhant",
        message: "I'd love to hear about the role, the team, and what you're hoping to achieve. Send me a few details to get us started.",
      },
      collaborate: {
        subject: "A collaboration idea",
        message: "Tell me what you have in mind and what you'd like to make together. I'm happy to explore where it could go.",
      },
      marketing: {
        subject: "Let's talk marketing",
        message: "Tell me what you're working on and where you're getting stuck. We can talk through a few things to test.",
      },
      hello: { subject: "Hello Siddhant", message: hello },
    };

    function showTopic(topic, animate = false) {
      message.textContent = topic.message;
      reply.href = `${email.href}?subject=${encodeURIComponent(topic.subject)}`;
      gsap?.killTweensOf(response);
      if (animate && motion.matches && gsap) {
        gsap.fromTo(response, { y: 6, opacity: .58 }, {
          y: 0, opacity: 1, duration: .28, ease: "power2.out", clearProps: "transform,opacity",
        });
      }
    }
    showTopic(topics[starter.querySelector("input:checked").value]);
    starter.addEventListener("change", event => {
      if (event.target.matches('input[name="conversation"]')) showTopic(topics[event.target.value], true);
    });
    starter.hidden = false;

    const phone = section.querySelector('a[href^="tel:"]');
    const copy = section.querySelector(".closing-copy");
    const copyStatus = section.querySelector(".closing-copy-status");
    if (navigator.clipboard?.writeText || document.queryCommandSupported?.("copy")) {
      copy.hidden = false;
      copy.addEventListener("click", async () => {
        const number = phone.href.slice(4);
        let copied = false;
        try {
          await navigator.clipboard.writeText(number);
          copied = true;
        } catch {
          const selection = window.getSelection();
          if (selection) {
            const range = document.createRange();
            range.selectNodeContents(phone.firstElementChild);
            selection.removeAllRanges();
            selection.addRange(range);
            try {
              copied = document.execCommand("copy");
            } catch {
              // Leave the number selected for a manual copy.
            }
            if (copied) selection.removeAllRanges();
          }
        }
        copyStatus.textContent = copied ? `Copied ${number}.` : "Copy unavailable. You can select the number and copy it manually.";
      });
    }

    const top = document.querySelector(".closing-top");
    top.addEventListener("click", event => {
      if (event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      history.replaceState(history.state, "", top.hash);
      document.querySelector("#main").focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: motion.matches ? "smooth" : "instant" });
    });

    const title = section.querySelector(".closing-title");
    const lines = [...title.querySelectorAll(".closing-reveal")];
    setupKineticTitle(title, lines, motion);

    const ScrollTrigger = window.ScrollTrigger;
    if (gsap && ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(lines, {
          yPercent: 108, stagger: .14, duration: .76, ease: "power4.out",
          scrollTrigger: { trigger: title, start: "top 90%", once: true },
          onComplete: () => title.classList.add("is-revealed"),
        });
        gsap.from(section.querySelectorAll(".closing-methods > *"), {
          y: 12, opacity: .65, stagger: .065, duration: .48, ease: "power2.out",
          scrollTrigger: { trigger: ".closing-methods", start: "top 91%", once: true },
        });
        return () => title.classList.remove("is-revealed");
      });
    } else {
      title.classList.add("is-revealed");
    }

    const springValue = window.Motion?.springValue;
    if (gsap && springValue) {
      gsap.matchMedia().add("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
        const controller = new AbortController();
        const options = { signal: controller.signal, passive: true };
        const face = email.querySelector(".closing-cta-face");
        const offsetX = springValue(0, { stiffness: 240, damping: 17, mass: .55 });
        const offsetY = springValue(0, { stiffness: 240, damping: 17, mass: .55 });
        offsetX.on("change", value => face.style.setProperty("--cta-x", `${value}px`));
        offsetY.on("change", value => face.style.setProperty("--cta-y", `${value}px`));

        function release() {
          offsetX.set(0);
          offsetY.set(0);
        }

        section.addEventListener("pointermove", event => {
          if (event.pointerType !== "mouse") return;
          const button = email.getBoundingClientRect();
          const dx = event.clientX - (button.left + button.width / 2);
          const dy = event.clientY - (button.top + button.height / 2);
          const radius = button.width / 2 + 57;
          const influence = Math.max(0, 1 - Math.hypot(dx, dy) / radius);
          offsetX.set(dx * influence * .52);
          offsetY.set(dy * influence * .52);
        }, options);
        section.addEventListener("pointerleave", release, options);

        const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) release(); });
        observer.observe(section);
        return () => {
          observer.disconnect();
          controller.abort();
          offsetX.destroy();
          offsetY.destroy();
          face.style.removeProperty("--cta-x");
          face.style.removeProperty("--cta-y");
        };
      });
    }
  }
}

function setupKineticTitle(title, lines, motion) {
  const originalText = lines.map(line => line.textContent);
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  let letters = [];
  let frame = 0;
  let lastTime = 0;
  let touchId = null;

  function syncPreference() {
    cancelAnimationFrame(frame);
    frame = 0;
    touchId = null;
    letters = [];
    lines.forEach((line, index) => {
      line.textContent = originalText[index];
      if (!motion.matches) return;

      const fragment = document.createDocumentFragment();
      for (const part of originalText[index].split(/(\s+)/)) {
        if (!part.trim()) {
          fragment.append(part);
          continue;
        }
        const word = document.createElement("span");
        word.className = "kinetic-word";
        for (const character of part) {
          const element = document.createElement("span");
          element.className = "kinetic-letter";
          element.textContent = character;
          word.append(element);
          letters.push({
            element, line,
            position: [0, 0, 0], speed: [0, 0, 0], target: [0, 0, 0],
          });
        }
        fragment.append(word);
      }
      line.replaceChildren(fragment);
    });
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min((now - lastTime) / 1000, .025);
    lastTime = now;
    let moving = false;

    for (const { element, position, speed, target } of letters) {
      let settled = true;
      for (let axis = 0; axis < position.length; axis++) {
        const delta = target[axis] - position[axis];
        speed[axis] += (245 * delta - 22 * speed[axis]) * dt;
        position[axis] += speed[axis] * dt;
        if (Math.abs(delta) < .015 && Math.abs(speed[axis]) < .08) {
          position[axis] = target[axis];
          speed[axis] = 0;
        } else {
          settled = false;
        }
      }
      moving ||= !settled;
      const [x, y, angle] = position;
      element.style.transform = x || y || angle
        ? `perspective(480px) translate(${x}px, ${y}px) rotate(${clamp(angle, 10)}deg) rotateY(${clamp(angle * .55, 6)}deg)`
        : "";
    }
    if (moving) frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (frame || !letters.length) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function repel(event) {
    if (!letters.length) return;
    const fontSize = parseFloat(getComputedStyle(title).fontSize);
    const radius = Math.max(32, Math.min(fontSize * 1.3, 130));
    const reach = Math.min(fontSize * .105, 10);
    const bounds = new Map(lines.map(line => [line, line.getBoundingClientRect()]));

    for (const { element, line, target } of letters) {
      const rect = bounds.get(line);
      const dx = rect.left + element.offsetLeft + element.offsetWidth / 2 - event.clientX;
      const dy = rect.top + element.offsetTop + element.offsetHeight / 2 - event.clientY;
      const distance = Math.hypot(dx, dy);
      const push = Math.max(0, 1 - distance / radius) ** 2;
      const direction = Math.max(distance, radius * .2);
      const sweep = event.pointerType === "mouse" ? clamp((event.movementX || 0) / 24, 1) : 0;
      target[0] = dx / direction * push * reach;
      target[1] = dy / direction * push * reach * .72;
      target[2] = clamp(dx / direction * .85 + sweep * .22, 1) * push * 10;
    }
    wake();
  }

  function release() {
    touchId = null;
    if (!letters.some(({ target }) => target.some(Boolean))) return;
    for (const { target } of letters) target.fill(0);
    wake();
  }

  syncPreference();
  motion.addEventListener("change", syncPreference);
  title.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    touchId = event.pointerId;
    repel(event);
  }, { passive: true });
  title.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse" || event.pointerId === touchId) repel(event);
  }, { passive: true });
  title.addEventListener("pointerleave", release);
  for (const type of ["pointerup", "pointercancel"]) {
    title.addEventListener(type, event => {
      if (event.pointerId === touchId) release();
    });
  }
  window.addEventListener("blur", release);
  window.addEventListener("scroll", release, { passive: true });
}
