const portrait = document.querySelector(".about-portrait");
const image = portrait?.querySelector("img");
const motion = matchMedia("(prefers-reduced-motion: no-preference)");

if (image && "WebGL2RenderingContext" in window && "IntersectionObserver" in window && "ResizeObserver" in window) {
  let visible = false;
  let loading = false;
  let unavailable = false;
  let fabric;

  async function update() {
    if (!motion.matches) {
      fabric?.dispose();
      fabric = undefined;
    }
    if (unavailable || loading || fabric || !visible || !motion.matches) return;
    loading = true;
    try {
      const [three] = await Promise.all([
        import("./assets/vendor/three-0.180.0/three.module.min.js"),
        image.decode(),
      ]);
      if (visible && motion.matches) {
        fabric = createFabric(three, () => {
          fabric?.dispose();
          fabric = undefined;
          unavailable = true;
        });
      }
    } catch {
      // The original portrait remains visible if decoding or WebGL fails.
      unavailable = true;
    } finally {
      loading = false;
    }
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    fabric?.setVisible(visible);
    update();
  }).observe(portrait);
  motion.addEventListener("change", update);
}

function createFabric(three, onContextLost) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!context) throw new Error("WebGL 2 is unavailable");
  const renderer = new three.WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);

  const scene = new three.Scene();
  const distance = 3.2;
  const camera = new three.PerspectiveCamera(2 * Math.atan(.5 / distance) * 180 / Math.PI, 1, .1, 10);
  camera.position.z = distance;
  const panelAspect = 1.32;
  const columns = 48;
  const rows = 36;
  const stride = columns + 1;
  const geometry = new three.PlaneGeometry(panelAspect, 1, columns, rows);
  const positions = geometry.attributes.position;
  positions.setUsage(three.DynamicDrawUsage);
  let current = new Float32Array(positions.count);
  let previous = new Float32Array(positions.count);

  const texture = new three.Texture(image);
  texture.colorSpace = three.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  texture.needsUpdate = true;
  const crop = new three.Vector2(1, 1);
  const material = new three.ShaderMaterial({
    uniforms: { photo: { value: texture }, crop: { value: crop } },
    vertexShader: `
      varying vec2 fabricUv;
      varying vec3 fabricNormal;
      void main() {
        fabricUv = uv;
        fabricNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D photo;
      uniform vec2 crop;
      varying vec2 fabricUv;
      varying vec3 fabricNormal;
      void main() {
        vec3 normal = normalize(fabricNormal);
        vec3 color = texture2D(photo, (fabricUv - 0.5) * crop + 0.5).rgb;
        float light = clamp(1.0 + dot(normal.xy, vec2(-0.49, 0.54)) - 0.18 * (1.0 - normal.z), 0.58, 1.36);
        gl_FragColor = vec4(color * light, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const cloth = new three.Mesh(geometry, material);
  scene.add(cloth);

  const listeners = new AbortController();
  const options = { signal: listeners.signal, passive: true };
  const pointer = { x: 0, y: 0, dx: 0, dy: 0, strength: 0 };
  const gust = { phase: 0, strength: 0 };
  let isVisible = true;
  let frame = 0;
  let activity = 0;
  let lastTick = 0;
  let elapsed = 0;
  let lastPointer;
  let lastScroll = window.scrollY;
  const timeStep = 1000 / 60;

  canvas.className = "about-fabric-canvas";
  canvas.setAttribute("aria-hidden", "true");
  portrait.append(canvas);

  function draw() {
    for (let index = 0; index < positions.count; index++) positions.setZ(index, current[index]);
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    renderer.render(scene, camera);
  }

  function resize() {
    const { width, height } = portrait.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const photoAspect = image.naturalWidth / image.naturalHeight;
    crop.set(Math.min(1, aspect / photoAspect), Math.min(1, photoAspect / aspect));
    cloth.scale.x = aspect / panelAspect;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.setSize(width, height, false);
    draw();
  }

  function simulate() {
    gust.phase += .105 + Math.abs(gust.strength) * .04;
    gust.strength *= .91;
    pointer.strength *= .74;

    for (let row = 1; row < rows; row++) {
      const y = .5 - row / rows;
      const edgeY = Math.sin(Math.PI * row / rows);
      for (let column = 1; column < columns; column++) {
        const index = row * stride + column;
        const x = (column / columns - .5) * panelAspect;
        const center = current[index];
        const neighbors = current[index - 1] + current[index + 1] + current[index - stride] + current[index + stride];
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const envelope = edgeY * Math.sin(Math.PI * column / columns);
        const press = Math.exp(-(dx * dx + dy * dy) / .012);
        const tailX = dx + pointer.dx * .105;
        const tailY = dy + pointer.dy * .105;
        const release = Math.exp(-(tailX * tailX + tailY * tailY) / .021);
        const ripple = pointer.strength * (press - .62 * release) * .052;
        const wind = gust.strength * Math.sin(x * 12 + y * 9 - gust.phase) * .006;
        // Position and the previous step retain momentum. The mesh pulls neighboring points along.
        const next = center + (center - previous[index]) * .95 + (neighbors - center * 4) * .22
          - center * .014 + (ripple + wind) * envelope;
        previous[index] = next;
      }
    }
    [current, previous] = [previous, current];
  }

  function tick(now) {
    frame = 0;
    elapsed += Math.min(now - (lastTick || now - timeStep), timeStep * 3);
    lastTick = now;
    while (elapsed >= timeStep) {
      simulate();
      elapsed -= timeStep;
    }
    if (now - activity < 2700) {
      draw();
      frame = requestAnimationFrame(tick);
    } else {
      reset();
    }
  }

  function wake() {
    if (!isVisible || document.hidden) return;
    activity = performance.now();
    if (!frame) {
      lastTick = 0;
      elapsed = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    current.fill(0);
    previous.fill(0);
    pointer.strength = gust.strength = 0;
    lastPointer = undefined;
    draw();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(portrait);
  resize();
  portrait.classList.add("has-fabric");

  portrait.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" && !event.isPrimary) return;
    const bounds = portrait.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    const dx = lastPointer ? x - lastPointer.x : .06;
    const dy = lastPointer ? y - lastPointer.y : 0;
    lastPointer = { x, y };
    const speed = Math.hypot(dx, dy);
    if (speed < .002) return;
    pointer.x = (x - .5) * panelAspect;
    pointer.y = .5 - y;
    pointer.dx = dx / speed;
    pointer.dy = -dy / speed;
    pointer.strength = Math.max(pointer.strength, Math.min(.85, .24 + speed * 7));
    wake();
  }, options);
  for (const type of ["pointerleave", "pointercancel", "pointerup"]) {
    portrait.addEventListener(type, () => { lastPointer = undefined; }, options);
  }
  window.addEventListener("scroll", () => {
    const nextScroll = window.scrollY;
    const delta = nextScroll - lastScroll;
    lastScroll = nextScroll;
    if (!isVisible || document.hidden || Math.abs(delta) < 1) return;
    const impulse = Math.max(-.85, Math.min(.85, delta / 75));
    gust.strength = gust.strength * .45 + impulse * .55;
    wake();
  }, options);
  document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); }, options);
  canvas.addEventListener("webglcontextlost", onContextLost, { signal: listeners.signal });

  return {
    setVisible(value) {
      isVisible = value;
      lastScroll = window.scrollY;
      if (!value) reset();
    },
    dispose() {
      listeners.abort();
      resizeObserver.disconnect();
      cancelAnimationFrame(frame);
      portrait.classList.remove("has-fabric");
      canvas.remove();
      geometry.dispose();
      material.dispose();
      texture.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}
