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
hero.style.setProperty("--hero-scroll-scale", heroScrollScale);

const frames = new Map();
const pending = new Set();
const failed = new Set();
const maxParallel = 5;
const cacheLimit = 34;
const saveData = navigator.connection?.saveData === true;

let active = false;
let visible = false;
let target = 0;
let playhead = 0;
let lastTick = 0;
let needsMeasurement = false;
let direction = 1;
let displayed = -1;
let paintedPosition = -1;
let transition = null;
let transitionCanvas;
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

function paintFrame(index, alpha = 1) {
  context.globalAlpha = alpha;
  context.drawImage(frames.get(index), 0, 0, canvas.width, canvas.height);
  context.globalAlpha = 1;
}

function showProgress(position) {
  paintedPosition = position;
  const number = String(Math.round(position) + 1).padStart(2, "0");
  if (frameNumber.textContent !== number) frameNumber.textContent = number;
  frameProgress.style.transform = `scaleX(${position / lastFrame})`;
  updateChapters(position / lastFrame);
}

function drawFrame(now) {
  if (transition) {
    const { from, to, start } = transition;
    const mix = easeBetween(now, start, start + 140);
    context.drawImage(transitionCanvas, 0, 0);
    paintFrame(to, mix);
    showProgress(from + (to - from) * mix);
    if (mix === 1) {
      displayed = to;
      transition = null;
      requestRender();
    }
    return;
  }

  const lower = Math.floor(playhead);
  const upper = Math.ceil(playhead);
  let best = -1;
  for (const index of frames.keys()) {
    if (best < 0 || Math.abs(index - playhead) < Math.abs(best - playhead)) best = index;
  }
  if (best < 0) return;

  if (displayed < 0) {
    const frame = frames.get(best);
    canvas.width = frame.naturalWidth;
    canvas.height = frame.naturalHeight;
    canvas.hidden = false;
    paintFrame(best);
    displayed = best;
    showProgress(best);
    return;
  }

  if (Math.abs(best - paintedPosition) > 2) {
    // Blend from the image already on screen when scrolling outruns decoding.
    transitionCanvas ??= document.createElement("canvas");
    transitionCanvas.width = canvas.width;
    transitionCanvas.height = canvas.height;
    transitionCanvas.getContext("2d").drawImage(canvas, 0, 0);
    transition = { from: paintedPosition, to: best, start: now };
    return;
  }

  if (frames.has(lower) && frames.has(upper)) {
    if (paintedPosition === playhead) return;
    paintFrame(lower);
    if (upper !== lower) paintFrame(upper, playhead - lower);
    displayed = best;
    showProgress(playhead);
  } else if (paintedPosition !== best) {
    paintFrame(best);
    displayed = best;
    showProgress(best);
  }
}

function trimFrames() {
  if (frames.size <= cacheLimit) return;
  const retained = [...frames.keys()].filter(index => index !== 0)
    .sort((a, b) => frameDistance(a) - frameDistance(b));
  const nearbyLimit = cacheLimit - Number(frames.has(0));
  for (const index of retained.slice(nearbyLimit)) {
    if (index !== displayed && index !== transition?.to) frames.delete(index);
  }
}

async function loadFrame(index) {
  pending.add(index);
  try {
    const frame = index === 0 ? poster : new Image();
    if (index !== 0) frame.src = framePath(index);
    await frame.decode();
    if (!active) return;
    frames.set(index, frame);
    requestRender();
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

  if (target === 0 && playhead === 0) {
    // Keep the poster and the first few scroll frames ready without loading a whole chapter.
    for (const index of [0, 1, 2, 3, 4]) {
      if (canLoad(index)) void loadFrame(index);
    }
    return;
  }

  const queue = [
    Math.floor(playhead), Math.ceil(playhead), Math.round(target),
    Math.round(playhead) + direction, Math.round(target) + direction,
  ];

  if (!saveData) {
    for (let offset = 3; offset <= 18; offset++) {
      queue.push(Math.round(target) + offset * direction);
      if (offset <= 9) queue.push(Math.round(target) - offset * direction);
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

function updateFrame(now) {
  rafId = 0;
  if (!active) return;

  if (needsMeasurement) {
    needsMeasurement = false;
    const bounds = hero.getBoundingClientRect();
    const travel = Math.max(1, bounds.height - pin.offsetHeight);
    const progress = Math.max(0, Math.min(1, -bounds.top / travel));
    // Spend the additional scroll distance inside the first story chapter.
    const scrollPosition = progress * heroScrollScale;
    const extraUsed = (scrollPosition - storefrontChapter.start) * (1 - 1 / storefrontScrollWeight);
    const next = Math.max(0, Math.min(lastFrame,
      (scrollPosition - Math.max(0, Math.min(storefrontExtraScroll, extraUsed))) * lastFrame
    ));
    if (next !== target) direction = next > target ? 1 : -1;
    target = next;
    visible = bounds.bottom > 0 && bounds.top < innerHeight;
  }
  if (!visible) {
    lastTick = 0;
    transition = null;
    playhead = target;
    return;
  }

  const elapsed = lastTick ? Math.min(now - lastTick, 50) : 16.7;
  lastTick = now;
  const delta = target - playhead;
  playhead = Math.abs(delta) < .035 ? target : playhead + delta * (1 - Math.exp(-elapsed / 80));
  if (currentChapter === undefined) updateChapters(0);
  drawFrame(now);
  schedulePrefetch();

  if (playhead !== target || transition) requestRender();
  else lastTick = 0;
}

function requestRender() {
  if (active && !rafId) rafId = requestAnimationFrame(updateFrame);
}

function scheduleUpdate() {
  needsMeasurement = true;
  requestRender();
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
  cancelAnimationFrame(rafId);
  rafId = 0;
  lastTick = 0;
  target = 0;
  playhead = 0;
  displayed = -1;
  paintedPosition = -1;
  transition = null;
  transitionCanvas = null;
  currentChapter = undefined;
  canvas.hidden = true;
  frames.clear();
  hero.classList.remove("has-chapter-motion");
  hero.style.removeProperty("--storefront-opacity");
  hero.style.removeProperty("--story-right");
  hero.style.removeProperty("--portrait-room");
  hero.style.removeProperty("--portrait-mobile-x");
  for (const chapter of chapters) {
    chapter.element.classList.remove("is-current");
    for (const link of chapter.links) link.inert = false;
  }
}

window.addEventListener("scroll", scheduleUpdate, { passive: true });
window.addEventListener("resize", scheduleUpdate);
window.addEventListener("pageshow", scheduleUpdate);
reduceMotion.addEventListener("change", applyMotionPreference);
applyMotionPreference();

