"use strict";

// All pipelines share one WGSL module.
const shaderSource = [
  commonWGSL,
  effectsWGSL,
  geometryWGSL,
  materialsWGSL,
  streetWGSL,
  rainWGSL,
  postprocessingWGSL,
].join("\n");
