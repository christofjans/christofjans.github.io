"use strict";

// One advertising blimp whose side screens cycle poster ads. It follows a
// fixed loop over the avenue and climbs over any tall lot near its path,
// using the rooftops from findRooftops() in aircraft.js. It draws nothing from
// a random sequence.
// The last aircraft instance supplies the transform for a surface of revolution.
const BLIMP_RINGS = 80, BLIMP_SIDES = 64;
function createBlimp(roofs) {
  const { cyan, red } = palette;
  const TAU = 2 * Math.PI;
  const LENGTH = 72, RADIUS = 9.5, SPEED = 5;
  const hull = [0.82, 0.86, 0.95], trim = [0.3, 0.32, 0.36], dark = [0.06, 0.065, 0.075];
  const parts = partList((add) => {
    // Gondola with a lit window band and a blinking beacon.
    add(0, -RADIUS - 1, 3, 3.4, 2.4, 12, trim);
    add(0, -RADIUS - 2.3, 3, 2.6, 0.3, 10.5, dark);
    for (const s of [-1, 1]) add(s * 1.71, -RADIUS - 0.9, 3, 0.04, 0.8, 10.5, [0.9, 0.7, 0.48], Material.TRAIN_WINDOW);
    add(0, -RADIUS - 0.75, 9.02, 2.6, 0.7, 0.04, [0.9, 0.7, 0.48], Material.TRAIN_WINDOW);
    add(0, -RADIUS - 2.55, -1.5, 0.35, 0.3, 0.35, red, Material.NEON, 0, PartKind.BEACON);
    // Cruciform tail fins.
    const finW = -LENGTH / 2 + 6, finR = 3;
    add(0, finR + 2.6, finW - 1, 0.4, 9.2, 10, hull, Material.TRAIN_BODY, 0, PartKind.STATIC, 0.45);
    add(0, -finR - 1.6, finW - 1, 0.4, 7.2, 7, hull, Material.TRAIN_BODY, 0, PartKind.STATIC, 1.5);
    for (const s of [-1, 1]) {
      add(s * (finR + 2.6), 0, finW - 1, 9.2, 0.4, 9, hull);
      add(s * (finR + 7.2), 0, finW - 1, 0.1, 0.12, 9, cyan, Material.NEON);
    }
    add(0, finR + 7.2, finW - 1, 0.12, 0.1, 4.5, cyan, Material.NEON);
    // Running lights: port red, starboard green, white tail and top strobes.
    add(-finR - 7.2, 0, finW - 4, 0.3, 0.3, 0.3, red, Material.NEON);
    add(finR + 7.2, 0, finW - 4, 0.3, 0.3, 0.3, [0.1, 1.5, 0.35], Material.NEON);
    add(0, 0, -LENGTH / 2 - 0.2, 0.4, 0.4, 0.4, [3, 3, 3], Material.NEON, 0, PartKind.STROBE);
    add(0, RADIUS + 0.15, 4, 0.4, 0.3, 0.4, [3, 3, 3], Material.NEON, 0, PartKind.STROBE);
    add(0, 0, LENGTH / 2 + 0.05, 1.1, 1.1, 0.2, trim);
    add(0, 0, 0, 2 * RADIUS, 2 * RADIUS, LENGTH, hull, Material.BLIMP);
  });

  // The loop is an ellipse in grid coordinates over the avenue. The blimp
  // keeps above every lot near its path and climbs no steeper than 15%.
  const route = (() => {
    const centre = [25, 100], radii = [120, 160], tilt = 1.2;
    const samples = 900, points = new Float64Array(samples * 3);
    for (let i = 0; i < samples; i++) {
      const t = (TAU * i) / samples, a = radii[0] * Math.cos(t), b = radii[1] * Math.sin(t);
      const [x, z] = layout.world(centre[0] + a * Math.cos(tilt) - b * Math.sin(tilt), centre[1] + a * Math.sin(tilt) + b * Math.cos(tilt));
      points[3 * i] = x;
      points[3 * i + 2] = z;
    }
    let length = 0;
    for (let i = 0; i < samples; i++) {
      const j = (i + 1) % samples;
      length += Math.hypot(points[3 * j] - points[3 * i], points[3 * j + 2] - points[3 * i + 2]);
    }
    const need = new Float64Array(samples);
    for (let i = 0; i < samples; i++)
      for (const r of roofs)
        if (Math.hypot(r.X - points[3 * i], r.Z - points[3 * i + 2]) < 42) need[i] = Math.max(need[i], r.top + RADIUS + 6);
    // Rise ahead of each tall lot along cones, then round off their corners
    // with two box blurs about 60 m wide. The 6 m margin in `need` covers the
    // little that blurring takes off a peak.
    const spacing = length / samples, heights = new Float64Array(samples);
    for (let i = 0; i < samples; i++) {
      let y = 110;
      for (let j = 0; j < samples; j++) {
        const gap = Math.abs(i - j);
        y = Math.max(y, need[j] - 0.15 * spacing * Math.min(gap, samples - gap));
      }
      heights[i] = y;
    }
    const half = Math.round(30 / spacing);
    for (let pass = 0; pass < 2; pass++) {
      const source = heights.slice();
      for (let i = 0; i < samples; i++) {
        let sum = 0;
        for (let k = -half; k <= half; k++) sum += source[(i + k + samples) % samples];
        heights[i] = sum / (2 * half + 1);
      }
    }
    for (let i = 0; i < samples; i++) points[3 * i + 1] = heights[i];
    return { points, samples, length, spacing };
  })();

  // Position, heading and climb slope at distance s along the loop.
  const pose = { x: 0, y: 0, z: 0, heading: 0, slope: 0 };
  function sample(s) {
    const { points, samples, spacing, length } = route;
    const f = ((((s % length) + length) % length) / spacing) % samples,
      i = Math.floor(f), j = (i + 1) % samples, a = f - i;
    const lerp = (n) => points[3 * i + n] + (points[3 * j + n] - points[3 * i + n]) * a;
    pose.x = lerp(0);
    pose.y = lerp(1);
    pose.z = lerp(2);
    // Heading and slope from a chord a few samples long, which keeps both steady.
    const ahead = (i + 6) % samples, behind = (i - 6 + samples) % samples;
    const dx = points[3 * ahead] - points[3 * behind], dz = points[3 * ahead + 2] - points[3 * behind + 2];
    pose.heading = Math.atan2(dx, dz);
    pose.slope = (points[3 * ahead + 1] - points[3 * behind + 1]) / Math.hypot(dx, dz);
  }

  // Write the blimp for scene time `time` at float offset `n` and return the
  // next offset.
  function write(target, n, time) {
    // At three seconds, the time of `pose`, the blimp crosses ahead of the
    // starting view. It then swings back over the benchmark avenue.
    sample(SPEED * time + 955);
    const sway = 0.04 * Math.sin(time * 0.21);
    return writeCraft(target, n, parts, pose.x, pose.y + 0.6 * Math.sin(time * 0.33), pose.z, pose.heading + sway, pose.slope, 0.05, time, false);
  }

  return { capacity: parts.length / PART_FLOATS, write };
}
