"use strict";

/**
 * @typedef {Object} VehicleBuffer
 * @property {Float32Array} data Reused instance storage for the current frame.
 * @property {number} capacity Maximum number of instances, measured in vehicle parts.
 * @property {(...args: number[]) => number} update Takes scene seconds and, for aircraft,
 *   eye X and Z. Returns the number of instances to draw.
 */

// Data layouts and materials shared by city.js, the vehicles, renderer.js and
// shaders.js.

// Textured materials start at the first ID of each VARIANTS-wide group.
const FIRST_TEXTURE = 10;
const Material = Object.freeze({
  SOLID: 0,
  WINDOWS: 1,
  NEON: 2,
  GRILLE: 3,
  TRAIN_WINDOW: 4,
  TRAIN_BODY: 5,
  BLIMP: 6,
  VERTICAL_SIGN: FIRST_TEXTURE + Atlas.VERTICAL_SIGN,
  BANNER: FIRST_TEXTURE + Atlas.BANNER,
  POSTER: FIRST_TEXTURE + Atlas.POSTER,
  STOREFRONT: FIRST_TEXTURE + Atlas.STOREFRONT,
  FOREST: FIRST_TEXTURE + Atlas.FOREST,
  HOLOGRAM: FIRST_TEXTURE + Atlas.FOREST + 1,
});

// Each box instance is drawn as BOX_VERTICES vertices from INSTANCE_FLOATS
// floats. Keep the attributes in sync with the `vert` entry point.
const BOX_VERTICES = 36,
  INSTANCE_FLOATS = 15;
const instanceAttributes = [
  { shaderLocation: 0, offset: 0, format: "float32x4" }, // position, material
  { shaderLocation: 1, offset: 16, format: "float32x4" }, // size, slope
  { shaderLocation: 2, offset: 32, format: "float32x4" }, // color, tint
  { shaderLocation: 3, offset: 48, format: "float32x3" }, // rotation cosine, sine, taper
];
// Float offset of each field within an instance, in attribute order.
const Instance = Object.freeze({
  X: 0, Y: 1, Z: 2, MATERIAL: 3,
  WIDTH: 4, HEIGHT: 5, DEPTH: 6, SLOPE: 7,
  R: 8, G: 9, B: 10, TINT: 11,
  COS: 12, SIN: 13, TAPER: 14,
});

// Call visit(offset) with the float offset of every instance in the first
// `floatCount` floats of `data`, in buffer order.
function forEachInstance(data, floatCount, visit) {
  for (let offset = 0; offset < floatCount; offset += INSTANCE_FLOATS) visit(offset);
}

// Write one box instance at float `offset` in `target` and return the offset
// of the next one. The argument order follows the attribute layout above.
function writeInstance(target, offset, x, y, z, material, width, height, depth, slope, r, g, b, tint, cosAngle, sinAngle, taper) {
  target[offset] = x;
  target[offset + 1] = y;
  target[offset + 2] = z;
  target[offset + 3] = material;
  target[offset + 4] = width;
  target[offset + 5] = height;
  target[offset + 6] = depth;
  target[offset + 7] = slope;
  target[offset + 8] = r;
  target[offset + 9] = g;
  target[offset + 10] = b;
  target[offset + 11] = tint;
  target[offset + 12] = cosAngle;
  target[offset + 13] = sinAngle;
  target[offset + 14] = taper;
  return offset + INSTANCE_FLOATS;
}

// Vehicle parts. Trains and aircraft describe each box once, in the vehicle's
// frame, and write it into a per-frame instance buffer with writePart(). Each
// part is PART_FLOATS floats: u along the box's width axis, y up, w along its
// depth axis, then width, height, depth, color, material, angle, kind and
// taper. A nonzero angle turns the part further about y. Kind selects the
// per-frame behaviour in aircraft.js.
const PART_FLOATS = 13;
const PartKind = Object.freeze({ STATIC: 0, STROBE: 1, PACKAGE: 2, ROTOR: 3, BEACON: 4 });

// Collect the parts that build(add) adds into a Float32Array.
function partList(build) {
  const list = [];
  build((u, y, w, width, height, depth, color, material = Material.TRAIN_BODY, angle = 0, kind = PartKind.STATIC, taper = 1) =>
    list.push(u, y, w, width, height, depth, ...color, material, angle, kind, taper));
  return new Float32Array(list);
}

// Write the part at float `p` of `list` and return the next instance offset.
// The vehicle frame sits at (x, y, z), turned by (cosAngle, sinAngle) as the
// `vert` shader turns a box and sheared by `slope` along w. `turn` adds to the
// part's own angle, and a turned part drops the slope. `gain` scales its color.
function writePart(target, offset, list, p, x, y, z, cosAngle, sinAngle, slope, tint, gain = 1, turn = 0) {
  const u = list[p], w = list[p + 2], angle = list[p + 10] + turn;
  const c = angle ? cosAngle * Math.cos(angle) - sinAngle * Math.sin(angle) : cosAngle,
    s = angle ? sinAngle * Math.cos(angle) + cosAngle * Math.sin(angle) : sinAngle;
  return writeInstance(target, offset, x + cosAngle * u + sinAngle * w, y + list[p + 1] + slope * w, z - sinAngle * u + cosAngle * w,
    list[p + 9], list[p + 3], list[p + 4], list[p + 5], angle ? 0 : slope,
    list[p + 6] * gain, list[p + 7] * gain, list[p + 8] * gain, tint, c, s, list[p + 12]);
}

// Searchlights: origin and angular rate, then color and phase. A negative
// rate marks a projector ray, whose second vector holds its displacement.
// Beams reuse the first two instance attributes.
const BEAM_FLOATS = 8;

// Collision boxes: centre x and z, half extents grown by the player radius,
// then rotation cosine and sine.
const OBSTACLE_FLOATS = 6;

const palette = Object.freeze({
  cyan: [0.018, 1, 1.55],
  pink: [1.65, 0.009, 0.31],
  gold: [1.55, 0.37, 0.055],
  ice: [0.58, 1, 1.3],
  lime: [0.45, 1.25, 0.02],
  red: [1.7, 0.045, 0.024],
  violet: [0.41, 0.09, 1.55],
  steel: [0.21, 0.29, 0.38],
  rust: [0.57, 0.29, 0.19],
  wall: [0.34, 0.4, 0.49],
});
// Cyan and pink appear twice, which doubles their weight.
const accentColors = ["cyan", "pink", "gold", "ice", "lime", "red", "violet", "cyan", "pink"].map((name) => palette[name]);

// Both helpers consume exactly one value from the given sequence.
const randomAccent = (source) => accentColors[Math.floor(source() * accentColors.length)];
const randomVariant = (material, source) => material + Math.floor(source() * VARIANTS);
