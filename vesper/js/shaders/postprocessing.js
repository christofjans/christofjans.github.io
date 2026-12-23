"use strict";

const postprocessingWGSL = `
// Bloom and final composite
@group(0) @binding(4) var src: texture_2d<f32>;
@group(0) @binding(5) var bloom1: texture_2d<f32>;
@group(0) @binding(6) var bloom2: texture_2d<f32>;
@group(0) @binding(7) var bloom3: texture_2d<f32>;
fn blur(tex: texture_2d<f32>, uv: vec2f, radius: f32) -> vec3f {
  let stepUV = radius/vec2f(textureDimensions(tex));
  var sum = vec3f(0);
  for (var j = -1; j<=1; j++) {
    for (var i = -1; i<=1; i++) {
      sum += textureSampleLevel(tex, textureSampler, uv+stepUV*vec2f(f32(i), f32(j)), 0).rgb;
    }
  }
  return sum/9.;
}
@fragment fn down(v: Screen) -> @location(0) vec4f {
  return vec4f(blur(src, v.uv, 1.35), 1);
}
@fragment fn finish(v: Screen) -> @location(0) vec4f {
  let uv = v.uv;
  let glow = blur(bloom1, uv, 1.37)*.18+blur(bloom2, uv, 1.3)*.27+blur(bloom3, uv, 1.4)*.39;
  let raw = textureSampleLevel(src, textureSampler, uv, 0).rgb;
  let x = max(vec3f(0), (raw+glow)*(.99-.94*dot(uv-.5, uv-.5))-.019);
  let toneMapped = x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);
  return vec4f(sqrt(toneMapped)+(hash(v.position.xy)-.5)*.017, 1);
}
`;
