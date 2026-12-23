"use strict";

// Delivery drones that hop between neighbouring rooftops from findRooftops()
// in aircraft.js. Routes, timing and colors come from their own seed.
function createDrones(roofs) {
  const { rand: random } = createRandom(4471);
  const { cyan, pink, gold, lime, red, violet, ice } = palette;
  const TAU = 2 * Math.PI;
  const smooth = (a, b, x) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  // Shortest signed turn from angle a to angle b.
  const turn = (a, b) => ((((b - a) % TAU) + 3 * Math.PI) % TAU) - Math.PI;

  const DRONES = 600,
    HOPS = 5, // rooftops per route, flown out and back
    CRUISE = 8, // metres per second
    CLIMB = 3.2,
    VISIBLE = 260; // drones farther than this are skipped
  const accents = [cyan, pink, gold, lime, violet, ice];
  const shell = [0.32, 0.34, 0.38], dark = [0.06, 0.065, 0.075], box = [0.62, 0.43, 0.24];
  function droneParts(accent) {
    return partList((add) => {
      add(0, 0, 0, 0.5, 0.16, 0.62, shell);
      add(0, 0.1, -0.02, 0.34, 0.06, 0.42, dark);
      for (const a of [-1, 1]) add(0, 0.01, 0, 0.07, 0.05, 1.34, dark, Material.TRAIN_BODY, a * Math.PI / 4);
      for (const u of [-1, 1])
        for (const w of [-1, 1]) {
          add(u * 0.47, 0.03, w * 0.47, 0.11, 0.12, 0.11, dark);
          for (const blade of [0, Math.PI / 2]) add(u * 0.47, 0.1, w * 0.47, 0.44, 0.012, 0.05, dark, Material.TRAIN_BODY, blade, PartKind.ROTOR);
        }
      // Navigation lights: green to starboard, red to port, white ahead, a
      // red tail lamp and a white strobe on top.
      add(0.47, -0.05, 0.47, 0.07, 0.05, 0.07, [0.1, 1.5, 0.35], Material.NEON);
      add(-0.47, -0.05, 0.47, 0.07, 0.05, 0.07, red, Material.NEON);
      add(0, 0, 0.315, 0.2, 0.035, 0.02, [1.3, 1.3, 1.2], Material.NEON);
      add(0, 0.02, -0.315, 0.12, 0.04, 0.02, red, Material.NEON);
      add(0, 0.16, 0, 0.08, 0.05, 0.08, [3, 3, 3], Material.NEON, 0, PartKind.STROBE);
      add(0, -0.085, 0, 0.36, 0.02, 0.05, accent, Material.NEON);
      // A parcel on every other hop, with an accent band.
      add(0, -0.27, 0, 0.36, 0.3, 0.36, box, Material.TRAIN_BODY, 0, PartKind.PACKAGE);
      add(0, -0.27, 0, 0.372, 0.05, 0.372, accent, Material.NEON, 0, PartKind.PACKAGE);
    });
  }

  // Neighbouring rooftops within one lot diagonal.
  const neighbours = roofs.map((a) => roofs.filter((b) => b !== a && Math.hypot(b.X - a.X, b.Z - a.Z) < 1.5 * LOT));
  const drones = [];
  for (let d = 0; d < DRONES; d++) {
    // A short walk over neighbouring roofs, preferring unvisited ones.
    const route = [roofs[Math.floor(random() * roofs.length)]];
    while (route.length < HOPS) {
      const here = route[route.length - 1];
      const options = neighbours[here.index];
      const fresh = options.filter((r) => !route.includes(r));
      const pool = fresh.length ? fresh : options;
      if (!pool.length) break;
      route.push(pool[Math.floor(random() * pool.length)]);
    }
    // Fly out and back. Each drone keeps its own spot over every roof, so two
    // drones rarely hover in the same place.
    const angle = TAU * random(), reach = 1 + 2.5 * random(), lift = 1.5 * random();
    const spot = (r) => ({ x: r.x + reach * Math.cos(angle), y: r.y + lift, z: r.z + reach * Math.sin(angle) });
    const stops = route.concat(route.slice(1, -1).reverse()).map(spot);
    const legs = [];
    let clock = 0;
    for (let i = 0; i < stops.length && route.length > 1; i++) {
      const a = stops[i], b = stops[(i + 1) % stops.length];
      const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz);
      const cruise = Math.max(a.y, b.y) + 7 + 4 * random();
      const up = (cruise - a.y) / CLIMB + 0.8, down = (cruise - b.y) / CLIMB + 0.8;
      const across = distance / CRUISE + 1.5;
      const pause = 2 + 5 * random();
      legs.push({ start: clock, a, b, cruise, up, down, flight: up + across + down, pause,
        heading: Math.atan2(dx, dz), distance, carry: (i + d) % 2 === 0 });
      clock += up + across + down + pause;
    }
    if (!legs.length) continue;
    drones.push({ legs, cycle: clock, phase: random() * clock, parts: droneParts(accents[Math.floor(random() * accents.length)]), seed: random() });
  }
  const capacity = drones.reduce((n, d) => n + d.parts.length / PART_FLOATS, 0);

  // Write every drone near the eye at (eyeX, eyeZ) for scene time `time`,
  // starting at float offset `n`, and return the next offset.
  function write(target, n, time, eyeX, eyeZ) {
    for (let d = 0; d < drones.length; d++) {
      const drone = drones[d], legs = drone.legs;
      const clock = (time + drone.phase) % drone.cycle;
      let index = legs.length - 1;
      while (index > 0 && legs[index].start > clock) index--;
      const leg = legs[index], prev = legs[(index + legs.length - 1) % legs.length];
      const t = clock - leg.start;
      let x, y, z, heading, slope = 0;
      if (t < leg.flight) {
        const { a, b, cruise, up, down, flight } = leg;
        const h = smooth(up * 0.6, flight - down * 0.6, t);
        x = a.x + (b.x - a.x) * h;
        z = a.z + (b.z - a.z) * h;
        y = cruise - (cruise - a.y) * (1 - smooth(0, up, t)) - (cruise - b.y) * smooth(flight - down, flight, t);
        heading = prev.heading + turn(prev.heading, leg.heading) * smooth(0, up * 0.8, t);
        // Lean forward with ground speed, a numeric derivative of h.
        const speed = (smooth(up * 0.6, flight - down * 0.6, t + 0.05) - h) * 20 * leg.distance;
        slope = -0.028 * speed;
      } else {
        x = leg.b.x;
        y = leg.b.y;
        z = leg.b.z;
        heading = leg.heading;
      }
      if (Math.abs(x - eyeX) > VISIBLE || Math.abs(z - eyeZ) > VISIBLE) continue;
      y += 0.06 * Math.sin(time * 2.3 + drone.seed * 40);
      n = writeCraft(target, n, drone.parts, x, y, z, heading, slope, drone.seed, time, leg.carry);
    }
    return n;
  }

  return { capacity, write };
}
