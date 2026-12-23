"use strict";

const effectsWGSL = `
// Each searchlight is a tapered ribbon facing the eye around its beam axis.
struct Beam {
  @builtin(position) p: vec4f,
  @location(0) offsetHeight: vec2f,
  @location(1) color: vec3f,
  @location(2) @interpolate(flat) rate: f32,
}
fn beamRadius(t:f32, lens:bool)->f32 { return select(.85 + 7.5*t, .075 + .27*t, lens); }
fn hover()->f32 { return .085*sin(cam.eye.w*1.4); }
@vertex fn beam(@builtin(vertex_index) i:u32, @location(0) baseRate:vec4f, @location(1) colorPhase:vec4f)->Beam {
  let origin = baseRate.xyz;
  let phase = colorPhase.w;
  let sway = .42*sin(cam.eye.w*baseRate.w + phase);
  let tilt = select(vec2f(0), vec2f(sway, .22*cos(phase)+.28), baseRate.w > 0.);
  let lens = baseRate.w < 0.;
  let axis = select(vec3f(tilt.x, 1, tilt.y), colorPhase.xyz+vec3f(0, hover(), 0), lens);
  let side = normalize(cross(axis, cam.eye.xyz-origin));
  let corner = array(0, 1, 2, 2, 1, 3)[i];
  let t = f32(corner/2);
  let offset = f32(2*(corner%2)-1)*beamRadius(t, lens);
  let world = origin + axis*(select(150., 1., lens)*t) + side*offset;
  let fade = 1.-smoothstep(90., 285., distance(origin.xz, cam.eye.xz));
  let gold = vec3f(.64, .27, .045)*(1.-smoothstep(50., 130., distance(origin, cam.eye.xyz)));
  return Beam(project(world), vec2f(offset, t), select(colorPhase.rgb*fade, gold, lens), baseRate.w);
}
@fragment fn beamColor(b:Beam)->@location(0) vec4f {
  let t = b.offsetHeight.y;
  let lens = b.rate < 0.;
  let r = b.offsetHeight.x/beamRadius(t, lens);
  let glow = exp(-6.*r*r) + 3.*exp(-28.*r*r-45.*t);
  let falloff = select((1.-t)*(1.-t), 1.-smoothstep(.18, 1., t), lens);
  return vec4f(b.color*glow*falloff, 0);
}

// Park lighting and foliage
struct Garden {
  @builtin(position) p:vec4f, @location(0) normal:vec3f,
  @location(1) local:vec3f, @location(2) tone:f32
}
@vertex fn garden(@location(0) pos:vec3f, @location(1) normal:vec3f, @location(2) tone:f32)->Garden{
  let center=vec3f(${park.x}, select(0., hover(), tone>0.), ${park.z});
  return Garden(project(center+pos), normalize(normal), pos, tone);
}
@fragment fn gardenColor(v:Garden)->@location(0) vec4f{
  let n=normalize(v.normal);
  let light=.5+.5*dot(n, normalize(vec3f(-.6, 1, -.45)));
  let offset=cam.eye.xyz-vec3f(${park.x}, 0, ${park.z})-v.local;
  let dist=length(offset);
  if (v.tone==0. || v.tone < -1.5) {
    let metal=vec3f(.07, .09, .14)*(.28+light*light)+vec3f(.32, .14, .03)*max(n.y, 0.);
    let housing=select(metal, vec3f(3., 1.1, .12), v.tone < -1.5);
    return vec4f(mix(housing, fog(cam.eye.xyz-offset), smoothstep(42., 130., dist)), 1);
  }
  if (v.tone<0.) {
    let leaf=noise(v.local.xz*25.+v.local.y*13.);
    let green=vec3f(.034, .22, .095)*(-v.tone)*(.24+light*light)*(.45+leaf);
    return vec4f(mix(green, fog(cam.eye.xyz-offset), smoothstep(42., 214., dist)), 1);
  }
  let rim=pow(1.-abs(dot(n, normalize(offset))), 2.);
  let scan=.9+.1*sin(v.local.y*158.-cam.eye.w*4.);
  let key=max(dot(n, normalize(vec3f(-.58, .85, -.66))), 0.);
  let gold=vec3f(.94, .43, .114)*(.085+key*key*.85+rim*.85)*v.tone*scan;
  // Keep the expression legible against bright signs behind the projection.
  let face=smoothstep(3.25, 3.65, v.local.y-${projector.ground})*max(-n.z, 0.);
  let opacity=.60+.29*rim+.18*face;
  return vec4f(gold, opacity*(1.-smoothstep(50., 130., dist)));
}
`;
