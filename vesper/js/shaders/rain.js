"use strict";

const rainWGSL = `
// Rain. Streaks wrap through a box that follows the eye, so drops stay put
// in the world while the camera moves. The scene light tints them like the
// facades in \`surface\`, brighter near the neon at street level.
const RAIN_BOX = vec3f(40., 24., 40.);
const RAIN_FALL = vec3f(1.1, -10.5, .6); // metres per second, with a light wind
const RAIN_EXPOSURE = .065; // streak length in seconds of fall
// World width of one pixel per metre of view depth.
const PIXEL = 2./(FOCAL*CANVAS.y);
fn cityGlow(p: vec3f) -> vec3f {
  let light = mix(vec3f(.026, .39, .59), vec3f(.72, .035, .22), smoothstep(-.8, .8, sin(p.x*.37+p.z*.27)));
  return vec3f(.2, .26, .36)+light*(.5+1.4*exp(-abs(p.y-3.7)*.3));
}
struct Streak {
  @builtin(position) position: vec4f,
  @location(0) shape: vec2f,
  @location(1) color: vec3f,
}

// Corner 0..3 of a quad from head to tail, as two triangles.
fn ribbon(i: u32) -> vec2f {
  let k = array(0, 1, 2, 2, 1, 3)[i];
  return vec2f(f32(2*(k%2)-1), f32(k/2));
}
@vertex fn rain(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Streak {
  let seed = vec2f(f32(n%181u), f32(n/181u))+.5;
  let start = vec3f(hash(seed), hash(seed+vec2f(17.3, 5.1)), hash(seed+vec2f(3.7, 41.9)));
  let fall = RAIN_FALL*(.8+.4*hash(seed+vec2f(9.1, 2.2)));
  let drift = start*RAIN_BOX+fall*cam.eye.w-cam.eye.xyz;
  let view = (fract(drift/RAIN_BOX+.5)-.5)*RAIN_BOX;
  let corner = ribbon(i);
  let depth = dot(view, cam.front.xyz);
  let width = max(.0032, 1.25*PIXEL*max(depth, .1));
  let axis = normalize(fall);
  let side = normalize(cross(axis, view));
  let world = cam.eye.xyz+view-fall*RAIN_EXPOSURE*corner.y+side*width*corner.x;
  // Fade at the edges of the box and right in front of the lens. Distant
  // streaks widen to a pixel, so they dim to keep their brightness per drop.
  let edge = max(max(abs(view.x)/RAIN_BOX.x, abs(view.y)/RAIN_BOX.y), abs(view.z)/RAIN_BOX.z)*2.;
  let fade = (1.-smoothstep(.55, 1., edge))*smoothstep(.35, 1.4, length(view))*.0045/width;
  return Streak(project(world), corner, cityGlow(cam.eye.xyz+view)*fade*.11);
}
@fragment fn rainColor(s: Streak) -> @location(0) vec4f {
  let across = 1.-s.shape.x*s.shape.x;
  return vec4f(s.color*across*(1.-.7*s.shape.y), 0);
}

// Drips hang from the underside of street neon, swell, then fall to the
// ground lit in the tube's color.
@vertex fn drip(@builtin(vertex_index) i: u32, @location(0) originFall: vec4f, @location(1) colorSeed: vec4f) -> Streak {
  let origin = originFall.xyz;
  let seed = colorSeed.w*173.;
  let distanceToEye = distance(origin, cam.eye.xyz);
  if (distanceToEye>42.) { return Streak(); }
  let fallTime = sqrt(originFall.w/4.9);
  let period = fallTime+.4+1.6*hash(vec2f(seed, 1.));
  let clock = fract(cam.eye.w/period+hash(vec2f(seed, 2.)))*period;
  let hang = period-fallTime;
  // While hanging the bead swells. Once released it stretches with speed.
  let t = max(clock-hang, 0.);
  let speed = 9.8*t;
  let size = select(.012+.014*clock/hang, .016, t>0.);
  let height = size+speed*.03;
  let center = origin-vec3f(0, 4.9*t*t+height, 0);
  let corner = ribbon(i);
  let view = center-cam.eye.xyz;
  let depth = max(dot(view, cam.front.xyz), .1);
  let width = max(size, 1.3*PIXEL*depth);
  let side = normalize(cross(vec3f(0, 1, 0), view));
  let world = center+side*width*corner.x+vec3f(0, max(height, width)*(2.*corner.y-1.), 0);
  let fade = (1.-smoothstep(28., 42., distanceToEye))*size/width;
  return Streak(project(world), vec2f(corner.x, 2.*corner.y-1.), (colorSeed.rgb*2.2+.3)*fade);
}
@fragment fn dripColor(s: Streak) -> @location(0) vec4f {
  let r = dot(s.shape, s.shape);
  if (r>1.) { discard; }
  return vec4f(s.color*(1.-r)*(1.-r), 0);
}
`;
