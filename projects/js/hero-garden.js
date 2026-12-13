// Loops the hero-panel garden illustration: a 72-frame PNG sequence (transparent,
// 2940 x 1912) exported from After Effects, played at 24fps (3s) then held for a
// 2s pause before replaying from the first frame.
//
// Only a small rolling window of frames around the current playback position is ever decoded at
// once (same approach as the scroll-driven ribbon sequences) -- keeping all 72 resized bitmaps
// resident for as long as the page is open was a major memory cost on top of everything else this
// image-heavy page loads, enough on its own to crash the tab on lower-memory phones.
const panel = document.querySelector('.hero-panel');
const canvas = document.getElementById('heroGardenCanvas');
const introLin = document.querySelector('.intro-lin');

if (panel && canvas) {
  const ctx = canvas.getContext('2d');

  const FRAME_COUNT = 72;
  const FPS = 24;
  const PAUSE_SECONDS = 2;
  const CYCLE_SECONDS = FRAME_COUNT / FPS + PAUSE_SECONDS;
  const FRAME_W = 2940;
  const FRAME_H = 1912;
  // Lowest visible pixel row across every frame (fence/leaves sit here; only the
  // tulip heads sway above it) -- used to line the artwork up with the text.
  const CONTENT_BOTTOM_FRAC = 1675 / FRAME_H;

  const WINDOW_AHEAD = 10;   // frames kept decoded ahead of playback (loops back to 0 past the end)
  const MAX_IN_FLIGHT = 3;   // decodes running at once

  const frameUrl = (i) => `/projects/assets/home/garden/garden-${String(i).padStart(3, '0')}.png`;
  const loadImage = (url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });

  let visible = false;
  let raf = null;
  let generation = 0;   // bumped on relayout, so frames decoded at the old size get dropped
  let drawScale = 1, drawOffsetX = 0, drawOffsetY = 0;
  let wanted = 0;
  let shown = -1;
  let inFlight = 0;

  const bitmaps = new Map();   // frame index -> decoded bitmap, only for the current window
  const pending = new Set();

  function layout() {
    const cssWidth = canvas.clientWidth || panel.clientWidth;
    const cssHeight = canvas.clientHeight || panel.clientHeight;
    // The panel is fit by height, so cap the backing resolution against the
    // frames' native height -- going higher would just upscale and blur them.
    const dpr = Math.min(window.devicePixelRatio || 1, FRAME_H / Math.max(cssHeight, 1));
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);

    drawScale = Math.min(canvas.width / FRAME_W, canvas.height / FRAME_H);
    drawOffsetX = (canvas.width - FRAME_W * drawScale) / 2;
    drawOffsetY = (canvas.height - FRAME_H * drawScale) / 2;

    if (introLin) {
      const linBottom = introLin.getBoundingClientRect().bottom;
      const canvasRect = canvas.getBoundingClientRect();
      const backingPerCssPx = canvasRect.height ? canvas.height / canvasRect.height : 1;
      const targetBottom = (linBottom - canvasRect.top) * backingPerCssPx;
      drawOffsetY = targetBottom - FRAME_H * drawScale * CONTENT_BOTTOM_FRAC;
    }
  }

  // the frame indices worth keeping decoded right now, forward from `wanted`, wrapping past the end
  function inWindow(i) {
    const delta = ((i - wanted) % FRAME_COUNT + FRAME_COUNT) % FRAME_COUNT;
    return delta <= WINDOW_AHEAD;
  }

  const release = (bitmap) => { if (bitmap && bitmap.close) bitmap.close(); };

  async function decode(i, run) {
    let img;
    try {
      img = await loadImage(frameUrl(i));
    } catch (err) {
      return null;
    }
    if (run !== generation) return null;
    try {
      return await createImageBitmap(img, {
        resizeWidth: Math.round(FRAME_W * drawScale),
        resizeHeight: Math.round(FRAME_H * drawScale),
        resizeQuality: 'high',
      });
    } catch (err) {
      return img;
    }
  }

  function nextNeeded() {
    for (let d = 0; d <= WINDOW_AHEAD; d++) {
      const i = (wanted + d) % FRAME_COUNT;
      if (!bitmaps.has(i) && !pending.has(i)) return i;
    }
    return -1;
  }

  function pump() {
    const run = generation;
    while (inFlight < MAX_IN_FLIGHT) {
      const i = nextNeeded();
      if (i < 0) return;
      pending.add(i);
      inFlight++;
      decode(i, run).then((bitmap) => {
        if (run !== generation) { release(bitmap); return; }
        inFlight--;
        pending.delete(i);
        if (inWindow(i)) {
          bitmaps.set(i, bitmap);
          draw();
        } else {
          release(bitmap);
        }
        pump();
      });
    }
  }

  function refreshWindow() {
    bitmaps.forEach((bitmap, i) => {
      if (!inWindow(i)) { release(bitmap); bitmaps.delete(i); }
    });
    pump();
  }

  // the closest decoded frame to the one wanted, so a straggler never stalls the picture
  function nearestReady() {
    for (let d = 0; d <= WINDOW_AHEAD; d++) {
      const i = (wanted + d) % FRAME_COUNT;
      if (bitmaps.has(i)) return i;
    }
    return -1;
  }

  function draw() {
    const index = nearestReady();
    if (index < 0 || index === shown) return;
    shown = index;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmaps.get(index), drawOffsetX, drawOffsetY, FRAME_W * drawScale, FRAME_H * drawScale);
  }

  function start() {
    if (raf) return;
    const t0 = performance.now();
    const step = (now) => {
      const t = ((now - t0) / 1000) % CYCLE_SECONDS;
      const index = Math.min(Math.floor(t * FPS), FRAME_COUNT - 1);
      if (index !== wanted) {
        wanted = index;
        refreshWindow();
      }
      draw();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
  }, { threshold: 0 }).observe(panel);

  function relayout() {
    generation++;
    bitmaps.forEach(release);
    bitmaps.clear();
    pending.clear();
    inFlight = 0;
    shown = -1;
    layout();
    refreshWindow();
    draw();
  }

  relayout();

  // 'pagescale' (dispatched by scale.js only when the page's width-derived scale actually changes)
  // rather than raw 'resize' -- which also fires, without anything here actually changing, on a
  // phone's address bar showing or hiding during ordinary scrolling.
  let resizeTimer = null;
  window.addEventListener('pagescale', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayout, 250);
  });
}
