"use strict";

// Strides of 1 + k * step visit every poster when step includes each
// distinct prime factor of the rotation length (for 48 posters, 2 * 3).
function posterStrideStep(count) {
  let step = 1;
  for (let factor = 2; factor <= count; factor++) {
    if (count % factor) continue;
    step *= factor;
    while (count % factor === 0) count /= factor;
  }
  return step;
}

const strideStep = posterStrideStep(Atlas.POSTER_COUNT);
const materialsWGSL = `
// Building surfaces, signs and holograms
@fragment fn surface(v: VertexOutput) -> @location(0) vec4f {
  let p = v.world;
  let distanceToEye = distance(p, cam.eye.xyz);
  var material = i32(round(v.info.x));
  var tint = v.tint.rgb;
  var uv = v.uv;
  var posterSeed = v.tint.w*997.;
  let hull = aerial && material == ${Material.BLIMP};
  // Unroll each flank in metres, with the seam along the crown.
  let flank = vec2f((uv.x-.5)*v.info.y, (abs(uv.y-.5)-.25)*v.info.z);
  let panel = vec2f(abs(flank.x)-8.2, flank.y-.6);
  if (hull && abs(panel.x)<7.8 && abs(panel.y)<4.3) {
    let side = select(-1., 1., uv.y>.5);
    let slot = select(1, 0, flank.x>0.)+select(0, 2, side>0.);
    material = ${Material.POSTER}+array(0, 5, 9, 13)[slot];
    posterSeed += f32(slot)*13.;
    tint = vec3f(1.3, 1.25, 1.35);
    uv = .5+vec2f(flank.x-sign(flank.x)*8.2, panel.y)*vec2f(side/15.6, -1./8.6);
  }
  let unit = uv*select(v.info.yz, vec2f(15.6, 8.6), hull);
  let uvGradient = fwidth(uv);
  let pixelSize = fwidth(v.uv*v.info.yz);
  // Sloped faces keep unit window spacing along their horizontal edge.
  let across = select(v.normal.xz, normalize(v.normal.xz), abs(v.normal.y)>.001 && abs(v.normal.y)<.5);
  let coord = vec2f(dot(p.xz, vec2f(across.y, -across.x)), p.y);
  let st = select(coord, p.xz, abs(v.normal.y)>.5);
  let f = fract(st*vec2f(.5, .33333));
  // Trains and aircraft skip world-space grime, which would slide over them.
  let train = aerial || material == ${Material.TRAIN_BODY} || material == ${Material.TRAIN_WINDOW};
  let grime = select(.34+.4*noise(st*vec2f(3., .31))+.26*hash(floor(st*47.)), .7, train);
  // Aircraft span several bands of the street light, so they see wider ones.
  let band = select(p.x*.37+p.z*.27, p.x*.031+p.z*.023, aerial);
  let light = mix(vec3f(.026, .39, .59), vec3f(.72, .035, .22), smoothstep(-.8, .8, sin(band)));
  let rim = .11+.08*v.normal.y+.04*v.normal.z;
  var color = tint*grime*(vec3f(rim)*.26+light*(.08+.44*exp(-abs(p.y-3.7)*.47)));
  // Above the street glow, aircraft are dark shapes that catch a little of
  // the city's light on their undersides.
  if (aerial) {
    color = tint*(vec3f(.03, .034, .046)+.025*max(v.normal.y, 0.)+light*.045*(.3+max(-v.normal.y, 0.)));
  }
  let edges = min(uv, 1.-uv)*v.info.yz;
  color *= .63+.37*smoothstep(0., .12, min(edges.x, edges.y));
  if (hull && material == ${Material.BLIMP}) {
    let n = normalize(v.normal);
    let grazing = 1.-clamp(dot(n, normalize(cam.eye.xyz-p)), 0., 1.);
    // Satin blue skin, reinforced hoops and a luminous lower belt.
    let seams = abs(fract(flank/vec2f(4., 3.73)+.5)-.5)*vec2f(4., 3.73);
    let joint = 1.-smoothstep(vec2f(.025), vec2f(.065)+pixelSize, seams);
    let hoop = abs(abs(flank.x)-18.);
    color *= (1.-.24*max(joint.x, joint.y))*(.48+.52*smoothstep(.28, .38, hoop));
    color += vec3f(.075, .18, .32)*pow(grazing, 3.)+vec3f(.04, .07, .12)*max(n.y, 0.);
    let belt = abs(flank.y+6.2);
    let width = max(pixelSize.y, .04);
    let stripe = 1.-smoothstep(.02, .10+width, belt);
    color += vec3f(1.65, .009, .31)*(stripe*min(3., .38/width)+.27*exp(-belt*2.));
    let frame = max(abs(panel.x)-7.8, abs(panel.y)-4.3);
    color = mix(vec3f(.006, .012, .023), color, smoothstep(.32, .42, frame));
  } else if (material == ${Material.WINDOWS}) {
    let id = floor(st*vec2f(.5, .33333));
    let facade = floor(v.tint.w*200.);
    var r = hash(id+facade);
    let frame = abs(f-.5);
    let pane = (1.-smoothstep(.36, .405, frame.x))*(1.-smoothstep(.21, .26, frame.y));
    var glow = mix(vec3f(.25, .71, 1), vec3f(1, .49, .21), step(.73, hash(id+7.)));
    var mullion = select(1., .43, fract(f.x*3.)<.09);
    // Apartments are three windows wide. Some switch their lights on and off
    // every few minutes, some watch TV, and some have blinds with people
    // moving behind them.
    let time = cam.eye.w;
    let apartment = vec2f(floor(id.x/3.), id.y)+facade*1.37;
    let household = hash(apartment+.5);
    if (household<.34) {
      let period = 70.+190.*hash(apartment+2.5);
      let epoch = floor(time/period+hash(apartment+3.5));
      r = hash(apartment+epoch*7.31)*(.93+.07*hash(id+facade+9.));
      glow = mix(vec3f(.25, .71, 1), vec3f(1, .49, .21), step(.6, hash(apartment+4.5)));
    } else if (household<.4 && hash(id+facade+11.)<.55) {
      // The screen sits low in the room. Its light jumps at each cut and
      // shimmers between them.
      let seed = hash(id+facade+12.)*91.;
      let shot = floor(time*.45+seed);
      let shimmer = noise(vec2f(time*9., seed));
      let picture = (.15+.85*shimmer*shimmer)*(.3+.7*hash(vec2f(shot, seed)));
      let spill = exp(-3.*abs(f.x-.35-.3*hash(vec2f(seed, 1.))))*(1.3-f.y);
      glow = mix(vec3f(.08, .22, 1), vec3f(.45, .65, 1), .6*hash(vec2f(shot+.5, seed)))*picture*spill*.6;
      r = 1.;
      mullion = 1.;
    } else if (household>.955 && hash(id+facade+14.)<.5) {
      // Warm light diffused through slatted blinds, with a figure who drifts
      // across the room and sometimes leaves it.
      let seed = hash(id+facade+13.)*50.;
      let x = (f.x-.5-.5*sin(time*(.09+.05*hash(vec2f(seed, 1.)))+seed))*2.;
      let y = f.y*3.;
      // The lamp behind the figure enlarges and softens its shadow.
      let head = length(vec2f(x, y-1.86))-.17;
      let torso = length(max(abs(vec2f(x, y-1.05))-vec2f(.19, .55), vec2f(0)))-.12;
      let soft = .07+pixelSize.y;
      let person = 1.-smoothstep(-soft, soft, min(head, torso));
      let slats = .82+.18*smoothstep(.2, .5, abs(fract(y*11.)-.5))*(1.-smoothstep(.02, .06, pixelSize.y));
      glow = vec3f(1, .62, .32)*slats*(1.-.78*person)*(.24+.18*hash(vec2f(seed, 2.)));
      r = 1.;
      mullion = 1.;
    }
    color *= select(.51, 1., min(f.x, f.y)>.015);
    if (abs(v.normal.y)<.5) {
      color = mix(color, vec3f(.004, .011, .019)+glow*pow(r, 6.)*(.14+.94*f.y)*mullion, pane);
    }
  } else if (material == ${Material.NEON}) { color = tint*3.5; }
  else if (material == ${Material.GRILLE}) { color*=.6+.4*cos(unit.y*67.); }
  else if (material == ${Material.TRAIN_WINDOW}) {
    // Panes about 1.6 m wide with dark mullions and a lit interior. A few
    // panes dim briefly, like failing tubes.
    let cell = floor(unit.x/1.6);
    let pane = abs(fract(unit.x/1.6)-.5);
    let glazing = (1.-smoothstep(.41, .46, pane))*(1.-smoothstep(.36, .44, abs(uv.y-.5)));
    let seed = v.tint.w*311.;
    let lit = .6+.4*hash(vec2f(cell, seed));
    let flicker = 1.-.45*step(.97, hash(vec2f(cell+seed, floor(cam.eye.w*6.))));
    color = mix(vec3f(.006, .008, .012), tint*(.35+.5*uv.y)*lit*flicker, glazing);
  }
  else if (material >= ${Material.VERTICAL_SIGN} && (hull || abs(v.normal.y)<.1) && v.info.y>.48) {
    var layer = material - ${Material.VERTICAL_SIGN};
    var power = 1.;
    let seed = posterSeed;

    let time = cam.eye.w;
    if ((material >= ${Material.POSTER} && material < ${Material.STOREFRONT}) || material >= ${Material.HOLOGRAM}) {
      let isHologram = material >= ${Material.HOLOGRAM};
      let interval = mix(6., 14., hash(vec2f(seed, 1.)))+select(0., 2., isHologram);
      let clock = time/interval+hash(vec2f(seed, 2.));
      let cycles = v.tint.w<select(.4, .5, isHologram);
      // A stride coprime with ${Atlas.POSTER_COUNT} visits every poster before repeating.
      let stride = ${strideStep} * i32(hash(vec2f(seed, 3.)) * ${Atlas.POSTER_COUNT / strideStep}.) + 1;
      var slot = select(0, i32(floor(clock)), cycles);
      if (isHologram && cycles) {
        let sweep = fract(clock)*interval/.32;
        let row = floor(uv.y*128.);
        let edge = .8*uv.y+.2*hash(vec2f(seed, row));
        if (sweep<edge) { slot+=${Atlas.POSTER_COUNT - 1}; }
        power = .65+.35*smoothstep(0., .055, abs(sweep-edge));
      }
      let base = select(material - ${Material.POSTER}, material - ${Material.HOLOGRAM}, isHologram)
        + ${VARIANTS} * i32(hash(vec2f(seed, 4.)) * ${Math.ceil(Atlas.POSTER_COUNT / VARIANTS)}.);
      let poster = (base+slot*stride)%${Atlas.POSTER_COUNT};
      // Skip the storefronts between painted posters and campaigns.
      layer = poster + select(${Atlas.POSTER}, ${Atlas.CAMPAIGN - VARIANTS}, poster >= ${VARIANTS});
    }
    // Neon signs and LED posters can flicker. Storefronts and holograms stay steady.
    let led = material >= ${Material.POSTER} && material < ${Material.STOREFRONT};
    if (material < ${Material.STOREFRONT} && hash(vec2f(seed, 5.))<select(.30, .45, led)) {
      // LED posters flicker about 10% of the time overall: .45 * .90 * .49 / 2.
      let period = select(4., 2., led);
      let tick = time+hash(vec2f(seed, 6.))*period;
      let block = floor(tick/period);
      let event = hash(vec2f(seed+7., block));
      let age = tick-block*period-hash(vec2f(seed+8., block))*select(3.5, 1.24, led);
      let duration = select(.12+event*.34, .22+event*.60, led);
      if (event<select(.72, .90, led) && age>=0. && age<duration) {
        power = .18+.77*hash(vec2f(seed+block, floor(age*22.)));
      }
    }
    let mask = textureSampleGrad(ads, textureSampler, uv, layer, vec2f(uvGradient.x, 0), vec2f(0, uvGradient.y)).r*power;
    let lines = .88+.12*cos(unit.y*108.)*(1.-smoothstep(.009, .032, pixelSize.y));
    if (material >= ${Material.HOLOGRAM}) {
      let wave = fract(uv.y+cam.eye.w*.19);
      let alpha = mask*(.66+.32*cos(unit.y*56.))+.043+.09*exp(-wave*30.);
      return vec4f(tint*alpha*(1.-smoothstep(110., 170., distanceToEye))*2.8*exp(-distanceToEye*.014), 0);
    }
    color = color*.36+tint*mask*lines*select(2.25, .53, material >= ${Material.STOREFRONT})+vec3f(.08)*mask*mask;
  }
  var haze = 1.-(1.-smoothstep(153., 197., distanceToEye))*exp(-distanceToEye*(.008+.005*exp(-p.y*.055)));
  if (aerial) { haze = 1.-exp(-distanceToEye*(.0045+.005*exp(-p.y*.055))); }
  return vec4f(mix(color, fog(p), haze), 1);
}
`;
