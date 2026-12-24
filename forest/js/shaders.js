"use strict";

ForestWalk.createShader = async function (
  { device, renderWidth, renderHeight },
  { lakeHalfSize, gridCells, portal },
  grids,
  sampleCount,
) {
  const uniforms = `
struct CameraUniforms {
    eye: vec4f,
    right: vec4f,
    up: vec4f,
    forward: vec4f,
    previousEye: vec4f,
    previousRight: vec4f,
    previousUp: vec4f,
    previousForward: vec4f
}
@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var materialMaps: texture_2d_array<f32>;
@group(0) @binding(2) var materialSampler: sampler;
@group(0) @binding(3) var heights: texture_2d<f32>;
@group(0) @binding(4) var shadowMap: texture_depth_2d;
@group(0) @binding(5) var shadowSampler: sampler_comparison;
@group(0) @binding(6) var resolvedFrame: texture_2d<f32>;
@group(0) @binding(7) var sceneDepth: texture_depth_multisampled_2d;
@group(0) @binding(10) var sceneColor: texture_multisampled_2d<f32>;
@group(0) @binding(8) var previousFrame: texture_2d<f32>;
@group(0) @binding(9) var linearSampler: sampler;
${Object.entries(ForestWalk.materialIds)
  .map(([name, id]) => "const MAT_" + name + " = " + id + ";")
  .join("\n")}
const sun = vec3f(.46, .816, -.35);
`;

  const common = `
fn hash(p: vec2f) -> f32 {
    var v = fract(p.xyx * vec3f(.1031, .103, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
}

fn noise(p: vec2f) -> f32 {
    let i = floor(p);
    let t = smoothstep(vec2f(0), vec2f(1), fract(p));
    return mix(mix(hash(i), hash(i + vec2f(1, 0)), t.x), mix(hash(i + vec2f(0, 1)), hash(i + 1.), t.x), t.y);
}

fn ground(p: vec2f) -> f32 {
    let q = p * 2. + 1024.;
    let b = vec2i(floor(q));
    let f = fract(q);
    return mix(mix(textureLoad(heights, b, 0).x, textureLoad(heights, b + vec2i(1, 0), 0).x, f.x), mix(textureLoad(heights, b + vec2i(0, 1), 0).x, textureLoad(heights, b + 1, 0).x, f.x), f.y);
}

fn shadowCoordinates(p: vec3f) -> vec3f {
    return vec3f((p.xz - p.y * sun.xz / sun.y - floor(camera.eye.xz / 4.) * 4.) / 104. + .5, .7 - p.y * .01);
}

fn project(p: vec3f) -> vec4f {
    let d = p - camera.eye.xyz;
    let z = dot(d, camera.forward.xyz);
    return vec4f(dot(d, camera.right.xyz) * .9 + z * camera.right.w, dot(d, camera.up.xyz) * 1.6 + z * camera.up.w, .055, z);
}

// info.x identifies the material. The other components carry per-material shading data.
struct VertexOutput {
    @builtin(position)pos: vec4f,
    @location(0)p: vec3f,
    @location(1)uv: vec2f,
    @location(2)info: vec4f
}
`;

  const treeShader = `
const portalCenter = vec2f(${portal.x}, ${portal.z});

fn tree(v: vec3f, t: vec2f, b: vec3f, m: vec4f) -> VertexOutput {
    let k = select(m.w * 37., 0., b.x == MAT_ROCK || b.x == MAT_STONE);
    let rot = mat2x2f(cos(k), sin(k), -sin(k), cos(k));
    let x = rot * v.xz * m.w + m.xz;
    var p = vec3f(x.x, v.y * m.w + m.y, x.y);
    if (b.x < MAT_GRASS) {
        p.x += .055 * (1. - smoothstep(16., 47., distance(p, camera.eye.xyz))) * sin(camera.eye.w * 1.35 + p.z + p.x * .57) * (1. - t.y);
    }
    return VertexOutput(project(p), p, t, vec4f(b.x, rot * b.yz, v.y * .024 + fract(k) * .23));
}

@vertex fn wood(@location(0)v: vec3f, @location(1)t: vec2f, @location(2)b: vec3f, @location(3)m: vec4f) -> VertexOutput {
    return tree(v, t, b, m);
}

@vertex fn shadowTree(@location(0)v: vec3f, @location(1)t: vec2f, @location(2)b: vec3f, @location(3)m: vec4f) -> VertexOutput {
    var o = tree(v, t, b, m);
    let l = shadowCoordinates(o.p);
    o.pos = vec4f(l.x * 2. - 1., 1. - 2. * l.y, l.z, 1.);
    return o;
}

@fragment fn mask(o: VertexOutput) {
    if (textureSample(materialMaps, materialSampler, o.uv, min(i32(o.info.x + .5), MAT_BARK)).a < .46 && o.info.x != MAT_STONE) {
        discard;
    }
}
`;

  const terrainShader = `
@vertex fn land(@builtin(vertex_index)i: u32) -> VertexOutput {
    let x = vec2f(f32(i % ${gridCells + 1}u), f32(i / ${gridCells + 1}u)) - ${gridCells / 2}.;
    let q = floor(camera.eye.xz * 2.) * .5 + x * (.5 + max(0., max(abs(x.x), abs(x.y)) - 180.) * .003);
    let p = vec3f(q.x, ground(q), q.y);
    return VertexOutput(project(p), p, q, vec4f(MAT_LAND, 0, 0, 0));
}

@vertex fn water(@builtin(vertex_index)i: u32) -> VertexOutput {
    let p = vec3f(f32(i % 2u) * 2. - 1., 0, f32(i / 2u) * 2. - 1.) * ${lakeHalfSize}.;
    return VertexOutput(project(p), p, p.xz, vec4f(MAT_WATER, 0, 0, 0));
}
`;

  const groundCover = `
fn vegetationCover(q: vec2f) -> f32 {
    return smoothstep(${portal.clearing}., ${portal.clearing + 1.5}, distance(q, portalCenter));
}

@vertex fn blade(@builtin(vertex_index)i: u32, @builtin(instance_index)j: u32) -> VertexOutput {
    let far = j >= ${grids.nearGrass ** 2}u;
    let m = select(j, j - ${grids.nearGrass ** 2}u, far);
    let cell = vec2f(f32(m % ${grids.farGrass}u), f32(m / ${grids.farGrass}u));
    let stepB = select(.066, .182, far);
    let cells = select(${grids.nearGrass}., ${grids.farGrass}., far);
    let b = floor(camera.eye.xz / stepB) - cells * .5;
    let grid = select(vec2f(f32(j % ${grids.nearGrass}u), f32(j / ${grids.nearGrass}u)), cell, far);
    let id = grid + ceil((b - grid) / cells) * cells;
    let seed = hash(id + 7.);
    let t = hash(id + 33.);
    let q = (id + vec2f(seed, t)) * stepB;
    let y = ground(q);
    let dist = distance(camera.eye.xz, q);
    let turf = noise(q * .94);
    let shore = length(q) < 30.;
    let scale = vegetationCover(q) * select(1., smoothstep(-.135, .27, y + .21 * (turf - .5)), shore);
    let size = (.16 + .43 * turf) * (.52 + .65 * hash(id)) * scale * select(1. - smoothstep(15., 23., dist), smoothstep(11., 20., dist) * (1. - smoothstep(58., 90., dist)), far);
    let sway = .22 * sin(q.x * .89 + q.y * .62 + camera.eye.w * 1.86);
    let off = select(vec2f(t - .5, seed - .5) * select(-.042, .042, i == 1u) * select(1., 2.8, far), size * vec2f(sway + .54 * (seed - .5), .65 * (t - .5)), i == 2u);
    let p = vec3f(q.x + off.x, y - .043 + select(0., size, i == 2u), q.y + off.y);
    return VertexOutput(project(p), p, vec2f(0., select(1., 0., i == 2u)), vec4f(MAT_BLADE, seed, t, turf));
}

@vertex fn herbs(@builtin(vertex_index)i: u32, @builtin(instance_index)j: u32) -> VertexOutput {
    let near = j < ${grids.nearHerbs ** 2}u;
    let n = select(${grids.farHerbs}u, ${grids.nearHerbs}u, near);
    let stepSize = select(.68, .214, near);
    let cell = vec2f(f32(j % n), f32((j / n) % n));
    let b = floor(camera.eye.xz / stepSize) - f32(n) * .5;
    let id = cell + ceil((b - cell) / f32(n)) * f32(n);
    let seed = hash(id);
    let q = (id + vec2f(seed, hash(id + 37.))) * stepSize;
    let dist = distance(q, camera.eye.xz);
    let y = ground(q);
    let lush = noise(q * .36);
    let field = noise(q * .11);
    let t = hash(id + 17.);
    let flower = t < .009 + smoothstep(.66, .91, lush) * .13;
    let kind = select(select(f32(MAT_GRASS), f32(MAT_FERN), t > .93 && length(q) > 143.), select(f32(MAT_CLUSTER), f32(MAT_FLOWER), field + seed * .34 < .63), flower);
    let uv = vec2f(f32(i % 2u), f32(i / 2u));
    let s = 1. - uv.y;
    let size = vegetationCover(q) * (.18 + lush * .25 + field * .23) * (.56 + seed * .83) * select(1., 1.55, kind > MAT_GRASS) * select(1., mix(.025, 1.05, smoothstep(.045, .46, y + .14 * (noise(q * 1.1) - .5))), length(q) < 30.);
    let fade = select(smoothstep(14., 27., dist) * (1. - smoothstep(74., 111., dist)), 1. - smoothstep(14., 26., dist), near);
    let theta = hash(id + 71.) * 6.283;
    let right = select(vec2f(cos(theta), sin(theta)), normalize(vec2f(q.y - camera.eye.z, camera.eye.x - q.x)), flower);
    let x = q + vec2f(-right.y, right.x) * size * s * s * (seed - .5) * .67 + right * (uv.x - .5) * size * select(1.24, 1.29, !near) + vec2f(s * s * .093 * sin(camera.eye.w * 1.86 + q.x * .89 + q.y * .62) * size, 0.);
    let p = vec3f(x.x, y - .063 + s * size * fade, x.y);
    var clip = project(p);
    if ((!near && kind == MAT_GRASS) || (length(q) < 30. && y < -.07) || fade == 0.) {
        clip = vec4f(0, 0, -1, 1);
    }
    return VertexOutput(clip, p, uv, vec4f(kind, seed, lush, field));
}
`;

  const lighting = `
fn visibility(p: vec3f) -> f32 {
    let l = shadowCoordinates(p);
    let k = max(abs(l.x - .5), abs(l.y - .5));
    let s = textureSampleCompareLevel(shadowMap, shadowSampler, l.xy, l.z - .001);
    return mix(s, mix(1., .23, smoothstep(143., 158., length(p.xz))), smoothstep(.38, .49, k));
}

fn sky(d: vec3f) -> vec3f {
    let h = max(0., d.y);
    let dotS = max(0., dot(d, sun));
    const cloudVelocity = vec2f(-.018, -.012); // XZ noise units per second, following the grass waves.
    let q = d.xz / (h + .04) * 3. - cloudVelocity * camera.eye.w;
    let cloud = noise(q) + .47 * noise(q * 2.6) + .19 * noise(q * 6.6) + .1 * noise(q * 15.);
    return mix(mix(vec3f(.81, .89, .94), vec3f(.18, .51, .87), sqrt(h)), vec3f(1., .99, .96), smoothstep(.95, 1.34, cloud) * smoothstep(0., .19, h)) + vec3f(1., .86, .6) * (.23 * pow(dotS, 8.) + .63 * pow(dotS, 190.) + 3. * smoothstep(.9998, .99995, dotS));
}

fn shadeWater(position: vec3f, viewRay: vec3f) -> vec4f {
    let surface = position.xz;
    let phase = camera.eye.w * .29;
    let wave = noise(surface * vec2f(3, 12) + phase) + .6 * noise(surface * vec2f(7, 26) - phase) + .4 * noise(surface * 1.8 + phase);
    let reflection = reflect(viewRay, normalize(vec3f(.037 * (noise(surface * 8.) - .5), 1., .069 * (wave - 1.))));
    let depthMix = smoothstep(0., 1.55, -ground(surface) + .22 * (noise(surface * 3.) - .5));
    let hill = .043 + .04 * noise(reflection.xz * 25.) + .016 * noise(reflection.xz * 137.);
    let environment = mix(vec3f(.31, .43, .36), sky(reflection), smoothstep(hill - .009, hill + .012, reflection.y));
    let water = mix(vec3f(.56, .55, .29), vec3f(.055, .36, .39), depthMix);
    let reflectance = .19 + .78 * pow(1. - abs(viewRay.y), 4.);
    let glint = smoothstep(.997, .9999, dot(reflection, sun));
    return vec4f(mix(water, environment, reflectance) + vec3f(glint), 1);
}

fn terrainColor(position: vec3f) -> vec3f {
    let groundXZ = position.xz;
    let grassMix = .45 * noise(groundXZ * .28) + .28 * noise(groundXZ * .099) + .27 * noise(groundXZ * 1.27);
    let detail = noise(groundXZ * 2.) * .21 + noise(groundXZ * 9.) * .24 + noise(groundXZ * 4.2) * .09;
    let color = mix(vec3f(.25, .29, .105), vec3f(.58, .63, .25), grassMix) * (.71 + detail);
    let sand = vec3f(.59, .53, .37) * (.47 + detail + .51 * noise(groundXZ * 42.));
    let grassCoverage = max(smoothstep(27., 29., length(groundXZ)),
                            smoothstep(.08, .38, position.y + detail - .26));
    return mix(sand, color, grassCoverage * vegetationCover(groundXZ));
}

@fragment fn shade(o: VertexOutput) -> @location(0)vec4f {
    let p = o.p;
    let materialId = i32(o.info.x + .5);
    let texel = textureSample(materialMaps, materialSampler, select(o.uv, clamp(o.uv, vec2f(.045), vec2f(.955)), materialId >= MAT_GRASS && materialId <= MAT_FLOWER), min(materialId, MAT_BARK));
    let n = normalize(cross(dpdy(p), dpdx(p)));
    let d = normalize(p - camera.eye.xyz);
    let eyeDistance = distance(p, camera.eye.xyz);
    if (materialId >= MAT_GRASS && materialId <= MAT_FLOWER && o.uv.y < .052) {
        discard;
    }
    if (materialId < MAT_GRASS && distance(o.uv, vec2f(.5)) > .465) {
        discard;
    }
    let threshold = mix(.47, .21, smoothstep(12., 75., eyeDistance));
    if (materialId < MAT_BARK && texel.a < threshold - select(0., .18, materialId < MAT_GRASS)) {
        discard;
    }
    let sunVisibility = visibility(p);
    if (materialId == MAT_WATER) {
        return shadeWater(p, d);
    }
    if (materialId == MAT_BLADE) {
        return vec4f(mix(vec3f(.23, .37, .08), vec3f(.73, .765, .28), o.info.y * .42 + o.info.w * .58) * (.43 + .62 * (1. - o.uv.y)) * (.38 + .72 * sunVisibility), 1);
    }
    if (materialId == MAT_STONE) {
        let uv = p.xz + p.y * vec2f(.72, -.93);
        let grain = .56 + .31 * noise(uv * 3.) + .23 * noise(uv * 37.);
        let light = .44 + .65 * max(0., dot(n, sun)) * sunVisibility;
        let stone = vec3f(.54, .53, .55) * grain * light * o.info.y;
        // Twin violet inlays on the platform.
        let radius = distance(p.xz, portalCenter);
        let line = abs(abs(radius - ${portal.radius - .42}) - .11);
        let inlay = vec3f(.44, .11, .72) * (1. - smoothstep(.018, .043, line));
        return vec4f(stone + inlay, 1);
    }
    if (materialId == MAT_ROCK) {
        return vec4f(vec3f(.51, .463, .36) * o.info.y * (.5 + .59 * abs(dot(n, sun))) * (.81 + .35 * noise(p.xz * 66.)), 1);
    }

    var color = vec3f(0);
    var ambientOcclusion = 1.;
    var lit = sunVisibility;
    if (materialId == MAT_LAND) {
        color = terrainColor(p);
        lit *= .58 + .42 * abs(dot(n, sun));
        ambientOcclusion = mix(.65, 1., smoothstep(1., 24., eyeDistance));
    } else if (materialId == MAT_BARK) {
        let b = noise(p.xz * 6. + p.y * .29);
        let moss = smoothstep(.52, .93, b) * (.7 + .3 * noise(p.xz * 36.));
        color = mix(vec3f(.52, .389, .28), vec3f(.34, .39, .16), moss) * (.04 + texel.r * 1.33 + b * .39 + .22 * noise(p.xz * 32. + p.y * 1.9));
        lit *= max(0., dot(normalize(o.info.yz), sun.xz) * 1.6);
        ambientOcclusion = .71 + .29 * smoothstep(0., 2., p.y - ground(p.xz));
    } else if (materialId < MAT_GRASS) {
        color = mix(vec3f(.23, .435, .14), vec3f(.73, .78, .238), clamp(o.info.w, 0., 1.)) * (.13 + texel.r * 1.14);
        ambientOcclusion = .71 + o.info.w * .55;
        lit *= .95 + .48 * max(0., dot(d, sun));
    } else {
        color = mix(vec3f(.28, .48, .135), vec3f(.69, .69, .28), o.info.w * .72 + o.info.y * .28) * (.27 + texel.r * .98);
        ambientOcclusion = .42 + .72 * (1. - o.uv.y);
        lit *= .68 + .35 * noise(p.xz * 1.6);
        if (materialId == MAT_FERN) {
            color *= vec3f(.61, .83, .65);
        }
        if (materialId > MAT_FERN && texel.r > .86 && (texel.r > texel.g + .014 || texel.b > texel.r + .02 || (texel.r > .93 && texel.g > .8 && texel.b < .5))) {
            color = texel.rgb * 1.02;
            ambientOcclusion = 1.;
        }
    }
    return vec4f(color * ambientOcclusion * (vec3f(.335, .405, .46) + vec3f(.83, .735, .52) * lit), select(1., smoothstep(threshold - .21, threshold + .21, texel.a), materialId < MAT_GRASS));
}
`;

  const resolve = `
@vertex fn screen(@builtin(vertex_index)i: u32) -> @builtin(position)vec4f {
    return vec4f(f32(i % 2u) * 4. - 1., f32(i / 2u) * 4. - 1., 0, 1);
}

// History alpha stores view depth normalized to the scene range.
const HISTORY_DEPTH_SCALE = 450.;
const HISTORY_WEIGHT = .76;

fn reproject(previousOffset: vec3f, previousDepth: f32) -> vec2f {
    let projected = vec2f(dot(previousOffset, camera.previousRight.xyz),
                          dot(previousOffset, camera.previousUp.xyz));
    let jitter = vec2f(camera.previousRight.w, camera.previousUp.w);
    return vec2f(.5) + vec2f(.5, -.5) * (vec2f(.9, 1.6) * projected / previousDepth + jitter);
}

fn historyMatches(uv: vec2f, storedDepth: f32, expectedDepth: f32) -> bool {
    let tolerance = max(.45, expectedDepth * .14);
    return abs(storedDepth * HISTORY_DEPTH_SCALE - expectedDepth) < tolerance
        && all(uv > vec2f(0)) && all(uv < vec2f(1)) && expectedDepth > 0.;
}

fn blendHistory(color: vec3f, ray: vec3f, nearestDepth: f32) -> vec4f {
    let previousOffset = camera.eye.xyz - camera.previousEye.xyz + ray * nearestDepth;
    let previousDepth = dot(previousOffset, camera.previousForward.xyz);
    let previousUV = reproject(previousOffset, previousDepth);
    let history = textureSampleLevel(previousFrame, linearSampler, previousUV, 0.);
    let valid = historyMatches(previousUV, history.a, previousDepth);
    let weight = select(0., HISTORY_WEIGHT, valid);
    return vec4f(mix(color, history.rgb, weight), nearestDepth / HISTORY_DEPTH_SCALE);
}

@fragment fn finish(@builtin(position)p: vec4f) -> @location(0)vec4f {
    let pixel = vec2i(p.xy);
    let uv = p.xy / vec2f(${renderWidth}, ${renderHeight});
    let xy = uv * 2. - 1.;
    let ray = camera.forward.xyz + camera.right.xyz * (xy.x - camera.right.w) / .9 - camera.up.xyz * (xy.y + camera.up.w) / 1.6;
    let viewRay = normalize(ray);
    var nearestDepth = 440.;
    var color = vec3f(0.);
    let forest = smoothstep(148., 185., length(camera.eye.xz));
    let fogDensity = length(ray) * mix(.0034, .018, forest * smoothstep(139., 172., length(camera.eye.xz)));
    let sunDot = max(0., dot(viewRay, sun));
    let haze = mix(vec3f(.69, .79, .825), vec3f(1., .92, .74), pow(sunDot, 4.));
    for (var k = 0; k < ${sampleCount}; k++) {
        let depth = .055 / max(.000125, textureLoad(sceneDepth, pixel, k));
        nearestDepth = min(nearestDepth, depth);
        if (depth > 430.) {
            color += mix(sky(viewRay), haze, forest * .36);
        } else {
            color += mix(haze, textureLoad(sceneColor, pixel, k).rgb, exp(-depth * fogDensity));
        }
    }
    color /= ${sampleCount}.;
    let surfaceDistance = nearestDepth * length(ray);
    let marchLength = min(39., surfaceDistance);
    let rayStep = viewRay * marchLength / 64.;
    var visibleSamples = 0.;
    let jitter = fract(52.982 * fract(dot(p.xy, vec2f(.06711056, .00583715)) + camera.forward.w));
    for (var i = 0; i < 64; i++) {
        let q = shadowCoordinates(camera.eye.xyz + rayStep * (f32(i) + jitter));
        visibleSamples += textureSampleCompareLevel(shadowMap, shadowSampler, q.xy, q.z);
    }
    color += vec3f(1., .885, .62) * forest * (visibleSamples / 64.) * (1. - exp(-marchLength * .053)) * (.068 + .65 * pow(sunDot, 7.));
    color *= 1.04 - .071 * dot(xy, xy);
    return blendHistory(color, ray, nearestDepth);
}
`;

  const display = `
fn drawMinimap(q: vec2f, base: vec3f) -> vec3f {
    let r = length(q);
    if (r > 139.) {
        return base;
    }
    let ink = vec3f(.052, .124, .112);
    let cream = vec3f(1., .961, .796);
    var col = mix(base, ink, .61 * (1. - smoothstep(122., 139., length(q - vec2f(0, 4)))));
    if (r > 126.) {
        return col;
    }
    let eye = camera.eye.xz;
    let scale = 220. / 120.;
    let w = eye + q * scale;
    let d = length(w);
    let grain = noise(w * .14) * .55 + noise(w * .31) * .25 + noise(w * .04) * .2;
    let edge = d - 150. - 6. * sin(w.y * .14) - 4. * cos(w.x * .24) + (grain - .5) * 12.;
    let trees = mix(vec3f(.036, .177, .141), vec3f(.36, .57, .285), grain);
    let meadow = mix(vec3f(.63, .714, .315), vec3f(.91, .87, .52), noise(w * .044) * .72 + grain * .28);
    var m = mix(meadow, trees, smoothstep(-scale, scale, edge));
    if (d < 35.) {
        let h = ground(w);
        let blue = mix(vec3f(.055, .43, .57), vec3f(.327, .827, .842), smoothstep(-4., .2, h));
        m = mix(blue, mix(cream, m, smoothstep(.13, .64, h)), smoothstep(-.13, .16, h));
    }
    let f = vec2f(camera.right.z, -camera.right.x);
    let y = dot(q, f);
    let x = abs(dot(q, camera.right.xz));
    let arrow = max(x * .91 + y * .41 - 4.68, -y - .42 * x - 4.);
    m = mix(m, ink, 1. - smoothstep(2.2, 3.7, arrow));
    m = mix(m, cream, 1. - smoothstep(.6, 1.8, arrow));
    m = mix(m, vec3f(1., .264, .103), 1. - smoothstep(-.65, .45, arrow));
    let limit = 119. - 6.;
    let portalOffset = (portalCenter - eye) / scale;
    let marker = portalOffset * (limit / max(limit, length(portalOffset)));

    // Check the shore at the point on the rim closest to the pond.
    let rimDistance = length(eye) - 119. * scale;
    if (rimDistance > 0.) {
        let towardPond = -normalize(eye);
        if (rimDistance > ${lakeHalfSize}. || ground(-towardPond * rimDistance) > 0.) {
            // Stack aligned dots along their bearing so both remain visible.
            let overlap = distance(marker, towardPond * limit) < 12.;
            let pondRadius = select(limit, length(marker) - 12., overlap);
            let pondDistance = distance(q, towardPond * pondRadius);
            m = mix(m, cream, 1. - smoothstep(5., 6., pondDistance));
            m = mix(m, vec3f(.04, .45, 1.), 1. - smoothstep(3.8, 4.8, pondDistance));
        }
    }
    let dotDistance = distance(q, marker);
    m = mix(m, cream, 1. - smoothstep(5., 6., dotDistance));
    m = mix(m, vec3f(.58, .08, .88), 1. - smoothstep(3.8, 4.8, dotDistance));
    m = mix(m, ink, smoothstep(119., 120., r));
    let ring = abs(r - 122.);
    m = mix(m, cream, 1. - smoothstep(.73, 1.65, ring));
    return mix(m, col, smoothstep(124., 126., r));
}

@fragment fn show(@builtin(position)p: vec4f) -> @location(0)vec4f {
    let pos = vec2i(p.xy);
    var b = textureLoad(resolvedFrame, pos, 0).rgb;
    let avg = (textureLoad(resolvedFrame, pos + vec2i(1, 0), 0).rgb + textureLoad(resolvedFrame, pos - vec2i(1, 0), 0).rgb + textureLoad(resolvedFrame, pos + vec2i(0, 1), 0).rgb + textureLoad(resolvedFrame, pos - vec2i(0, 1), 0).rgb) * .25;
    b = mix(b, avg, smoothstep(.08, .29, length(b - avg)) * .59);
    let c1 = max(vec3f(0), b - .78);
    return vec4f(drawMinimap(p.xy - vec2f(${renderWidth - 162}, ${renderHeight - 162}), b - c1 + c1 / (1. + c1 * 3.) + (hash(p.xy) - .5) / 255.), 1);
}
`;
  const code = [
    uniforms,
    common,
    treeShader,
    terrainShader,
    groundCover,
    lighting,
    resolve,
    display,
  ].join("\n");
  const shader = device.createShaderModule({ code });
  for (const message of (await shader.getCompilationInfo()).messages)
    console.log(message.lineNum, message.message);
  return shader;
};
