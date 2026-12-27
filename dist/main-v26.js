"use strict";

for (const screenshot of document.querySelectorAll(".campaign-image")) {
  screenshot.addEventListener("contextmenu", event => event.preventDefault());
}

const hero = document.querySelector("#hero");
const pin = hero.querySelector(".hero-pin");
const canvas = document.querySelector("#hero-canvas");
const context = canvas.getContext("2d", { alpha: false });
const poster = hero.querySelector(".hero-poster");
const frameNumber = document.querySelector("#frame-number");
const frameProgress = document.querySelector("#frame-progress");
const chapterLabel = document.querySelector("#chapter-label");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const frameCount = 240;
const lastFrame = frameCount - 1;
const chapters = Array.from(hero.querySelectorAll("[data-chapter]"), element => ({
  element,
  start: element.dataset.startFrame
    ? (Number(element.dataset.startFrame) - 1) / lastFrame
    : Number(element.dataset.start),
  end: element.dataset.endFrame
    ? (Number(element.dataset.endFrame) - 1) / lastFrame
    : Infinity,
  title: element.dataset.chapter,
  onRight: element.classList.contains("story-scene-right"),
  links: [...element.querySelectorAll("a")],
}));

const storefrontChapter = chapters.find(chapter => chapter.element.classList.contains("story-scene-brief"));
const storefrontScrollWeight = 3.35;
const storefrontExtraScroll = (storefrontChapter.end - storefrontChapter.start) * (storefrontScrollWeight - 1);
const heroScrollScale = 1 + storefrontExtraScroll;
const storefrontExit = storefrontChapter.end + storefrontExtraScroll;
const storefrontExitRadius = 6 / lastFrame;
const handoffStart = Math.round(storefrontChapter.end * lastFrame) - 5;
const handoffEnd = handoffStart + 12;
hero.style.setProperty("--hero-scroll-scale", heroScrollScale);

const frames = new Map();
const pending = new Set();
const failed = new Set();
const maxParallel = 5;
const cacheLimit = 34;
const coarseFrames = Array.from({ length: 21 }, (_, i) => Math.min(i * 12, lastFrame));
const saveData = navigator.connection?.saveData === true;

let active = false;
let visible = false;
let target = 0;
let direction = 1;
let displayed = -1;
let rafId = 0;
let prefetchTimer = 0;
let currentChapter;

function easeBetween(progress, start, end) {
  const fraction = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return fraction * fraction * (3 - 2 * fraction);
}

function updateChapters(progress) {
  let current = -1;
  let right = 0;
  for (const [index, chapter] of chapters.entries()) {
    const nextStart = chapters[index + 1]?.start;
    if (progress >= chapter.start && progress < chapter.end) current = index;

    if (chapter.onRight) {
      const sideEnter = easeBetween(progress, chapter.start - .04, chapter.start + .025);
      const sideExit = easeBetween(progress, nextStart - .025, nextStart + .04);
      right = Math.max(right, sideEnter * (1 - sideExit));
    }
  }
  hero.style.setProperty("--story-right", right.toFixed(3));
  const frame = progress * lastFrame + 1;
  const storefrontEndFrame = Math.round(storefrontChapter.end * lastFrame) + 1;
  const storefrontOpacity = 1 - easeBetween(frame, storefrontEndFrame - 5, storefrontEndFrame);
  hero.style.setProperty("--storefront-opacity", storefrontOpacity.toFixed(3));
  const portraitRoom = easeBetween(frame, 40, 56) * (1 - easeBetween(frame, 87, 105));
  hero.style.setProperty("--portrait-room", portraitRoom.toFixed(3));
  const portraitTurn = easeBetween(frame, 46, 74) * (1 - easeBetween(frame, 88, 108));
  hero.style.setProperty("--portrait-mobile-x", `${(54 - 26 * portraitTurn).toFixed(2)}%`);

  if (current !== currentChapter) {
    const previous = chapters[currentChapter];
    const next = chapters[current];
    if (previous) hero.classList.add("has-chapter-motion");
    previous?.element.classList.remove("is-current");
    for (const link of previous?.links ?? []) link.inert = true;
    next?.element.classList.add("is-current");
    for (const link of next?.links ?? []) link.inert = false;
    chapterLabel.textContent = next?.title ?? "";
    currentChapter = current;
  }
}

function framePath(index) {
  return `/assets/frames/frame_${String(index + 1).padStart(4, "0")}.jpg`;
}

function frameDistance(index) {
  return Math.abs(index - target);
}

function isStorefrontHandoff(index) {
  return index >= handoffStart && index <= handoffEnd;
}

function handoffStep() {
  if (!isStorefrontHandoff(displayed) || !isStorefrontHandoff(target) || displayed === target) return -1;
  const next = displayed + Math.sign(target - displayed);
  return failed.has(next) ? -1 : next;
}

function drawFrame() {
  const step = handoffStep();
  if (step >= 0 && !frames.has(step)) return;
  let best = step >= 0 ? step : frames.has(target) ? target : -1;
  if (best < 0) {
    for (const index of frames.keys()) {
      if (best < 0 || frameDistance(index) < frameDistance(best)) best = index;
    }
  }
  if (best < 0 || best === displayed) return;
  if (displayed >= 0 && frameDistance(best) > frameDistance(displayed)) return;

  const bitmap = frames.get(best);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  canvas.hidden = false;
  displayed = best;
  frameNumber.textContent = String(best + 1).padStart(2, "0");
  frameProgress.style.transform = `scaleX(${best / lastFrame})`;
  updateChapters(best / lastFrame);
  if (step >= 0 && best !== target) scheduleUpdate();
}

function trimFrames() {
  if (frames.size <= cacheLimit) return;
  const retained = [...frames.keys()].filter(index => index !== 0)
    .sort((a, b) => frameDistance(a) - frameDistance(b));
  const nearbyLimit = cacheLimit - Number(frames.has(0));
  for (const index of retained.slice(nearbyLimit)) {
    if (index !== displayed) frames.delete(index);
  }
}

async function loadFrame(index) {
  pending.add(index);
  try {
    const frame = index === 0 ? poster : new Image();
    if (index !== 0) frame.src = framePath(index);
    await frame.decode();
    if (!active) return;
    if (!canvas.width || !canvas.height || displayed < 0) {
      canvas.width = frame.naturalWidth;
      canvas.height = frame.naturalHeight;
    }
    frames.set(index, frame);
    if (isStorefrontHandoff(target)) scheduleUpdate();
    else drawFrame();
    trimFrames();
  } catch {
    failed.add(index);
  } finally {
    pending.delete(index);
    schedulePrefetch();
  }
}

function canLoad(index) {
  return index >= 0 && index <= lastFrame &&
    !pending.has(index) && !frames.has(index) && !failed.has(index);
}

function prefetch() {
  if (!active || !visible || pending.size >= maxParallel) return;

  if (target === 0) {
    // Keep the poster and the first few scroll frames ready without loading a whole chapter.
    for (const index of [0, 1, 3, 6]) {
      if (canLoad(index)) void loadFrame(index);
    }
    return;
  }

  const nearby = [target, target + direction, target - direction, target + 2 * direction];
  const anchors = coarseFrames
    .filter(index => frameDistance(index) <= 32)
    .sort((a, b) => frameDistance(a) - frameDistance(b));
  const step = handoffStep();
  const queue = step >= 0 ? [step, ...nearby, ...anchors] : [...nearby, ...anchors];

  if (!saveData) {
    for (let offset = 3; offset <= 18; offset++) {
      queue.push(target + offset * direction);
      if (offset <= 9) queue.push(target - offset * direction);
    }
  }

  for (const index of queue) {
    if (pending.size >= maxParallel) break;
    if (canLoad(index)) void loadFrame(index);
  }
}

function schedulePrefetch() {
  if (!active || !visible || prefetchTimer) return;
  prefetchTimer = setTimeout(() => {
    prefetchTimer = 0;
    prefetch();
  }, 16);
}

function updateFrame() {
  rafId = 0;
  if (!active) return;

  const bounds = hero.getBoundingClientRect();
  const travel = Math.max(1, bounds.height - pin.offsetHeight);
  const progress = Math.max(0, Math.min(1, -bounds.top / travel));
  // Spend the additional scroll distance inside the first story chapter.
  const scrollPosition = progress * heroScrollScale;
  const extraUsed = (scrollPosition - storefrontChapter.start) * (1 - 1 / storefrontScrollWeight);
  let extraScroll = Math.max(0, Math.min(storefrontExtraScroll, extraUsed));
  const exitOffset = scrollPosition - storefrontExit;
  if (Math.abs(exitOffset) < storefrontExitRadius) {
    // Ease from the slower storefront chapter into the regular scroll speed.
    const remaining = storefrontExitRadius - exitOffset;
    extraScroll = storefrontExtraScroll
      - (1 - 1 / storefrontScrollWeight) * remaining ** 2 / (4 * storefrontExitRadius);
  }
  const frameProgress = scrollPosition - extraScroll;
  const next = Math.round(frameProgress * lastFrame);
  if (next !== target) direction = next > target ? 1 : -1;
  target = next;
  visible = bounds.bottom > 0 && bounds.top < innerHeight;
  if (!visible) return;
  if (currentChapter === undefined) updateChapters(0);
  drawFrame();
  prefetch();
}

function scheduleUpdate() {
  if (active && !rafId) rafId = requestAnimationFrame(updateFrame);
}

function applyMotionPreference() {
  active = Boolean(context) && !reduceMotion.matches;
  hero.classList.toggle("is-animated", active);
  if (active) {
    for (const chapter of chapters) {
      for (const link of chapter.links) link.inert = !chapter.element.classList.contains("is-current");
    }
    scheduleUpdate();
    return;
  }

  clearTimeout(prefetchTimer);
  prefetchTimer = 0;
  displayed = -1;
  canvas.hidden = true;
  frames.clear();
  hero.style.removeProperty("--story-right");
  hero.style.removeProperty("--portrait-room");
  hero.style.removeProperty("--portrait-mobile-x");
  for (const chapter of chapters) {
    for (const link of chapter.links) link.inert = false;
  }
}

window.addEventListener("scroll", scheduleUpdate, { passive: true });
window.addEventListener("resize", scheduleUpdate);
window.addEventListener("pageshow", scheduleUpdate);
reduceMotion.addEventListener("change", applyMotionPreference);
applyMotionPreference();
