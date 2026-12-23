"use strict";

// Grid addresses remain stable even when a junction is removed. Each GPU
// record contains four half widths (+X,+Z,-X,-Z), displacement and padding.
const roads = (() => {
  const { rand } = createRandom(517);
  const nodes = new Float32Array(GRID_NODES * GRID_NODES * NODE_FLOATS);
  const index = (x, z) => ((z / LOT + HALF_CELLS) * GRID_NODES + x / LOT + HALF_CELLS) * NODE_FLOATS;
  const edges = [];
  function corridor(line, horizontal) {
    // Preserve the elevated tracks, flight path, park frontage and perimeter.
    const fixed = horizontal ? onTransitLine(line) || onTransitLine(line, GUIDEWAY_SHIFT)
      : onTransitLine(line, CROSS_DECK_SHIFT) || line === 0 || line === 50;
    const perimeter = Math.abs(line) === HALF_EXTENT;
    const roll = rand();
    const lanes = fixed || perimeter ? 4 : roll < .52 ? 2 : roll < .74 ? 6 : 4;
    return { lanes, protected: fixed || perimeter || lanes === 6 };
  }
  const rows = new Map(), columns = new Map();
  for (let i = -HALF_EXTENT; i <= HALF_EXTENT; i += LOT) {
    rows.set(i, corridor(i, true));
    columns.set(i, corridor(i, false));
  }
  const removed = new Set();
  for (const [x, col] of columns) {
    for (const [z, row] of rows) {
      const i = index(x, z);
      if (!row.protected && !col.protected && rand() < .19) removed.add(i);
      if (Math.abs(x) === HALF_EXTENT || Math.abs(z) === HALF_EXTENT || x === 0 || (x === 50 && (z === 0 || z === 50))) continue;
      nodes[i + NODE_SHIFT] = 6 * rand() - 3;
      nodes[i + NODE_SHIFT + 1] = 6 * rand() - 3;
    }
  }

  // Width slots: axis 0 (+X) and 1 (+Z) at the start, 2 (-X) and 3 (-Z) at the end.
  function connect(x, z, axis, route) {
    const a = index(x, z), b = a + (axis ? NODE_ROW : NODE_FLOATS);
    if (removed.has(a) || removed.has(b)) return;
    if (!route.protected && rand() < (route.lanes === 2 ? .29 : .14)) return;
    nodes[a + axis] = nodes[b + axis + 2] = .35 + 1.4 * route.lanes;
    edges.push({ x, z, axis, lanes: route.lanes, a, b });
  }
  for (const [x, col] of columns)
    for (const [z, row] of rows) {
      if (x < HALF_EXTENT) connect(x, z, 0, row);
      if (z < HALF_EXTENT) connect(x, z, 1, col);
    }

  // Discard isolated fragments after pruning.
  const reached = new Set([index(0, 0)]);
  for (const i of reached)
    [NODE_FLOATS, NODE_ROW, -NODE_FLOATS, -NODE_ROW].forEach((step, dir) => {
      if (nodes[i + dir]) reached.add(i + step);
    });
  const connected = edges.filter(({ a, b, axis }) => {
    if (reached.has(a)) return true;
    nodes[a + axis] = nodes[b + axis + 2] = 0;
    return false;
  });

  // Match the ground shader's bilinear displacement field.
  function offset(x, z) {
    const u = Math.max(0, Math.min(GRID_CELLS, x / LOT + HALF_CELLS));
    const v = Math.max(0, Math.min(GRID_CELLS, z / LOT + HALF_CELLS));
    const a = Math.min(GRID_CELLS - 1, Math.floor(u)), b = Math.min(GRID_CELLS - 1, Math.floor(v));
    const i = (b * GRID_NODES + a) * NODE_FLOATS + NODE_SHIFT;
    const row = j => nodes[j] + (u - a) * (nodes[j + NODE_FLOATS] - nodes[j]);
    const sample = j => row(j) + (v - b) * (row(j + NODE_ROW) - row(j));
    return [sample(i), sample(i + 1)];
  }
  // Widths on the four sides of a building lot (+Z,+X,-Z,-X).
  function frontage(x, z) {
    const i = index(x - LOT / 2, z - LOT / 2);
    return [nodes[i + NODE_ROW], nodes[i + NODE_FLOATS + 1], nodes[i], nodes[i + 1]];
  }
  return { nodes, edges: connected, offset, frontage };
})();
