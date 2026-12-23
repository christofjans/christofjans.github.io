"use strict";

async function initializeWebGPU(canvas, bench) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }),
    device = await adapter.requestDevice({ requiredFeatures: bench ? ["timestamp-query"] : [] }),
    context = canvas.getContext("webgpu"),
    canvasFormat = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  context.configure({ device, format: canvasFormat });
  device.onuncapturederror = (e) => (window.problem = e.error.message);
  return { device, context, canvasFormat };
}

async function start() {
  const canvas = document.getElementById("city");
  const bench = location.hash === "#bench";
  const gpu = await initializeWebGPU(canvas, bench);
  // Textures and geometry consume the same seeded sequence, in order.
  const random = createRandom(278);
  const atlas = createTextures(gpu.device, random);
  const city = createCity(random);
  const trains = createTrains();
  // Aircraft, rain and sound read rooftops, drip emitters and signs from the
  // city instances. Sound stays off during benchmarks.
  const aircraft = createAircraft(city);
  const rain = createRain(city);
  const audio = bench ? null : createAudio(city, trains);
  const benchmark = bench ? createBenchmark(gpu.device) : null;
  const renderer = await createRenderer(gpu, atlas, city, trains, aircraft, rain, benchmark);
  const camera = createCamera(canvas, city.obstacles, bench);
  const updateMap = createMinimap();
  const updateOverlay = bench ? null : createOverlay();
  const snapshot = bench ? null : createSnapshot(canvas);

  function frame(now) {
    const state = camera.update(now, benchmark?.flightTime(now));
    updateMap(state);
    updateOverlay?.(now);
    const done = renderer.render(state);
    snapshot?.();
    audio?.update(state);
    window.ready = true;
    if (done) benchmark.report().catch(showError);
    else requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function showError(e) {
  window.problem = String(e) + e.stack;
  document.body.textContent = window.problem;
}

start().catch(showError);
