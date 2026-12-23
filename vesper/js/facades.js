"use strict";

// Create once per city so adjacent storefronts share one height sequence.
function createFacadeBuilder(builder, { rand, anchor, buildingAt }) {
  const { useFrame, place, box, emit, withState } = builder;
  const { steel, rust, wall, gold, ice } = palette;
  const storefrontRandom = createRandom(3919).rand;
  function addStorefronts(part) {
    let previousHeight;
    for (let j = -12; j <= 12; j += 6) {
      const shopColor = randomAccent(rand);
      // Keep adjacent signs at least 30 cm apart vertically within the ±15% range.
      let height;
      do {
        height = 3.34 * (0.85 + 0.3 * storefrontRandom());
      } while (previousHeight !== undefined && Math.abs(height - previousHeight) < 0.3);
      previousHeight = height;
      const offset = height - 3.34;
      part(j, 0.01 + height / 2, 0.15, 5.65, height, 0.34, shopColor, randomVariant(Material.STOREFRONT, rand));
      part(j, 3.93 + offset, 0.36, 5.7, 1.05, 0.38, shopColor, randomVariant(Material.BANNER, rand));
      part(j, 3.21 + offset, 0.64, 5.95, 0.24, 1.46, rust);
      part(j, 3.07 + offset, 1.21, 5.6, 0.06, 0.12, shopColor, Material.NEON);
      part(j - 2.91, 2, 0.29, 0.29, 4, 0.8);
      part(j, 6.35, 0.22, 5.8, 1.4, 0.48, steel, Material.GRILLE);
      if (rand() < 0.53) {
        part(j + 2, 1, 0.94, 1, 2, 0.89, rust);
        part(j + 2, 1.16, 1.41, 0.84, 1.48, 0.08, ice, randomVariant(Material.STOREFRONT, rand));
        part(j + 2, 0.24, 1.41, 0.7, 0.1, 0.09, shopColor, Material.NEON);
      }
    }
  }

  function addStreetDetails(part, signColor) {
    for (let j = -14; j < 15; j += 7) {
      part(j, 0.52, 4, 0.15, 1.04, 0.15);
      part(j, 0.87, 4, 0.16, 0.12, 0.16, gold, Material.NEON);
      if (j != 0) part(j - Math.sign(j) * 1.45, 0.7, 4, 2.9, 0.08, 0.08, rust);
    }
    for (const j of [-12, 9]) {
      part(j, 1.03, 1.9, 0.78, 2.06, 0.24);
      part(j, 1.21, 2.04, 0.69, 1.51, 0.06, signColor, randomVariant(Material.POSTER, rand));
      part(j, 0.09, 1.9, 1, 0.17, 0.54);
    }
    for (let j = -14; j < 15; j += 3) {
      part(j, 4.95, 0.91, 2.94, 0.14, 0.24, rust);
      if (rand() < 0.45) {
        part(j, 5.75, 0.95, 1.56, 0.95, 0.92, wall, Material.GRILLE);
        part(j, 5.23, 0.95, 1.71, 0.1, 1.1);
      }
    }
    part(12, 4, 4, 0.18, 8, 0.18);
    part(12, 7.9, 5, 0.24, 0.21, 2.3);
    part(12, 7.76, 5.85, 0.32, 0.1, 0.85, ice, Material.NEON);
  }

  function cable(from, to, u, wireIndex) {
    const [x, z] = anchor(from, u, 14.9),
      [targetX, targetZ] = anchor(to, u, -14.9);
    const dx = targetX - x,
      dz = targetZ - z,
      len = Math.hypot(dx, dz);
    const start = elevation(from.X, from.Z), rise = elevation(to.X, to.Z) - start;
    for (let j = -6; j < 6; j++) {
      const t = (j + 6.5) / 12;
      const y = start + rise * t + 6.9 + 0.053 * ((j + 0.5) ** 2 + 0.25) + wireIndex * 0.24;
      emit(
        x + dx * t,
        y,
        z + dz * t,
        0.048,
        0.047,
        len / 12 + 0.01,
        steel,
        Material.SOLID,
        (rise + 0.106 * (j + 0.5) * 12) / len,
        dz / len,
        dx / len,
      );
    }
  }

  // Overhead cables cross the +Z street to the next lot.
  function connectCables(building) {
    const next = buildingAt(building.x, building.z + LOT);
    if (!next) return;
    withState({ omit: building.open || next.open }, () => {
      for (let wire = 0; wire < 3; wire++) cable(building, next, -11 + wire * 0.32, wire);
    });
  }

  // Sides follow roads.frontage: +Z, +X, -Z, -X.
  function addFacade(building, side, accent) {
    const { x, z } = building;
    const direction = side < 2 ? 1 : -1,
      alongZ = side % 2 === 1;
    const width = roads.frontage(x, z)[side];
    // u runs along the facade and v outward from it. Parts with v >= 4 stand
    // at the curb and follow the street instead of the building.
    function part(u, y, v, partWidth, height, depth, color, material, slope = 0) {
      useFrame(building);
      if (v >= 4) {
        if (!width) {
          rand(); // Preserve the tint sequence for skipped roadside details.
          return;
        }
        const curb = LOT / 2 - width * 1.12 - .65;
        const a = alongZ ? x + direction * curb : x + u,
          b = alongZ ? z + u : z + direction * curb;
        place(a, b, layout.heading(a, b, !alongZ));
        v = (v - 4) + (curb - 15);
      }
      if (alongZ) box(x + direction * (15 + v), y, z + u, depth, height, partWidth, color, material, slope);
      else box(x + u, y, z + direction * (15 + v), partWidth, height, depth, color, material, slope);
    }
    const signColor = randomAccent(rand),
      hologramColor = randomAccent(rand);
    // Leave clearance for the tallest storefront banner.
    part(0, 5.3, 0.4, 30, 0.6, 1.4);
    part(0, 13.8, 0.2, 30, 0.5, 0.8, rust);
    part(0, 9, 0.12, 29, 3, 0.4, wall, Material.WINDOWS);
    addStorefronts(part);
    for (const j of [-13, -5, 6, 13]) {
      const h = 4 + rand() * 6;
      part(j, 5 + h / 2, 1.44, 0.35, h, 2.11, randomAccent(rand), randomVariant(Material.VERTICAL_SIGN, rand));
      part(j, 5 + h, 0.8, 0.21, 0.21, 1.8);
    }
    for (let j = 0; j < 4; j++)
      part(-9 + j * 0.32, 8, 0.6, 0.18, 16, 0.22, j % 2 ? rust : steel);
    part(1, 10.1, 0.64, 10, 6, 0.6, signColor, randomVariant(Material.POSTER, rand));
    if (rand() < 0.65) part(-6, 17, 1.9, 8, 11, 0.09, hologramColor, randomVariant(Material.HOLOGRAM, rand));
    if (rand() < 0.53) part(0, 25, -0.7, 15, 15, 0.36, accent, randomVariant(Material.POSTER, rand));
    addStreetDetails(part, signColor);
    if (side === 0) connectCables(building);
  }

  return addFacade;
}
