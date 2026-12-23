"use strict";

// The park replaces one lot, keyed by its grid address (u, v).
const park = (() => {
  const u = 25, v = 25, radius = 17;
  const [x, z] = layout.world(u, v);
  const outline = [];
  for (let i = 0; i < 4; i++)
    for (let j = -radius; j < radius; j++) {
      const [a, b] = [[j,-radius],[radius,j],[-j,radius],[-radius,-j]][i];
      outline.push(layout.world(u + a, v + b));
    }
  const occupies = (lotX, lotZ) => lotX === u && lotZ === v;
  return { u, v, radius, x, z, outline, occupies };
})();

// Pick 5% of all lots, using only complete blocks surrounded by streets.
const plazas = (() => {
  const rand = createRandom(518).rand, candidates = [];
  forEachLot((x, z) => {
    if (park.occupies(x, z)) return;
    if (roads.frontage(x, z).every(Boolean)) candidates.push({ x, z, rank: rand() });
  });
  return candidates.sort((a, b) => a.rank - b.rank).slice(0, 20);
})();

// Each park vertex: position, normal, then a tone that selects its shading.
const GARDEN_VERTEX_FLOATS = 7;

const projector = {
  ground: elevation(park.x, park.z),
  lensHeight: .36,
  emitters: Array.from({ length: 12 }, (_, i) => {
    const angle = i * Math.PI / 6;
    return [.42 * Math.cos(angle), .26 * Math.sin(angle)];
  })
};

// Park-local coordinates. Positive depth faces the starting camera.
function parkMesh() {
  const vertices = [], indices = [];
  const { sin, cos, PI } = Math;
  // Angle rolls the ellipsoid in the facing plane. Positive pitch tips its lower end forward.
  function oval(x, y, d, w, h, r, tone = 1, angle = 0, segments = 24, pitch = 0) {
    y += elevation(park.x + x, park.z - d);
    const c = cos(angle), s = sin(angle), cp = cos(pitch), sp = sin(pitch);
    for (let j = 0; j <= segments / 2; j++) {
      const latitude = PI * (j / segments * 2 - .5);
      for (let i = 0; i <= segments; i++) {
        const longitude = 2 * PI * i / segments,
          u = cos(latitude) * cos(longitude),
          v = sin(latitude),
          k = cos(latitude) * sin(longitude);
        const vertex = vertices.length / GARDEN_VERTEX_FLOATS;
        const py = s * w * u + c * h * v, ny = s * u / w + c * v / h;
        vertices.push(x + c * w * u - s * h * v, y + cp * py + sp * r * k, -d + sp * py - cp * r * k,
          c * u / w - s * v / h, cp * ny + sp * k / r, sp * ny - cp * k / r, tone);
        if (i && j) {
          const previous = vertex - segments - 1;
          indices.push(previous - 1, previous, vertex, previous - 1, vertex, vertex - 1);
        }
      }
    }
  }
  const { rand } = createRandom(434);
  for (let side = 0; side < 4; side++) {
    for (const a of [-13, -7, 7, 13]) {
      const b = Math.abs(a) == 13 ? 13 : 9;
      const [u, v] = [[a, b], [-b, a], [-a, -b], [b, -a]][side];
      const [x, z] = layout.world(park.u + u, park.v + v);
      for (let i = 0; i < 85; i++) {
        const t = rand() * PI * 2, l = Math.sqrt(rand());
        oval(x - park.x + 1.6 * l * cos(t), .12 + .78 * (1 - l * l) * rand(), park.z - z + l * sin(t),
          .18 + rand() * .26, .18 + rand() * .3, .32, -.4 - rand(), rand() * 3, 8);
      }
    }
  }
  const leaves = indices.length;
  // Revolve the stepped housing. Tone zero marks metal, -2 marks luminous trim.
  function band(r, y, radius, height, tone = 0) {
    for (let i = 0; i <= 64; i++) {
      const angle = i * PI / 32, x = cos(angle), z = -sin(angle);
      const vertex = vertices.length / GARDEN_VERTEX_FLOATS;
      for (const [a, b] of [[r, y], [radius, height]]) {
        vertices.push(x * a, projector.ground + b, z * a,
          x * (height - y), r - radius, z * (height - y), tone);
      }
      if (i) indices.push(vertex - 2, vertex, vertex + 1, vertex - 2, vertex + 1, vertex - 1);
    }
  }
  band(1.14, -.15, 1.14, .09);
  band(1.14, .09, 1.04, .16);
  band(1.04, .16, .94, .16);
  band(.94, .16, .94, .20, -2);
  band(.94, .20, 1, .23);
  band(1, .23, 1, .29);
  band(1, .29, .92, .34);
  band(.92, .34, .80, .34);
  band(.80, .34, .77, .34, -2);
  band(.77, .34, .70, .31);
  band(.70, .31, .17, .31);
  band(.17, .31, .13, .35);
  band(.13, .35, 0, .35, -2);
  for (const [x, z] of projector.emitters) {
    const y = projector.ground + projector.lensHeight - elevation(park.x + x, park.z + z);
    oval(x, y - .04, -z, .084, .052, .084, 0, 0, 12);
    oval(x, y, -z, .06, .026, .06, -2, 0, 12);
  }
  buildBuddha(vertices, indices, oval);
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices), leaves };
}
