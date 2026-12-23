"use strict";

// Monorail trains that ride the lower guideways built in transit.js. Their
// boxes go to a small instance buffer that the renderer refills every frame,
// so they never touch the main seeded sequence or the static city buffer.
/** @returns {VehicleBuffer & {centres: Float32Array, carCount: number}} */
function createTrains() {
  const { rand: random } = createRandom(9241);
  const { cyan, pink, gold, lime, red, violet } = palette;
  const body = [1.25, 1.35, 1.5],
    roof = [0.7, 0.76, 0.84],
    dark = [0.07, 0.08, 0.1],
    glass = [0.9, 0.68, 0.45],
    windscreen = [0.16, 0.24, 0.32],
    headlight = [2.2, 2.1, 1.8],
    taillight = red;
  const CAR = 12, // car body length
    PITCH = 12.6, // car spacing, leaving room for the bellows
    CARS = 4,
    TRAINS = 7,
    SPEED = 14, // metres per second
    NOSE = 1.2; // the cab nose reaches this far past the body
  const lines = transitLines.map((j) => j + GUIDEWAY_SHIFT); // grid z of each guideway
  const trainLength = CARS * PITCH + 2 * NOSE;
  const cycle = 2 * HALF_EXTENT + trainLength;
  const limit = HALF_EXTENT - CAR / 2 - NOSE; // hide cars that would overhang the beam end

  // A world-space lookup table every metre along each guideway.
  const samples = 2 * HALF_EXTENT + 1;
  const tables = lines.map((z) => {
    const table = new Float64Array(samples * 2);
    for (let i = 0; i < samples; i++) {
      const [x, worldZ] = layout.world(i - HALF_EXTENT, z);
      table[2 * i] = x;
      table[2 * i + 1] = worldZ;
    }
    return table;
  });

  // Parts follow partList() in instances.js, with u along the track, w across
  // it and y absolute.
  const carParts = (front, rear, accent, lamps) => partList((add) => {
    // Straddle bogies: an underframe over the beam and skirts down both sides.
    for (const u of [-CAR / 2 + 2.3, CAR / 2 - 2.3]) {
      add(u, 11.64, 0, 3, 0.22, 2.3, dark);
      for (const w of [-1, 1]) add(u, 11.25, w * 1.02, 3.1, 0.9, 0.22, dark);
    }
    add(0, 11.85, 0, CAR - 0.2, 0.2, 2.75, dark); // sill
    add(0, 12.45, 0, CAR, 1.1, 2.9, body); // lower body
    add(0, 13.45, 0, CAR, 0.9, 2.8, body); // window level
    add(0, 14.0, 0, CAR, 0.2, 2.8, roof);
    add(0, 14.15, 0, CAR - 0.3, 0.14, 2.4, roof, Material.TRAIN_BODY, 0, PartKind.STATIC, 0.97);
    for (const u of [-2.8, 2.8]) add(u, 14.35, 0, 2.2, 0.28, 1.3, dark); // roof units
    for (const w of [-1, 1]) {
      const side = w * 1.42;
      add(0, 13.5, side, CAR - 1.4, 0.72, 0.04, glass, Material.TRAIN_WINDOW);
      add(0, 12.92, w * 1.465, CAR, 0.06, 0.02, accent, Material.NEON);
      for (const u of [-3.1, 3.1]) {
        add(u, 12.95, w * 1.47, 1.3, 2.0, 0.03, roof); // door leaf
        add(u, 13.45, w * 1.49, 0.85, 0.7, 0.02, glass, Material.TRAIN_WINDOW);
      }
    }
    // Ends: a tapered cab with a wraparound windscreen, or a gangway bellows.
    for (const [e, cab, lamp] of [[1, front, lamps[0]], [-1, rear, lamps[1]]]) {
      if (cab) {
        add(e * (CAR / 2 + 0.5), 12.6, 0, 1.2, 1.7, 2.9, body, Material.TRAIN_BODY, 0, PartKind.STATIC, 0.6);
        add(e * (CAR / 2 + 0.2), 13.65, 0, 0.9, 0.9, 2.6, windscreen, Material.TRAIN_WINDOW, 0, PartKind.STATIC, 0.55);
        add(e * (CAR / 2 + 0.3), 11.8, 0, 1.4, 0.3, 2.6, dark);
        for (const w of [-1, 1]) add(e * (CAR / 2 + 1.03), 12.3, w * 0.82, 0.06, 0.16, 0.5, lamp, Material.NEON);
        add(e * (CAR / 2 + 0.98), 12.75, 0, 0.06, 0.05, 1.4, accent, Material.NEON);
      } else if (e > 0) {
        add(CAR / 2 + (PITCH - CAR) / 2, 12.95, 0, PITCH - CAR + 0.3, 2.3, 2.3, dark);
      }
    }
  });

  // Lines alternate direction. A train's front cab leads in its direction of travel.
  const trains = [];
  lines.forEach((z, line) => {
    const direction = line % 2 ? -1 : 1;
    for (let t = 0; t < TRAINS; t++) {
      const accent = [cyan, pink, gold, lime, violet][Math.floor(random() * 5)];
      const cars = [];
      for (let k = 0; k < CARS; k++) {
        const u = (k - (CARS - 1) / 2) * PITCH * direction; // k = CARS - 1 leads
        const lead = k === CARS - 1,
          tail = k === 0;
        // Car frames point along +u; flip the cab ends for trains running toward -u.
        const front = direction > 0 ? lead : tail,
          rear = direction > 0 ? tail : lead;
        const lamps = [direction > 0 ? headlight : taillight, direction > 0 ? taillight : headlight];
        cars.push({ u, parts: carParts(front, rear, accent, lamps), seed: random() });
      }
      trains.push({ table: tables[line], direction, phase: (t + line * 0.37) * (cycle / TRAINS), cars });
    }
  });

  const capacity = trains.reduce((n, train) => n + train.cars.reduce((m, car) => m + car.parts.length / PART_FLOATS, 0), 0);
  const data = new Float32Array(capacity * INSTANCE_FLOATS);
  // World x and z of each car drawn by the last update, for audio.js.
  const centres = new Float32Array(trains.length * CARS * 2);
  const result = { data, capacity, update, centres, carCount: 0 };

  // World position along a table at grid x = s, linearly interpolated.
  let pointX = 0, pointZ = 0;
  function point(table, s) {
    const f = Math.min(Math.max(s + HALF_EXTENT, 0), samples - 1.001),
      i = Math.floor(f),
      a = f - i;
    pointX = table[2 * i] + (table[2 * i + 2] - table[2 * i]) * a;
    pointZ = table[2 * i + 1] + (table[2 * i + 3] - table[2 * i + 1]) * a;
  }

  // Fill the instance data for scene time `time` and return the instance count.
  function update(time) {
    let n = 0, cars = 0;
    for (let t = 0; t < trains.length; t++) {
      const train = trains[t];
      const travelled = train.phase + train.direction * SPEED * time;
      const center = (((travelled % cycle) + cycle) % cycle) - cycle / 2;
      for (let c = 0; c < train.cars.length; c++) {
        const car = train.cars[c], parts = car.parts;
        const s = center + car.u;
        if (Math.abs(s) > limit) continue;
        // Align each car with the chord between its ends.
        point(train.table, s - CAR / 2);
        const ax = pointX, az = pointZ;
        point(train.table, s + CAR / 2);
        const dx = pointX - ax, dz = pointZ - az, length = Math.hypot(dx, dz);
        const cos = dx / length, sin = -dz / length;
        const x = (ax + pointX) / 2, z = (az + pointZ) / 2;
        centres[2 * cars] = x;
        centres[2 * cars++ + 1] = z;
        for (let p = 0; p < parts.length; p += PART_FLOATS)
          n = writePart(data, n, parts, p, x, 0, z, cos, sin, 0, car.seed);
      }
    }
    result.carCount = cars;
    return n / INSTANCE_FLOATS;
  }

  return result;
}
