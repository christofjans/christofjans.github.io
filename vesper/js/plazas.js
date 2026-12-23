"use strict";

// Centrepieces for the plazas chosen in park.js. They use their own sequence,
// `random`, as both their layout and tint source, so the main sequence is
// untouched. The builder functions come from createCity. `piece` takes
// coordinates relative to the plaza centre, in a frame turned by `angle` from
// the street heading. `detail` returns the instance count where small parts
// begin, for level of detail.
function createPlazaFeatures({ place, box }) {
  const { steel, gold, ice, red, cyan, pink } = palette;
  const random = createRandom(7151).rand;
  const stone = [0.62, 0.6, 0.56],
    paleStone = [0.82, 0.8, 0.74],
    wood = [0.66, 0.36, 0.2],
    bark = [0.32, 0.22, 0.16],
    soil = [0.12, 0.09, 0.07],
    leaves = [[0.1, 0.62, 0.26], [0.07, 0.5, 0.22], [0.13, 0.72, 0.3]],
    water = [0.03, 0.17, 0.26];
  // Spread the four designs evenly over the plazas, whose order is already random.
  const offset = Math.floor(random() * 4);
  const choose = (index) => (index + offset) % 4;

  let center;
  function piece(angle, u, y, v, width, height, depth, color = stone, material = Material.SOLID, taper = 1) {
    const { x, z, heading } = center;
    place(x, z, heading + angle);
    box(x + u, y, z + v, width, height, depth, color, material, 0, taper);
  }
  // A seat facing the plaza centre from distance r, at angle `angle`.
  function bench(angle, r) {
    piece(angle, 0, 0.45, r, 1.9, 0.08, 0.5, wood);
    piece(angle, 0, 0.82, r + 0.24, 1.9, 0.42, 0.07, wood);
    for (const s of [-0.8, 0.8]) piece(angle, s, 0.21, r, 0.08, 0.42, 0.44, steel);
  }
  function lamp(u, v, color = ice) {
    piece(0, u, 2.3, v, 0.16, 4.6, 0.16, steel);
    piece(0, u, 4.62, v, 0.5, 0.1, 0.5, steel);
    piece(0, u, 4.5, v, 0.34, 0.14, 0.34, color, Material.NEON);
  }

  function fountain(detail) {
    // An octagonal basin of eight wall segments. Eight bars through the
    // centre fill it with water without reaching past the walls.
    const apothem = 4.2, side = 2 * apothem * Math.tan(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      piece(a, 0, 0.3, apothem, side + 0.3, 0.6, 0.35);
      piece(a, 0, 0.64, apothem, side + 0.5, 0.08, 0.55, paleStone);
    }
    for (let k = 0; k < 8; k++) piece((k * Math.PI) / 8, 0, 0.44, 0, 0.45 * apothem, 0.06, 2 * apothem - 0.4, water, Material.NEON);
    // The stem, an upper bowl with its own water and a glowing jet.
    for (const a of [0, Math.PI / 4]) piece(a, 0, 1.25, 0, 0.9, 1.7, 0.9);
    for (const a of [0, Math.PI / 4]) piece(a, 0, 2.2, 0, 2.6, 0.3, 2.6, paleStone, Material.SOLID, 1.2);
    piece(Math.PI / 8, 0, 2.38, 0, 2.5, 0.05, 2.5, water, Material.NEON);
    piece(0, 0, 2.8, 0, 0.45, 0.9, 0.45, paleStone, Material.SOLID, 0.4);
    piece(0, 0, 3.75, 0, 0.1, 1.4, 0.1, ice, Material.NEON);
    detail();
    for (let k = 0; k < 4; k++) bench((k + 0.5) * Math.PI / 2, 6.6);
  }

  function shrine(detail) {
    // A stepped plinth carries a small stupa with a gilded spire.
    piece(0, 0, 0.2, 0, 7, 0.4, 7);
    piece(0, 0, 0.55, 0, 5.4, 0.3, 5.4, paleStone);
    piece(0, 0, 1.2, 0, 3.6, 1, 3.6);
    piece(0, 0, 1.73, 0, 3.66, 0.06, 3.66, gold, Material.NEON);
    for (const a of [0, Math.PI / 4]) piece(a, 0, 2.45, 0, 3.1, 1.4, 3.1, paleStone, Material.SOLID, 0.5);
    piece(0, 0, 3.35, 0, 0.9, 0.4, 0.9);
    for (let i = 0; i < 5; i++) {
      const size = 0.8 - 0.12 * i;
      piece(0, 0, 3.7 + i * 0.34, 0, size, 0.18, size, gold);
    }
    piece(0, 0, 5.8, 0, 0.14, 0.8, 0.14, gold, Material.NEON, 0.2);
    detail();
    // Offerings at the front, flanked by two lanterns.
    piece(0, 0, 0.8, -2.25, 1.6, 0.2, 0.6, paleStone);
    for (const s of [-0.45, 0, 0.45]) piece(0, s, 0.98, -2.25, 0.06, 0.16, 0.06, gold, Material.NEON);
    for (const s of [-2.6, 2.6]) {
      piece(0, s, 0.8, -3.1, 0.18, 1.6, 0.18);
      piece(0, s, 1.82, -3.1, 0.42, 0.46, 0.42, red, Material.NEON);
      piece(0, s, 2.15, -3.1, 0.62, 0.2, 0.62, steel, Material.SOLID, 0.2);
    }
  }

  function tree(detail) {
    // A raised planter whose wide rim doubles as a seat.
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      piece(a, 0, 0.25, 2.9, 6.1, 0.5, 0.3);
      piece(a, 0, 0.53, 2.85, 6.4, 0.07, 0.65, wood);
    }
    piece(0, 0, 0.45, 0, 5.5, 0.1, 5.5, soil);
    piece(0, 0, 2.3, 0, 0.55, 3.8, 0.55, bark, Material.SOLID, 0.7);
    // Branches spread from the top of the trunk into a layered canopy.
    for (let k = 0; k < 3; k++) piece((k * 2 * Math.PI) / 3 + random(), 0, 3.7, 0.7, 0.18, 1.2, 1.5, bark);
    const twist = random() * Math.PI;
    for (let i = 0; i < 4; i++) {
      const size = 5.6 - i * 1.15;
      piece(twist + (i * Math.PI) / 4, 0, 4.5 + i * 0.95, 0, size, 1.25, size, leaves[i % 3], Material.SOLID, 0.78);
    }
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + random() * 0.5, r = 1.8 + random() * 0.8;
      piece(a, 0, 4.9 + random() * 1.4, r, 1.6, 1.1, 1.6, leaves[k % 3], Material.SOLID, 0.6);
    }
    detail();
    // Fairy lights hang under the outer canopy.
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5;
      piece(a, 0, 3.75 + 0.2 * (k % 2), 2.6, 0.08, 0.08, 0.08, k % 2 ? gold : pink, Material.NEON);
    }
  }

  function benches(detail) {
    // A ring of seats around a planted circle and a tall lamp.
    for (const a of [0, Math.PI / 4]) piece(a, 0, 0.22, 0, 3.2, 0.44, 3.2);
    for (const a of [0, Math.PI / 4]) piece(a, 0, 0.46, 0, 2.9, 0.06, 2.9, leaves[1]);
    piece(0, 0, 2.6, 0, 0.22, 4.8, 0.22, steel);
    piece(0, 0, 5.05, 0, 0.7, 0.18, 0.7, cyan, Material.NEON, 0.6);
    detail();
    for (let k = 0; k < 8; k++) bench((k * Math.PI) / 4, 4.6);
  }

  const builders = [fountain, shrine, tree, benches];
  // Build one plaza and return the instance count where its details begin.
  function build(plaza, index, instanceCount) {
    const [X, Z] = layout.world(plaza.x, plaza.z);
    center = { x: plaza.x, z: plaza.z, heading: layout.heading(plaza.x, plaza.z) };
    let detailStart;
    builders[choose(index)](() => (detailStart = instanceCount()));
    for (const u of [-11, 11]) for (const v of [-11, 11]) lamp(u, v);
    return { X, Z, detailStart };
  }
  return { build, random };
}
