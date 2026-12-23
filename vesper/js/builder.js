"use strict";

// One builder owns the packed geometry and collision boxes for a city.
function createCityBuilder(rand) {
  const { steel } = palette;
  const data = new Float32Array(INSTANCE_FLOATS * 400000),
    obstacleData = [];
  let instanceFloatCount = 0;
  const instanceCount = () => instanceFloatCount / INSTANCE_FLOATS;

  // Builder state, changed only through withState:
  // - omit skips the geometry of open lots (park and plazas).
  // - hidden skips tower parts that a shape variant replaces.
  // - tintSource supplies the tint of each box.
  // - infrastructure keeps decks level instead of fitting them to the ground.
  const state = { omit: false, hidden: false, tintSource: rand, infrastructure: false };
  function withState(changes, build) {
    const saved = { ...state };
    Object.assign(state, changes);
    try {
      return build();
    } finally {
      Object.assign(state, saved);
    }
  }

  // Each rigid assembly uses one local frame, including its collision boxes.
  let frame;
  function useFrame(building) {
    frame = building;
  }
  function place(x, z, angle, scale = 1) {
    const [X, Z] = layout.world(x, z);
    frame = { x, z, X, Z, cosAngle: Math.cos(angle), sinAngle: Math.sin(angle), scale };
  }
  // Add a box given in the current frame's lot coordinates.
  function box(x, y, z, width, height, depth, color, material, slope, taper) {
    const { X, Z, cosAngle, sinAngle, scale } = frame;
    const u = (x - frame.x) * scale,
      v = (z - frame.z) * scale;
    const worldX = X + cosAngle * u + sinAngle * v;
    const worldZ = Z - sinAngle * u + cosAngle * v;
    // Keep decks level and fit their piers to the ground. Rigid buildings
    // share a datum, while small street fixtures follow their own footprint.
    const ground = elevation(worldX, worldZ);
    const base = state.infrastructure ? 0 : y <= 2.1 ? ground : elevation(X, Z);
    if (y - height / 2 <= .02) {
      const extension = base - ground + .025 * Math.hypot(width, depth) + .02;
      height += extension;
      y -= extension / 2;
    }
    emit(worldX, y + base, worldZ, width * scale, height, depth * scale, color, material, slope, cosAngle, sinAngle, taper);
  }
  // Add a box given in world coordinates.
  function emit(x, y, z, width, height, depth, color = steel, material = Material.SOLID, slope = 0, cosAngle, sinAngle, taper = 1) {
    const tint = state.tintSource();
    if (state.omit || state.hidden) return;
    instanceFloatCount = writeInstance(data, instanceFloatCount, x, y, z, material, width, height, depth, slope,
      color[0], color[1], color[2], tint, cosAngle, sinAngle, taper);
    registerObstacle(x, y - elevation(x, z), z, width, height, depth, cosAngle, sinAngle);
  }

  // Follows OBSTACLE_FLOATS in instances.js.
  function registerObstacle(x, y, z, width, height, depth, cosAngle, sinAngle) {
    if (y - height / 2 >= 1.9 || y + height / 2 <= 0.28) return;
    const playerRadius = 0.27;
    obstacleData.push(x, z, width * 0.5 + playerRadius, depth * 0.5 + playerRadius, cosAngle, sinAngle);
  }

  // Join spans at mapped endpoints, following the road tangent.
  function span(x, y, z, width, height, depth, color, material) {
    const horizontal = width > depth,
      length = horizontal ? width : depth,
      count = Math.ceil(length / 4);
    const point = (d) => layout.world(x + (horizontal ? d : 0), z + (horizontal ? 0 : d));
    let [a, b] = point(-length / 2);
    for (let i = 1; i <= count; i++) {
      const [d, e] = point(length * (i / count - 0.5));
      const len = Math.hypot(d - a, e - b),
        size = len + Math.min(0.15, Math.min(width, depth) * 0.04);
      emit(
        (a + d) / 2,
        y,
        (b + e) / 2,
        horizontal ? size : width,
        height,
        horizontal ? depth : size,
        color,
        material,
        0,
        (horizontal ? d - a : e - b) / len,
        (horizontal ? b - e : d - a) / len,
      );
      a = d;
      b = e;
    }
  }

  function finish() {
    if (instanceFloatCount > data.length) throw Error("capacity " + instanceFloatCount);
    return { data, instanceFloatCount, obstacles: new Float32Array(obstacleData) };
  }

  return { withState, useFrame, place, box, emit, span, instanceCount, finish };
}
