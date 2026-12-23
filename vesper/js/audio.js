"use strict";

// Procedural Web Audio: rain hiss and patter, a low city hum, a whoosh as
// trains pass, buzz from nearby signs and distant sirens. Everything comes
// from oscillators and noise, so nothing is fetched. Browsers only start audio
// after a gesture, so the graph is built on the first click or key press.
// M toggles mute. Sound uses its own fixed seed and never touches the scene.

// Each sign emitter: x, y, z and loudness weight.
const SIGN_FLOATS = 4,
  SIGN_CELL = 16; // spatial hash cell size in metres

function createAudio({ data, instanceFloatCount }, trains) {
  const { rand } = createRandom(5113);
  const { exp, hypot, max, min, sin, cos, floor } = Math;

  // Lit signs from the city instances, bucketed by cell.
  const cells = new Map();
  const cellKey = (i, j) => i * 4096 + j;
  forEachInstance(data, instanceFloatCount, (i) => {
    const material = data[i + Instance.MATERIAL];
    const weight =
      material === Material.NEON ? 0.6
      : material >= Material.HOLOGRAM ? 1.4
      : material >= Material.VERTICAL_SIGN && material < Material.POSTER ? 1
      : 0;
    const x = data[i + Instance.X], y = data[i + Instance.Y], z = data[i + Instance.Z];
    if (!weight || y - elevation(x, z) > 30) return;
    const key = cellKey(floor(x / SIGN_CELL), floor(z / SIGN_CELL));
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = []));
    cell.push(x, y, z, weight);
  });
  for (const [key, cell] of cells) cells.set(key, new Float32Array(cell));

  let context = null, master, muted = false, nodes;

  function noiseBuffer(seconds, brown) {
    const length = floor(context.sampleRate * seconds),
      buffer = context.createBuffer(2, length, context.sampleRate);
    for (let c = 0; c < 2; c++) {
      const samples = buffer.getChannelData(c);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = rand() * 2 - 1;
        samples[i] = brown ? (last = (last + 0.02 * white) / 1.02) * 3.5 : white;
      }
    }
    return buffer;
  }

  function loop(buffer, offset = 0) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(0, offset);
    return source;
  }

  // Chain nodes left to right and return the last one.
  const chain = (...list) => list.reduce((a, b) => (a.connect(b), b));
  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(context, { type, frequency, Q });
  const gain = (value) => new GainNode(context, { gain: value });
  const oscillator = (type, frequency) => {
    const node = new OscillatorNode(context, { type, frequency });
    node.start();
    return node;
  };

  function build() {
    context = new AudioContext();
    master = gain(0);
    master.connect(context.destination);
    master.gain.setTargetAtTime(muted ? 0 : 0.8, context.currentTime, 1.5);
    const white = noiseBuffer(3),
      brown = noiseBuffer(5, true);

    // Rain: a bright hiss over a softer, darker wash, slightly decorrelated.
    chain(loop(white), filter("highpass", 1200), filter("lowpass", 9000), gain(0.11), master);
    chain(loop(white, 1.3), filter("bandpass", 600, 0.5), gain(0.07), master);

    // City hum: mains drone, distant traffic rumble and a slow swell.
    // chain() returns its last node, so each bus is created before it is fed.
    const hum = filter("lowpass", 220);
    chain(hum, gain(0.12), master);
    for (const [frequency, level] of [[50, 0.5], [100.4, 0.25], [149.7, 0.1]])
      chain(oscillator("sawtooth", frequency), gain(level), hum);
    const rumble = gain(0.9);
    chain(loop(brown), filter("lowpass", 160), rumble, hum);
    chain(oscillator("sine", 0.07), gain(0.35), rumble.gain);

    // Sign buzz: a 120 Hz neon whine with a few harmonics, panned toward the
    // nearest signs. Its level follows distance each frame.
    const buzzPan = new StereoPannerNode(context),
      buzzLevel = gain(0),
      buzz = filter("bandpass", 1400, 0.6);
    chain(buzz, buzzLevel, buzzPan, master);
    chain(oscillator("sawtooth", 120), gain(0.5), buzz);
    chain(oscillator("square", 240.6), gain(0.12), buzz);
    chain(loop(white, 0.4), filter("bandpass", 3600, 3), gain(0.4), buzz);

    // Train whoosh: noise through a sweeping band, plus a low rumble.
    const trainPan = new StereoPannerNode(context),
      trainLevel = gain(0),
      whoosh = filter("bandpass", 400, 0.8);
    chain(trainLevel, trainPan, master);
    chain(loop(white, 2.1), whoosh, trainLevel);
    chain(loop(brown, 1.7), filter("lowpass", 120), gain(1.6), trainLevel);
    chain(oscillator("triangle", 46), gain(0.18), trainLevel);

    // Sirens share a slapback echo off the towers.
    const echo = new DelayNode(context, { delayTime: 0.21 });
    chain(echo, filter("lowpass", 1800), gain(0.35), echo);
    echo.connect(master);

    nodes = { buzzLevel, buzzPan, trainLevel, trainPan, whoosh, echo, nextSiren: context.currentTime + 8, previousTrain: 0 };
  }

  // One siren drifting across the distance: a wail or a yelp, filtered by
  // distance, with a slight pitch drop as it passes.
  function siren(now) {
    const duration = 9 + 8 * rand(),
      yelp = rand() < 0.35,
      base = 650 + 150 * rand();
    const tone = new OscillatorNode(context, { type: "triangle", frequency: base });
    const lfo = new OscillatorNode(context, { type: yelp ? "triangle" : "sine", frequency: yelp ? 3.2 : 0.22 + 0.1 * rand() });
    chain(lfo, gain(base * 0.45), tone.frequency);
    tone.detune.setValueAtTime(40, now);
    tone.detune.linearRampToValueAtTime(-80, now + duration);
    const level = gain(0),
      pan = new StereoPannerNode(context, { pan: rand() * 2 - 1 }),
      muffle = filter("lowpass", 900 + 1600 * rand());
    chain(tone, muffle, level, pan);
    pan.connect(master);
    pan.connect(nodes.echo);
    const peak = 0.03 + 0.03 * rand();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(peak, now + duration * 0.45);
    level.gain.linearRampToValueAtTime(0, now + duration);
    pan.pan.linearRampToValueAtTime(rand() * 2 - 1, now + duration);
    for (const node of [tone, lfo]) {
      node.start(now);
      node.stop(now + duration + 0.1);
    }
    tone.onended = () => [tone, lfo, muffle, level, pan].forEach((node) => node.disconnect());
  }

  // Pan from -1 to 1 for a source offset (dx, dz) from a listener facing yaw.
  const panFor = (dx, dz, yaw, distance) => max(-1, min(1, (dx * cos(yaw) - dz * sin(yaw)) / max(distance, 1)));

  function update(state) {
    if (!nodes || context.state !== "running") return;
    const now = context.currentTime,
      { x, y, z, yaw } = state;

    // Signs within reach, weighted by inverse square falloff.
    let loudness = 0, side = 0;
    const ci = floor(x / SIGN_CELL), cj = floor(z / SIGN_CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const cell = cells.get(cellKey(i, j));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += SIGN_FLOATS) {
          const dx = cell[k] - x, dy = cell[k + 1] - y, dz = cell[k + 2] - z;
          const distance = hypot(dx, dy, dz);
          const contribution = cell[k + 3] / (1 + distance * distance * 0.25);
          loudness += contribution;
          side += contribution * panFor(dx, dz, yaw, distance);
        }
      }
    // Neon flickers: let the level jitter a little each frame.
    const flicker = 0.85 + 0.3 * rand();
    nodes.buzzLevel.gain.setTargetAtTime(0.05 * (1 - exp(-loudness)) * flicker, now, 0.04);
    nodes.buzzPan.pan.setTargetAtTime(loudness > 0 ? side / loudness : 0, now, 0.1);

    // Trains: sum every car's contribution; brighten the band as they near.
    let train = 0, trainSide = 0;
    for (let c = 0; c < trains.carCount; c++) {
      const dx = trains.centres[2 * c] - x, dz = trains.centres[2 * c + 1] - z, dy = 13 - y;
      const distance = hypot(dx, dy, dz);
      if (distance > 150) continue;
      const contribution = 1 / (1 + (distance / 20) ** 3);
      train += contribution;
      trainSide += contribution * panFor(dx, dz, yaw, distance);
    }
    const near = 1 - exp(-train * 1.5);
    // Closing in raises the pitch of the band, receding lowers it.
    const approach = max(-1, min(1, (train - nodes.previousTrain) * 40));
    nodes.previousTrain = train;
    nodes.trainLevel.gain.setTargetAtTime(0.5 * near, now, 0.08);
    nodes.trainPan.pan.setTargetAtTime(train > 0 ? trainSide / train : 0, now, 0.08);
    nodes.whoosh.frequency.setTargetAtTime(250 + 1500 * near * (1 + 0.35 * approach), now, 0.1);

    if (now > nodes.nextSiren) {
      siren(now);
      nodes.nextSiren = now + 18 + 30 * rand();
    }
  }

  function start() {
    if (!context) build();
    if (context.state === "suspended" && !document.hidden) context.resume();
  }

  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, start);
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyM" || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !context) return;
    muted = !muted;
    master.gain.setTargetAtTime(muted ? 0 : 0.8, context.currentTime, 0.1);
  });
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  return { update };
}
