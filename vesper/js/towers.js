"use strict";

const Shape = Object.freeze({ CLASSIC: 0, SETBACK: 1, FRUSTUM: 2, CROWN: 3, PYRAMID: 4 });

// Upper tower variants. They use their own sequence, `random`, so signs,
// colors and window seeds from the main sequence keep their values. Every
// variant keeps the full shaft up to shapeBase, which leaves street level and
// the facade posters unchanged. Coordinates are lot coordinates for `box`.
function createTowerShapes(box) {
  const { steel, rust, wall, red } = palette;
  const random = createRandom(7211).rand;
  const shapeBase = 35;

  function chooseShape(top) {
    const r = random();
    if (r < 0.25) return Shape.CLASSIC;
    // Short towers have no room above the base, so they get a roof instead.
    if (top < 55) return Shape.CROWN;
    if (r < 0.5) return Shape.SETBACK;
    if (r < 0.65) return Shape.FRUSTUM;
    if (r < 0.85) return Shape.CROWN;
    return Shape.PYRAMID;
  }
  // Keep sloped faces steep enough to shade as walls (normal.y below 0.5).
  function steepTaper(taper, width, depth, height) {
    return Math.max(taper, 1 - (0.55 * height) / (0.5 * Math.max(width, depth)));
  }
  function tier(x, z, bottom, top, width, depth, taper = 1, color = wall) {
    taper = steepTaper(taper, width, depth, top - bottom);
    box(x, (bottom + top) / 2, z, width, top - bottom, depth, color, Material.WINDOWS, 0, taper);
    return taper;
  }
  // A roof slab with a neon trim marks each step back.
  function setback(x, z, y, width, depth, accent) {
    box(x, y + 0.3, z, width + 0.8, 0.6, depth + 0.8, steel);
    box(x, y - 0.1, z, width + 1, 0.14, depth + 1, accent, Material.NEON);
  }
  function spire(x, z, y, length = 12) {
    box(x, y + length / 2, z, 0.23, length, 0.23);
    box(x, y + length, z, 0.25, 0.4, 0.25, red, Material.NEON);
  }
  // The full-width shaft with its core, columns, ledges and banners.
  function shaft(x, z, top, width, accent) {
    const height = top - 7;
    tier(x, z, 7, top, width, 26);
    box(x, height * 0.42 + 7, z, 29, height * 0.84, 13, rust, Material.WINDOWS);
    for (const a of [-1, 1]) {
      box(x + a * (width * 0.5 - 0.33), height * 0.5 + 7, z + 13, 0.7, height, 0.7);
      box(x + a * (width * 0.5 - 0.33), height * 0.8 + 7, z + 13.4, 0.14, height * 0.4, 0.1, accent, Material.NEON);
      box(x, top - 3, z + a * 13.14, width * 0.76, 3, 0.24, accent, randomVariant(Material.BANNER, random));
    }
    for (let j = 19; j < top - 4; j += 14) box(x, j, z, width + 0.6, 0.57, 26.8);
  }

  function buildSetback(x, z, top, width, accent) {
    const tiers = top > 110 ? 3 : 2,
      first = shapeBase + (top - shapeBase) * (tiers === 3 ? 0.4 : 0.55);
    shaft(x, z, first, width, accent);
    let bottom = first, w = width, d = 26;
    for (let i = 1; i <= tiers; i++) {
      setback(x, z, bottom, w, d, accent);
      w *= 0.72;
      d *= 0.7;
      const next = first + ((top - first) * i) / tiers;
      tier(x, z, bottom, next, w, d);
      bottom = next;
    }
    box(x, top + 1, z, w * 0.7, 2, d * 0.7, steel, Material.WINDOWS);
    spire(x, z, top + 2);
    return { roof: top + 2, solidHeight: first };
  }
  function buildFrustum(x, z, top, width, accent) {
    shaft(x, z, shapeBase, width, accent);
    const taper = tier(x, z, shapeBase, top, width, 26, 0.45 + random() * 0.25);
    setback(x, z, shapeBase, width, 26, accent);
    box(x, top + 1, z, width * taper * 0.8, 2, 26 * taper * 0.8, steel, Material.WINDOWS);
    spire(x, z, top + 2);
    return { roof: top + 2, solidHeight: shapeBase };
  }
  function buildCrown(x, z, top, width, accent) {
    // A full pyramid needs enough height to keep its faces steep.
    const pointed = random() < 0.5,
      w = width + 1,
      d = 27,
      rise = pointed ? 0.95 * Math.max(w, d) : Math.min(30, Math.max(12, 0.25 * (top - 7)));
    // Short towers get the crown on top, taller ones give up part of the shaft.
    const eaves = top - rise >= shapeBase + 10 ? top - rise : top;
    shaft(x, z, eaves, width, accent);
    setback(x, z, eaves, width, 26, accent);
    const color = random() < 0.5 ? steel : rust;
    const taper = tier(x, z, eaves + 0.6, eaves + 0.6 + rise, w, d, pointed ? 0 : 0.35, color);
    const peak = eaves + 0.6 + rise;
    if (taper > 0.05) box(x, peak + 0.5, z, w * taper, 1, d * taper, steel);
    spire(x, z, peak + (taper > 0.05 ? 1 : 0), pointed ? 16 : 10);
    return { roof: peak + 1, solidHeight: eaves, spread: pointed ? 0 : 2 };
  }
  // A plain pyramid on short towers, a stepped one on tall towers.
  function buildPyramid(x, z, top, width, accent) {
    shaft(x, z, shapeBase, width, accent);
    setback(x, z, shapeBase, width, 26, accent);
    if (top - shapeBase < 45) {
      const peak = shapeBase + 0.6 + Math.max(top - shapeBase, 0.95 * Math.max(width, 26));
      tier(x, z, shapeBase + 0.6, peak, width, 26, 0, steel);
      spire(x, z, peak, 14);
      return { roof: peak, solidHeight: shapeBase, spread: 0 };
    }
    const steps = 5,
      step = (top - shapeBase) / steps;
    let bottom = shapeBase + 0.6, w = width, d = 26;
    for (let i = 0; i < steps; i++) {
      const taper = tier(x, z, bottom, bottom + step, w, d, 0.9);
      bottom += step;
      setback(x, z, bottom, w * taper, d * taper, accent);
      w *= 0.8;
      d *= 0.8;
    }
    const rise = 0.95 * Math.max(w, d);
    tier(x, z, bottom + 0.6, bottom + 0.6 + rise, w, d, 0, steel);
    spire(x, z, bottom + 0.6 + rise, 14);
    return { roof: bottom + 0.6 + rise, solidHeight: shapeBase, spread: 0 };
  }

  const builders = {
    [Shape.SETBACK]: buildSetback,
    [Shape.FRUSTUM]: buildFrustum,
    [Shape.CROWN]: buildCrown,
    [Shape.PYRAMID]: buildPyramid,
  };
  // Build one variant above the podium. Returns the roof height for lights,
  // the height up to which the full shaft stands (for skybridges) and,
  // optionally, the roof light spread.
  function buildShape(shape, x, z, top, width, accent) {
    return builders[shape](x, z, top, width, accent);
  }

  return { random, chooseShape, buildShape };
}
