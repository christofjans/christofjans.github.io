"use strict";

const commonWGSL = `
// Shared dimensions from constants.js.
const CANVAS=vec2f(${CANVAS_WIDTH},${CANVAS_HEIGHT});
const FOCAL=${FOCAL_SCALE};
const START_Z=${START_Z}.;
const LOT=${LOT}.;
const INV_LOT=${1 / LOT};
const HALF_CELLS=${HALF_CELLS}.;
const GRID_NODES=${GRID_NODES}u;
const TERRAIN_CELLS=${TERRAIN_CELLS}u;
const TERRAIN_CELL=${TERRAIN_CELL}.;
const GRID_CELLS=${GRID_CELLS};
// One bit per lot, X outer and Z inner, set for the plazas in park.js.
const PLAZAS=array<u32,${Math.ceil(GRID_CELLS * GRID_CELLS / 32)}>(${(() => {
  const mask = new Uint32Array(Math.ceil(GRID_CELLS * GRID_CELLS / 32));
  for (const { x, z } of plazas) {
    const n = lotCenters.indexOf(x) * GRID_CELLS + lotCenters.indexOf(z);
    mask[n >> 5] |= 1 << (n & 31);
  }
  return Array.from(mask, (m) => m + "u").join(",");
})()});

${layout.wgsl}

fn elevation(p:vec2f)->f32{
 return ${terrainWaves.map(([a,x,z]) => `${a}*sin(${x}*p.x + ${z}*(p.y-START_Z))`).join(" + ")};
}

// Camera and shared resources
struct Camera {
  eye: vec4f, // xyz position, w scene time
  right: vec4f, // xyz direction, w projection scale
  up: vec4f,
  front: vec4f,
}
@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var textureSampler: sampler;
@group(0) @binding(2) var ads: texture_2d_array<f32>;
@group(0) @binding(3) var mirror: texture_2d<f32>;
struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) tint: vec4f,
  @location(4) info: vec3f,
}

fn project(v: vec3f) -> vec4f {
  let relative = v-cam.eye.xyz;
  let z = dot(relative, cam.front.xyz);
  return vec4f(dot(relative, cam.right.xyz)*cam.right.w, dot(relative, cam.up.xyz)*FOCAL, .045, z);
}

// Procedural textures and atmospheric haze
fn hash(p: vec2f) -> f32 {
  var h = fract(p.xyx*vec3f(.1031, .103, .0973));
  h += dot(h, h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
fn noise(p: vec2f) -> f32 {
  let a = floor(p);
  let f = smoothstep(vec2f(0), vec2f(1), fract(p));
  return mix(mix(hash(a), hash(a+vec2f(1, 0)), f.x), mix(hash(a+vec2f(0, 1)), hash(a+1.), f.x), f.y);
}
fn fog(p: vec3f) -> vec3f {
  let k = .5+.5*sin(p.x*.026+p.z*.019);
  return mix(vec3f(.038, .105, .17), vec3f(.155, .049, .16), k)*(.48+.8*exp(-abs(p.y-16.)*.034));
}

// Full-screen geometry and street reflections
struct Screen {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

  @vertex fn full(@builtin(vertex_index) i: u32) -> Screen {
  let uv = vec2f(f32((i<<1)&2), f32(i&2));
  return Screen(vec4f(uv*vec2f(2, -2)+vec2f(-1, 1), 0, 1), uv);
}
`;
