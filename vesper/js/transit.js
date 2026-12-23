"use strict";

// Elevated rail decks, their piers and the lower guideways. The builder
// functions come from createCity. Draw order feeds the seeded tint sequence,
// so keep it. The moving trains live in trains.js.
function buildTransit({ span, place, box, hide }) {
  const { cyan, gold, ice, red, rust, wall } = palette;
  const length = 2 * HALF_EXTENT;
  for (const j of transitLines) {
    const cross = j + CROSS_DECK_SHIFT;
    for (let a of [-1, 1]) {
      span(0, 21, j + a * 3, length, 1.5, 5.9, wall);
      span(0, 22, j + a * 6, length, 1, 0.28);
      span(0, 21.8, j + a * 6.2, length, 0.12, 0.13, gold, Material.NEON);
      span(cross + a * 3, 32, 0, 5.9, 1.6, length, wall);
      span(cross + a * 6, 33, 0, 0.3, 1, length);
      span(cross + a * 6.2, 32.9, 0, 0.15, 0.11, length, cyan, Material.NEON);
    }
    const z = j + GUIDEWAY_SHIFT;
    span(0, 11, z, length, 1, 1.5);
    span(0, 10.43, z, length, 0.18, 0.93, rust);
    for (const i of lotCenters) {
      place(i, j, layout.heading(i, j, true));
      for (let a of [-1, 1]) box(i, 10, j + a * 7.15, 2, 20, 1.3, wall);
      box(i, 19, j, 3, 2.5, 15);
      place(cross, i, layout.heading(cross, i));
      for (let a of [-1, 1]) box(cross + a * 7.15, 16, i, 1.3, 32, 2, wall);
      box(cross, 30, i, 15, 3, 3);
      place(i, z, layout.heading(i, z, true));
      for (let a of [-1, 1]) box(i, 5.1, z + 7 * a, 0.88, 10.2, 0.86);
      box(i, 10, z, 1.1, 0.96, 14.3);
      for (let a of [-1, 1]) span(i, 10.91, z + a * 0.79, 46, 0.08, 0.1, ice, Material.NEON);
    }
    // The former parked trains. They emit nothing but still draw their
    // tints, which keeps the main sequence unchanged.
    hide(() => {
      for (let x = -472; x < 499; x += 150)
        for (let l = 0; l < 6; l++) {
          let u = x + l * 9;
          place(u, z, layout.heading(u, z, true));
          box(u, 13, z, 8.8, 3, 2.9, wall);
          box(u, 12.39, z, 8.82, 0.17, 3.02, red, Material.NEON);
          for (let r = -3; r <= 3; r++) box(u + r, 13.43, z, 0.83, 1.11, 3, ice, Material.TRAIN_WINDOW);
        }
    });
  }
}
