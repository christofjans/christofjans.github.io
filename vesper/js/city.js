"use strict";

/**
 * @typedef {Object} CityChunk
 * @property {number} X World-space centre along X.
 * @property {number} Z World-space centre along Z.
 * @property {number} firstInstance Inclusive start in the city instance buffer.
 * @property {number} detailStart First instance skipped at long range.
 * @property {number} endInstance Exclusive end at full detail.
 */

/**
 * @typedef {Object} City
 * @property {Float32Array} data Preallocated storage in the Instance layout.
 * @property {number} instanceFloatCount Used floats, including tracks.
 * @property {CityChunk[]} chunks Lot ranges in draw order.
 * @property {number} trackStart First track instance after all lot ranges.
 * @property {Float32Array} obstacles Collision boxes in OBSTACLE_FLOATS records.
 * @property {Float32Array} beams Searchlights and projector rays.
 */

/**
 * @typedef {Object} Building
 * @property {number} x Grid centre before street curvature.
 * @property {number} z Grid centre before street curvature.
 * @property {number} X World-space centre.
 * @property {number} Z World-space centre.
 * @property {number} cosAngle Cosine of the fitted lot rotation.
 * @property {number} sinAngle Sine of the fitted lot rotation.
 * @property {number} scale Horizontal fit within the sidewalk setback.
 * @property {boolean} open True for park and plaza lots.
 * @property {number} [width] Shaft width, available after tower generation.
 * @property {number} [solidHeight] Upper limit for skybridge attachment before clearance.
 */

// Builds every building, street fixture, cable and elevated track as box
// instances, along with collision boxes and searchlight beams.
//
// Reproducibility: textures.js and this file share the main sequence `rand`,
// so the number and order of its calls must not change. Every box draws one
// tint from the active tint source, even when it is hidden or omitted. Later
// additions use their own generators so the main sequence stays intact.
/** @returns {City} */
function createCity({ rand }) {
  const { steel, rust, wall, red } = palette;
  const builder = createCityBuilder(rand);
  const { withState, useFrame, place, box, emit, span, instanceCount } = builder;
  const chunks = [], beams = [];

  // Return the frame of the largest building envelope that fits inside the
  // lot's sidewalk setback, trying five angles between the two street headings.
  function fitLot(x, z) {
    // Keep a parcel boundary inside merged blocks, reclaiming the former
    // roadway for both lots. Reserve extra space for curvature and furniture.
    const [north, east, south, west] = roads.frontage(x, z).map(
      width => width ? 2.2 + width * 1.15 : 1.5,
    );
    const half = LOT / 2;
    const centerX = x + (west - east) / 2, centerZ = z + (south - north) / 2;
    const along = layout.heading(centerX, centerZ),
      across = layout.heading(centerX, centerZ, true);
    const [X, Z] = layout.world(centerX, centerZ);
    let bestScale = 0, best;
    for (let i = 0; i <= 4; i++) {
      const angle = along + ((across - along) * i) / 4;
      const cosAngle = Math.cos(angle),
        sinAngle = Math.sin(angle);
      for (let scale = 1.16; scale > bestScale && scale >= 0.42; scale -= 0.02) {
        let fits = true;
        for (let j = -16; j <= 16 && fits; j += 4)
          for (const [u, v] of [
            [j, 16],
            [j, -16],
            [16, j],
            [-16, j],
          ]) {
            const [a, b] = layout.grid(X + scale * (cosAngle * u + sinAngle * v), Z + scale * (cosAngle * v - sinAngle * u));
            if (a < x - half + west || a > x + half - east ||
                b < z - half + south || b > z + half - north) fits = false;
          }
        if (fits) {
          bestScale = scale;
          best = { x, z, X, Z, cosAngle, sinAngle, scale };
          break;
        }
      }
    }
    if (!best) throw Error("No building fit");
    return best;
  }

  // Fit every lot first, so facades can connect to their neighbours.
  const lotKey = (x, z) => x + "," + z;
  /** @type {Map<string, Building>} */
  const blocks = new Map();
  const buildingAt = (x, z) => blocks.get(lotKey(x, z));
  forEachLot((x, z) => {
    const lot = fitLot(x, z);
    lot.open = park.occupies(x, z) || plazas.some(p => p.x === x && p.z === z);
    blocks.set(lotKey(x, z), lot);
  });
  // A world position given in a building's local, unscaled frame.
  function anchor(building, u, v) {
    return [building.X + building.scale * (building.cosAngle * u + building.sinAngle * v), building.Z + building.scale * (building.cosAngle * v - building.sinAngle * u)];
  }

  // Keep lighting choices independent of the city and texture sequence.
  const roofRandom = createRandom(3917).rand, motionRandom = createRandom(3918).rand;
  // Spread is the distance of each light from the roof center.
  function addRoofLights(building, y, spread = 4) {
    // One draw per roof: 15% vertical, 5% both, 15% swaying.
    const choice = roofRandom();
    if (choice >= 0.35) return;
    const { X, Z, scale, cosAngle, sinAngle } = building;
    const phase = motionRandom() * Math.PI * 2;
    function light(offset, rate) {
      if (building.open) return;
      const x = X + offset * scale * cosAngle, z = Z - offset * scale * sinAngle;
      // Follows BEAM_FLOATS in instances.js.
      beams.push(x, y + elevation(X, Z), z, rate, 1, 1, 1, phase);
    }
    if (choice < 0.20) light(-spread, 0);
    if (choice >= 0.15) light(spread, 0.32 + 0.4 * motionRandom());
  }

  const towers = createTowerShapes(box);
  function buildTower(building) {
    const { x, z } = building;
    const height = 28 + rand() ** 2 * 162,
      accent = randomAccent(rand),
      width = 17 + rand() * 12,
      shape = towers.chooseShape(height + 7);
    box(x, 7, z, 30, 14, 30, wall, Material.WINDOWS);
    // The classic upper tower. Variants hide it but still draw its tints.
    // It resembles the shaft in towers.js, but its offsets and its banner
    // sequence differ, so sharing that code would change the city.
    withState({ hidden: shape !== Shape.CLASSIC }, () => {
      box(x, height / 2 + 7, z, width, height, 26, wall, Material.WINDOWS);
      box(x, height * 0.42 + 7, z, 29, height * 0.84, 13, rust, Material.WINDOWS);
      box(x, height + 9, z, width * 0.69, 4, 18, steel, Material.WINDOWS);
      box(x, height + 16, z, 0.23, 12, 0.23);
      box(x, height + 22, z, 0.25, 0.4, 0.25, red, Material.NEON);
      for (const a of [-1, 1]) {
        box(x + a * (width * 0.5 - 0.33), height * 0.5 + 8, z + 13, 0.7, height, 0.7);
        box(x + a * (width * 0.5 - 0.33), height * 0.8 + 8, z + 13.4, 0.14, height * 0.4, 0.1, accent, Material.NEON);
        for (let j = 19; j < height; j += 14) box(x, j, z, width + 0.6, 0.57, 26.8);
        box(x, height + 3, z + a * 13.14, width * 0.76, 3, 0.24, accent, randomVariant(Material.BANNER, rand));
      }
    });
    let roof = height + 11, solidHeight = height + 7, spread = 4;
    if (shape !== Shape.CLASSIC) {
      ({ roof, solidHeight, spread = 4 } = withState({ tintSource: towers.random },
        () => towers.buildShape(shape, x, z, height + 7, width, accent)));
    }
    // Preserve the original roof light sequence even on newly cleared lots.
    if (!park.occupies(x, z)) addRoofLights(building, roof, spread);
    return { accent, width, solidHeight };
  }

  // Skybridges join about one in ten neighbouring towers that both stand
  // tall enough. They stay above the rail decks and cables.
  const bridgeRandom = createRandom(6113).rand;
  function addSkybridges(building) {
    for (const alongZ of [false, true]) {
      const other = alongZ ? buildingAt(building.x, building.z - LOT) : buildingAt(building.x - LOT, building.z);
      if (!other || other.open || building.open) continue;
      const low = 40, high = Math.min(building.solidHeight, other.solidHeight) - 5;
      if (high < low || bridgeRandom() >= 0.1) continue;
      const level = low + (high - low) * bridgeRandom(),
        offset = (bridgeRandom() - 0.5) * (alongZ ? Math.min(building.width, other.width) - 8 : 14);
      // Sink each end one metre into its shaft.
      const [ax, az] = alongZ ? anchor(other, offset, 12) : anchor(other, other.width / 2 - 1, offset),
        [bx, bz] = alongZ ? anchor(building, offset, -12) : anchor(building, 1 - building.width / 2, offset);
      const ex = bx - ax, ez = bz - az, length = Math.hypot(ex, ez);
      const ay = elevation(other.X, other.Z) + level, by = elevation(building.X, building.Z) + level;
      const x = (ax + bx) / 2, y = (ay + by) / 2, z = (az + bz) / 2,
        slope = (by - ay) / length, cosAngle = ez / length, sinAngle = ex / length;
      withState({ tintSource: bridgeRandom }, () => {
        const glow = randomAccent(bridgeRandom);
        emit(x, y, z, 4.2, 3.4, length, wall, Material.WINDOWS, slope, cosAngle, sinAngle);
        emit(x, y + 1.95, z, 4.8, 0.5, length, steel, Material.SOLID, slope, cosAngle, sinAngle);
        emit(x, y - 1.78, z, 4.6, 0.16, length, glow, Material.NEON, slope, cosAngle, sinAngle);
      });
    }
  }

  const addFacade = createFacadeBuilder(builder, { rand, anchor, buildingAt });
  forEachLot((x, z) => {
    const building = buildingAt(x, z);
    useFrame(building);
    withState({ omit: building.open }, () => {
      const firstInstance = instanceCount();
      const { accent, width, solidHeight } = buildTower(building);
      Object.assign(building, { width, solidHeight });
      addSkybridges(building);
      // Distant chunks stop here, before facade details.
      const detailStart = instanceCount();
      for (let side = 0; side < 4; side++) addFacade(building, side, accent);
      if (!building.open) chunks.push({ X: building.X, Z: building.Z, firstInstance, detailStart, endInstance: instanceCount() });
    });
  });

  // Plaza centrepieces draw their tints from their own sequence.
  const features = createPlazaFeatures({ place, box });
  withState({ tintSource: features.random }, () => {
    plazas.forEach((plaza, index) => {
      const firstInstance = instanceCount();
      const { X, Z, detailStart } = features.build(plaza, index, instanceCount);
      chunks.push({ X, Z, firstInstance, detailStart, endInstance: instanceCount() });
    });
  });

  const trackStart = instanceCount();
  withState({ infrastructure: true }, () => buildTransit({ span, place, box, hide: (build) => withState({ hidden: true }, build) }));

  // Projector rays use a negative rate. Their second vector holds the displacement.
  for (const [x, z] of projector.emitters) {
    beams.push(park.x + x, projector.ground + projector.lensHeight, park.z + z, -1,
      2.7 * x, 1.12, 2.7 * z, 0);
  }
  return { ...builder.finish(), chunks, trackStart, beams: new Float32Array(beams) };
}
