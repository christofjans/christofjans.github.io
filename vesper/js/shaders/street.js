"use strict";

const streetWGSL = `
// Binding 2 is used by the atlas only in the geometry pipelines.
struct Junction {
  widths: vec4f,
  shift: vec2f,
  padding: vec2f,
}

@group(0) @binding(2) var<storage, read> network: array<Junction>;

@fragment fn sky(v: Screen) -> @location(0) vec4f {
  let xy = (v.uv-.5)*vec2f(2./cam.right.w, -2./FOCAL);
  let ray = normalize(cam.front.xyz+xy.x*cam.right.xyz+xy.y*cam.up.xyz);
  return vec4f(mix(vec3f(.073, .091, .18), vec3f(.005, .008, .032), smoothstep(0., .75, ray.y)), 1);
}

struct Terrain {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
}

@vertex fn terrain(@builtin(vertex_index) i: u32) -> Terrain {
  // Snap the patch to world coordinates so its triangles stay fixed during movement.
  let cell = i/6u;
  let corner = array(0u, 1u, 2u, 2u, 1u, 3u)[i%6u];
  let grid = vec2u(cell%TERRAIN_CELLS, cell/TERRAIN_CELLS)+vec2u(corner%2u, corner/2u);
  let xz = (floor(cam.eye.xz/TERRAIN_CELL)+vec2f(grid)-f32(TERRAIN_CELLS/2u))*TERRAIN_CELL;
  let p = vec3f(xz.x, elevation(xz), xz.y);
  return Terrain(project(p), p);
}

// Raindrops land as expanding rings. Each cell of four offset grids holds
// one ring that restarts about once a second and stays inside its cell.
// Returns the radial slope in world XZ and the crest height.
fn ripples(p: vec2f) -> vec3f {
  var slope = vec3f(0);
  for (var layer = 0; layer<4; layer++) {
    let q = p*1.8+f32(layer)*vec2f(.5, .31);
    let id = floor(q)+f32(layer)*vec2f(41., 17.);
    let center = floor(q)+.32+.36*vec2f(hash(id), hash(id+vec2f(5.3, 1.7)));
    let age = fract(cam.eye.w*(.7+.6*hash(id+vec2f(2.9, 8.1)))+hash(id+vec2f(7.4, 3.3)));
    let offset = q-center;
    let r = length(offset);
    let x = (r-.27*age)*16.;
    let envelope = exp(-x*x)*(1.-age)*(1.-age);
    slope += vec3f(offset/max(r, 1e-4)*sin(2.6*x), cos(2.6*x))*envelope;
  }
  return slope;
}

@fragment fn street(v: Terrain) -> @location(0) vec4f {
  let p = v.world;
  let distanceToEye = distance(p, cam.eye.xyz);
  let ray = (p-cam.eye.xyz)/distanceToEye;
  let uvScreen = v.clip.xy/CANVAS;
  let street = streetGrid(p.xz);
  // Bilinear junction displacement, matching roads.offset.
  let uv = clamp(street.xy*INV_LOT+HALF_CELLS, vec2f(0), vec2f(2.*HALF_CELLS));
  let cell = min(vec2u(uv), vec2u(GRID_NODES-2u));
  let i = cell.x+GRID_NODES*cell.y;
  let t = uv-vec2f(cell);
  let g = street.xy+mix(mix(network[i].shift, network[i+1u].shift, t.x),
    mix(network[i+GRID_NODES].shift, network[i+GRID_NODES+1u].shift, t.x), t.y);
  let node = clamp(round(g*INV_LOT), vec2f(-HALF_CELLS), vec2f(HALF_CELLS));
  let w = network[u32(node.x+HALF_CELLS)+GRID_NODES*u32(node.y+HALF_CELLS)].widths;
  let rel = g-node*LOT;
  let grid = abs(rel)/street.zw;
  // Each quadrant has at most two incoming streets. Select by curb
  // distance so the wider road covers the full mouth of a junction.
  let widths = select(w.wz, w.yx, rel.yx>=vec2f(0));
  let margins = select(vec2f(1000), grid-widths, widths>vec2f(0));
  let across = margins.y<margins.x;
  let st = select(g, g.yx, across);
  let a = select(grid.x, grid.y, across);
  let width = select(widths.x, widths.y, across);
  let crossing = select(max(w.x, w.z), max(w.y, w.w), across);
  let b = select(grid.y, grid.x, across);
  let approach = select(b-crossing, 100., crossing==0.);
  let fw = min(fwidth(st)*.55, vec2f(.34))+.0001; let footprint = length(fwidth(p.xz));
  if (distanceToEye>340.) { discard; }
  let coarse = noise(p.xz*1.6);
  let grain = mix(noise(p.xz*104.), .5, smoothstep(.005, .046, footprint));
  let wet = smoothstep(.33, .75, .6*coarse+.26*mix(noise(p.xz*7.), .5, smoothstep(.04, .24, footprint))+.14*grain);
  let rough = (1.-wet*.81)*(.4+.6*smoothstep(0., 14., distanceToEye));
  let rip = mix(noise(p.xz*29.), .5, smoothstep(.012, .13, footprint));
  // Rings show only in puddles and fade before they shrink below a pixel.
  // Farther away, where rings would alias, drops only make the puddles shimmer.
  let near = 1.-smoothstep(.02, .07, footprint);
  let rain = ripples(p.xz)*wet*near;
  let ahead = vec2f(-cam.right.z, cam.right.x);
  let dimples = vec2f(noise(p.xz*5.+vec2f(0, cam.eye.w*9.)), noise(p.xz*5.+vec2f(cam.eye.w*9., 31.)))-.5;
  let delta = vec2f((rip-.5)*.013, (grain-.5)*.065+(rip-.5)*.045+(coarse-.5)*.039)*rough
    +vec2f(dot(rain.xy, cam.right.xz), -dot(rain.xy, ahead))*.022
    +dimples*wet*(1.-near)*(1.-smoothstep(.2, .6, footprint))*.006;
  var reflectionColor = vec3f(0);
  for (var i = -3; i<=3; i++) {
    reflectionColor += textureSampleLevel(mirror, textureSampler, uvScreen+delta+vec2f(0, f32(i)*.004*rough), 0).rgb/7.;
  }
  var paint = vec3f(0);
  let side = width==0. || a>width;
  let tile = abs(fract(g*vec2f(1, 2))-.5);
  var base = vec3f(.014, .019, .027);
  if (side) { base *= select(2.6, .55, max(tile.x, tile.y)>.478); if (width>0. && a<width+.29) { base *= 2.; }}
  // Plazas: pale two-metre stone slabs inside a sidewalk band, framed by a
  // dark ring of radial setts around the centrepiece.
  if (side && a>width+3.2) {
    let lot = clamp(vec2i(floor(g*INV_LOT+HALF_CELLS)), vec2i(0), vec2i(GRID_CELLS-1));
    let n = u32(lot.x*GRID_CELLS+lot.y);
    if (((PLAZAS[n/32u]>>(n%32u))&1u)==1u) {
      let q = g-(vec2f(lot)-HALF_CELLS+.5)*LOT;
      let r = length(q);
      let ring = abs(r-7.9)<.9;
      // Cell coordinates and cell size in metres. The ring has 83 setts
      // around and three courses across, so its joints meet at the seam.
      let cellSize = select(vec2f(2.), vec2f(.0757*r, .6), ring);
      let cells = select(q*.5, vec2f(atan2(q.y, q.x)*13.21, (r-7.)/.6), ring);
      let f = fract(cells);
      let joint = min(f, 1.-f)*cellSize;
      let blur = max(footprint, .002)*1.2;
      let grout = 1.-smoothstep(.035, .035+blur, min(joint.x, joint.y));
      let slab = hash(floor(cells)+vec2f(lot)*17.);
      let stone = select(vec3f(.058, .056, .052), vec3f(.02, .022, .027), ring)*(.82+.36*slab);
      base = mix(stone, stone*.3, grout*(1.-smoothstep(.04, .2, footprint)));
    }
  }
  if (!side && approach>4. && ((a<.16 && a>.051) || abs(a-width+.57)<.075)) { paint = vec3f(.35, .175, .028); }
  let bands = 1.-smoothstep(.211-fw.x, .211+fw.x, abs(fract(st.x*1.28+.23)-.5)/1.28);
  let zebra = bands*(1.-smoothstep(1.6-fw.y, 1.6+fw.y, abs(approach-1.95)))*(1.-smoothstep(width-.35-fw.x, width-.35+fw.x, a));
  let lane = (1.-smoothstep(.065-fw.x, .065+fw.x, min(abs(a-2.8), abs(a-5.6))))*select(0., 1., fract(st.y*.14)<.45 && approach>5. && a<width-1.);
  paint = mix(paint, vec3f(.27, .29, .31), max(zebra, lane));
  if (width>0. && approach>0. && abs(a-width+.21)<.14) { base *= select(.17, .72, fract(st.y*8.)<.69); }
  let drain = length(vec2f(a-width+2., approach-8.));
  if (drain<.46) { base *= select(.24, 1.6, drain>.401 || fract((p.x+p.z)*17.)<.23); paint = vec3f(0); }
  let stain = (.2+.8*grain)*(.4+.6*rip);
  let ground = (base+paint*smoothstep(.18, .47, stain))*stain;
  var col = ground+reflectionColor*(.26+.49*wet)*(1.-.61*abs(ray.y))*select(1., .48, side)*(.64+.65*grain)*(1.+.8*rain.z)
    +vec3f(.014, .02, .03)*max(rain.z, 0.);
  let local=g-vec2f(${park.u}., ${park.v}.);
  if (max(abs(local.x), abs(local.y))<${park.radius}.) {
    let paths = abs(local-1.65*sin(local.yx*.31));
    let edge = min(min(paths.x, paths.y)-1.13, length(local)-4.2);
    let grass = vec3f(.038, .19, .068)*(.24+coarse*.55+rip*.38+grain*.4);
    let gravel = vec3f(.31, .265, .22)*(.19+.44*coarse+grain*grain+.24*rip);
    let width = max(.045, footprint);
    col = mix(gravel, grass, smoothstep(-width, width, edge+.14*(rip-.5)));
    col += vec3f(.32, .13, .025)*exp(-.26*dot(local, local));
  }
  return vec4f(mix(col, fog(p), smoothstep(42., 214., distanceToEye)), 1);
}
`;
