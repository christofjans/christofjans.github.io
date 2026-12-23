"use strict";

// World-space waves [height, x frequency, z frequency], anchored at (0, START_Z).
// shaders.js emits the same sum as WGSL.
const terrainWaves = [[2.625, .005, .013], [1.875, .015, -.004]];
function elevation(x, z) {
  let y = 0;
  for (const [height, kx, kz] of terrainWaves) y += height * Math.sin(kx * x + kz * (z - START_Z));
  return y;
}
