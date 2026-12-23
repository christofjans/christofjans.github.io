"use strict";

// Delivery drones (drones.js) that hop between neighbouring rooftops, and one
// advertising blimp (blimp.js) on a slow loop above the towers. Like trains.js
// they use their own seeds, follow scene time and refill a small instance
// buffer each frame, so the main sequence, fixed views and benchmark stay
// reproducible. The renderer draws this buffer with a thinner haze (the
// `aerial` constant), so the lit blimp still shows through the distance fog.
/**
 * @param {City} city
 * @returns {VehicleBuffer}
 */
function createAircraft(city) {
  const roofs = findRooftops(city);
  const drones = createDrones(roofs),
    blimp = createBlimp(roofs);
  const capacity = drones.capacity + blimp.capacity;
  const data = new Float32Array(capacity * INSTANCE_FLOATS);

  // Fill the instance data for scene time `time`, skipping drones far from
  // the eye at (eyeX, eyeZ), and return the instance count.
  function update(time, eyeX, eyeZ) {
    const n = drones.write(data, 0, time, eyeX, eyeZ);
    return blimp.write(data, n, time) / INSTANCE_FLOATS;
  }

  return { data, capacity, update };
}

// Rooftops: the highest wide box of every tower, and the tallest point of its
// lot including spires. Plaza chunks stay low and are skipped.
function findRooftops({ data, chunks }) {
  const roofs = [];
  for (const chunk of chunks) {
    let top = 0, pad = 0, padAt = 0;
    for (let i = chunk.firstInstance; i < chunk.detailStart; i++) {
      const o = i * INSTANCE_FLOATS,
        y = data[o + Instance.Y] + data[o + Instance.HEIGHT] / 2;
      top = Math.max(top, y);
      if (Math.min(data[o + Instance.WIDTH], data[o + Instance.DEPTH]) > 3 && y > pad) {
        pad = y;
        padAt = o;
      }
    }
    if (pad - elevation(chunk.X, chunk.Z) < 30) continue;
    // Hover off-centre, clear of the spire, along the roof box's own axis.
    const reach = 0.3 * data[padAt + Instance.WIDTH];
    roofs.push({
      index: roofs.length, X: chunk.X, Z: chunk.Z, top,
      x: data[padAt + Instance.X] + data[padAt + Instance.COS] * reach,
      z: data[padAt + Instance.Z] - data[padAt + Instance.SIN] * reach,
      y: pad + 1.2,
    });
  }
  return roofs;
}

// Write a craft's parts at (x, y, z), turned to `heading` and sheared by
// `slope` along its forward axis, and animate them for scene time `time`.
// Part seeds step up from `seed`, so the blimp's screens (seeds below 0.4)
// change ads independently. Parcels draw only when `carry` is set. Returns the
// next float offset.
function writeCraft(target, n, list, x, y, z, heading, slope, seed, time, carry) {
  const c = Math.cos(heading), s = Math.sin(heading);
  for (let p = 0; p < list.length; p += PART_FLOATS) {
    const kind = list[p + 11];
    if (kind === PartKind.PACKAGE && !carry) continue;
    let turn = 0, gain = 1;
    if (kind === PartKind.ROTOR) turn = time * 47 + seed * 31 + p;
    else if (kind === PartKind.STROBE) {
      const beat = (time * 0.85 + seed * 7) % 1;
      gain = beat < 0.05 || (beat > 0.12 && beat < 0.16) ? 1 : 0.04;
    } else if (kind === PartKind.BEACON) gain = 0.15 + 0.85 * Math.max(0, Math.sin(time * 3.4 + seed * 9)) ** 6;
    n = writePart(target, n, list, p, x, y, z, c, s, slope, seed + p * 0.00016, gain, turn);
  }
  return n;
}
