"use strict";

// A seeded linear congruential generator returning values in [0, 1).
function createRandom(seed) {
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  return { rand };
}
