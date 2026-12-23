"use strict";

ForestWalk.createOverlay = function () {
  const panel = document.getElementById("stats");
  const fps = document.getElementById("fps");
  const frameTime = document.getElementById("frame-time");
  const trace = document.getElementById("trace");
  const times = [];
  let lastUpdate = 0;

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyO" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      panel.hidden = !panel.hidden;
      reset();
    }
  });
  document.addEventListener("visibilitychange", reset);

  function reset() {
    times.length = 0;
    fps.textContent = "— FPS";
    frameTime.textContent = "— ms";
    trace.setAttribute("points", "");
  }

  return function updateOverlay(now) {
    if (panel.hidden || document.hidden) return;
    times.push(now);
    if (times.length === 1) lastUpdate = now;
    if (now - lastUpdate < 250) return;
    lastUpdate = now;

    // Keep one timestamp before each window to measure the first interval.
    while (times[1] <= now - 5000) times.shift();
    let first = times.length - 2;
    while (first > 0 && times[first] > now - 500) first--;
    const mean = (now - times[first]) / (times.length - 1 - first);
    fps.textContent = Math.round(1000 / mean) + " FPS";
    frameTime.textContent = mean.toFixed(1) + " ms";

    // Five seconds across, 50 ms high. Keep spikes inside the plot.
    let points = "";
    for (let i = 1; i < times.length; i++) {
      const x = 200 - (now - times[i]) / 25;
      const ms = times[i] - times[i - 1];
      points += x + "," + (51 - Math.min(ms, 50)) + " ";
    }
    trace.setAttribute("points", points);
  };
};
