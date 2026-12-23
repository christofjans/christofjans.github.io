"use strict";

// Dimensions shared by JavaScript and the WGSL in shaders.js.

// The canvas, render targets and screen-space shader math use one fixed
// drawing buffer, which keeps benchmark runs comparable.
const CANVAS_WIDTH = 2560,
  CANVAS_HEIGHT = 1440;

// Vertical projection scale. The camera derives the horizontal scale from it
// and the aspect ratio.
const FOCAL_SCALE = 1.55;

// The starting view stands at grid and world position (0, START_Z). The street
// layout rotates around it and the terrain waves are anchored there.
const START_Z = 10;

// Junctions sit every LOT metres from -HALF_EXTENT to HALF_EXTENT on both
// axes. Each building lot is centred between four junctions.
const HALF_EXTENT = 500,
  LOT = 50,
  HALF_CELLS = HALF_EXTENT / LOT, // 10
  GRID_CELLS = 2 * HALF_CELLS, // 20 lots per row
  GRID_NODES = GRID_CELLS + 1; // 21 junctions per row

// Each junction record holds four half widths (+X, +Z, -X, -Z), a two-float
// displacement at NODE_SHIFT and two floats of padding. See roads.js.
const NODE_FLOATS = 8,
  NODE_SHIFT = 4,
  NODE_ROW = GRID_NODES * NODE_FLOATS;

const lotCenters = Array.from({ length: GRID_CELLS }, (_, i) => LOT / 2 - HALF_EXTENT + i * LOT);

// Visit every lot centre, X outer and Z inner. Generation order matters for
// the seeded sequences, so keep this order.
function forEachLot(visit) {
  for (const x of lotCenters) for (const z of lotCenters) visit(x, z);
}

// Elevated transit repeats every TRANSIT_SPACING metres. For each base line
// j, upper decks run along X at z = j and along Z at x = j + CROSS_DECK_SHIFT,
// and a lower guideway runs along X at z = j + GUIDEWAY_SHIFT. See transit.js.
const TRANSIT_SPACING = 200,
  CROSS_DECK_SHIFT = 100,
  GUIDEWAY_SHIFT = 50;
const transitLines = [-2, -1, 0, 1, 2].map((k) => k * TRANSIT_SPACING);
const onTransitLine = (line, shift = 0) => (line - shift) % TRANSIT_SPACING === 0;

// The ground is a square patch of TERRAIN_CELLS × TERRAIN_CELLS quads, each
// TERRAIN_CELL metres wide, centred on the camera.
const TERRAIN_CELLS = 172,
  TERRAIN_CELL = 4;
