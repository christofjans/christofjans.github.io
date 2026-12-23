"use strict";

const geometryWGSL = `
override transparent: bool = false; override flip: f32 = 1.;
// Aircraft (aircraft.js) fly above the fog's far edge, so they use a thinner
// haze with no cut-off.
override aerial: bool = false;
// Instance attributes match city emission order and the renderer vertex layout.
// Position/material, size/slope, tint/random seed, rotation cosine/sine/taper.
// Taper scales the top face: 1 keeps a box, 0 makes a pyramid.
@vertex fn vert(
  @builtin(vertex_index) i: u32,
  @location(0) positionMaterial: vec4f,
  @location(1) sizeSlope: vec4f,
  @location(2) tintSeed: vec4f,
  @location(3) rotation: vec3f
) -> VertexOutput {
  if (positionMaterial.w >= ${Material.HOLOGRAM}. && !transparent) { return VertexOutput(); }
  let face = i/6;
  let axis = face/2;
  let norm = array(vec3f(1, 0, 0), vec3f(0, 1, 0), vec3f(0, 0, 1))[axis]*select(-1., 1., face%2==0);
  let v = select(vec3f(0, 1, 0), vec3f(0, 0, 1), axis==1);
  let u = cross(norm, v);
  let k = array(0, 1, 2, 2, 1, 3)[i%6];
  let uv = vec2f(f32(k%2), f32(k/2));
  var local = (norm*.5+u*(uv.x-.5)+v*(uv.y-.5))*sizeSlope.xyz;
  let taper = rotation.z;
  if (local.y>0.) { local.x *= taper; local.z *= taper; }
  // Lean side normals inward by the inset of the top edge over the height.
  var faceNormal = norm;
  if (axis!=1u) {
    faceNormal = normalize(norm+vec3f(0, abs(dot(norm, sizeSlope.xyz))*.5*(1.-taper)/sizeSlope.y, 0));
  }
  let rot = mat2x2f(rotation.x, -rotation.y, rotation.y, rotation.x);
  let rotatedXZ = rot*local.xz;
  let normalXZ = rot*faceNormal.xz;
  let worldPosition = positionMaterial.xyz+vec3f(rotatedXZ.x, local.y, rotatedXZ.y)+vec3f(0, sizeSlope.w*local.z, 0);
  var projected = worldPosition;
  if (flip < 0.) {
    projected.y = 2.*elevation(worldPosition.xz) - worldPosition.y;
  }
  return VertexOutput(
    project(projected),
    worldPosition,
    vec3f(normalXZ.x, faceNormal.y, normalXZ.y),
    vec2f(uv.x, 1. - uv.y),
    tintSeed,
    vec3f(positionMaterial.w, abs(dot(sizeSlope.xyz, u)), sizeSlope.y)
  );
}

// Concentrate rings at the ends. Bias the radius toward the nose and
// differentiate the profile for smooth normals, including at the poles.
@vertex fn envelope(
  @builtin(vertex_index) i: u32,
  @location(0) centre: vec4f, @location(1) size: vec4f,
  @location(2) tint: vec4f, @location(3) rotation: vec3f
) -> VertexOutput {
  let cell = i/6;
  let k = array(0u, 1u, 2u, 2u, 1u, 3u)[i%6];
  let u = f32(cell/${BLIMP_SIDES}u+k%2)/${BLIMP_RINGS}.;
  let v = f32(cell%${BLIMP_SIDES}u+k/2)/${BLIMP_SIDES}.;
  let angle = (u-.5)*3.14159265;
  let t = sin(angle);
  let c = max(0., cos(angle));
  let radial = vec2f(-sin(v*6.2831853), cos(v*6.2831853));
  let radius = size.x*.5;
  let r = radius*c*(1.+.16*t);
  let dr = radius*(.16*c*c-t*(1.+.16*t));
  let z = size.z*.5*t;
  let rot = mat2x2f(rotation.x, -rotation.y, rotation.y, rotation.x);
  let xz = rot*vec2f(r*radial.x, z);
  let world = centre.xyz+vec3f(xz.x, r*radial.y+size.w*z, xz.y);
  var projected = world;
  if (flip < 0.) { projected.y = 2.*elevation(world.xz)-world.y; }
  let n = radial*(size.z*.5*c);
  let normalXZ = rot*vec2f(n.x, -dr-size.w*n.y);
  let normal = normalize(vec3f(normalXZ.x, n.y, normalXZ.y));
  return VertexOutput(project(projected), world, normal, vec2f(.5+.5*t, v), tint,
    vec3f(centre.w, size.z, 6.2831853*radius));
}
`;
