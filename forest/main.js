"use strict";

ForestWalk.createRandom = function (seed) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // Keep the original angle multiplier to preserve the generated forest.
  const randomAngle = () => 6.283 * random();
  return { random, randomAngle };
};

(async () => {
  const canvas = document.getElementById("c");
  const warmupMs = 1_400;
  const benchmarkSeconds = 60;
  const benchmarking = location.hash === "#bench";
  const gpu = await ForestWalk.createGPU(canvas, benchmarking);

  // Materials and vegetation consume the same deterministic sequence.
  const rng = ForestWalk.createRandom(543);
  const materials = ForestWalk.createMaterials(gpu, rng);
  const terrain = ForestWalk.createTerrain(gpu);
  const vegetation = ForestWalk.createVegetation(gpu, terrain, rng);
  const benchmark = benchmarking ? ForestWalk.createBenchmark(gpu) : null;

  const audio = ForestWalk.createAudio(benchmarking);
  const camera = ForestWalk.createCamera(canvas, terrain, audio, benchmarking);
  const renderer = await ForestWalk.createRenderer(
    gpu,
    materials,
    terrain,
    vegetation,
    camera.cameraData.byteLength,
    benchmark,
  );

  const updateOverlay = benchmarking ? null : ForestWalk.createOverlay();
  let screenshotRequested = false;
  window.addEventListener("keydown", (event) => {
    if (event.code !== "KeyP" || !event.shiftKey || event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    screenshotRequested = true;
  });

  function saveScreenshot() {
    const timestamp = new Date().toISOString().replace(/:/g, "-");
    canvas.toBlob((blob) => {
      if (!blob) {
        console.error("Could not encode the screenshot.");
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `forest-walk-${timestamp}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, "image/png");
  }

  let previousTime = 0;
  let startTime = 0;
  requestAnimationFrame(function renderFrame(now) {
    if (!startTime) {
      startTime = now + warmupMs;
    }
    const elapsed = 0.001 * (now - startTime);
    const deltaTime = Math.min(0.05, 0.001 * (now - previousTime));
    if (benchmarking && elapsed >= benchmarkSeconds) return;

    camera.update(elapsed, deltaTime);
    updateOverlay?.(now);
    renderer.render(camera, elapsed, now - previousTime);
    // Capture before the browser presents and clears the WebGPU canvas.
    if (screenshotRequested) {
      screenshotRequested = false;
      saveScreenshot();
    }
    previousTime = now;
    requestAnimationFrame(renderFrame);
  });
})();
