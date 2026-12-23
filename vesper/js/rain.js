"use strict";

// Rain. Streaks need no buffer: the `rain` vertex shader places RAIN_STREAKS
// drops from their instance index and scene time in a box that follows the
// eye. Drips fall from the underside of street-level neon. Their emitters are
// read from the city instances, and their spacing comes from a fixed seed, so
// the main sequence is untouched.
const RAIN_STREAKS = 24000;

// Each drip emitter: origin x, y, z and fall height, then neon color and a seed.
const DRIP_FLOATS = 8;

function createRain({ data, instanceFloatCount }) {
  const { rand } = createRandom(7321);
  const drips = [];
  forEachInstance(data, instanceFloatCount, (i) => {
    if (data[i + Instance.MATERIAL] !== Material.NEON) return;
    const [x, y, z, , width, height, depth, slope, r, g, b, , cosAngle, sinAngle] = data.subarray(i, i + INSTANCE_FLOATS);
    const length = Math.max(width, depth);
    const bottom = y - height / 2,
      fall = bottom - elevation(x, z);
    // Tubes and edges hanging between knee height and the lower rail decks.
    if (length < 1 || fall < 1.5 || fall > 14) return;
    const alongX = width >= depth;
    for (let n = Math.max(1, Math.round((length / 1.4) * rand())); n > 0; n--) {
      const d = (rand() - 0.5) * (length - 0.2);
      // Rotate the local offset as the `vert` shader does.
      const u = alongX ? d : 0,
        v = alongX ? 0 : d;
      const dx = cosAngle * u + sinAngle * v,
        dz = -sinAngle * u + cosAngle * v,
        dy = slope * v;
      drips.push(x + dx, bottom + dy, z + dz, bottom + dy - elevation(x + dx, z + dz), r, g, b, rand());
    }
  });
  return { drips: new Float32Array(drips) };
}
