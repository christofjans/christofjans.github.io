"use strict";

ForestWalk.createAudio = function (benchmarking) {
  const { sin } = Math;
  let audio, noise, wind;
  let stride = 0;
  let foot = 0.16;

  function startAudio() {
    if (benchmarking || !window.AudioContext) return;
    if (audio) {
      if (audio.state === "suspended") audio.resume();
      return;
    }
    audio = new AudioContext();
    noise = audio.createBuffer(2, audio.sampleRate * 5, audio.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = noise.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.random() * 2 - 1;
      }
    }

    const breeze = new AudioBufferSourceNode(audio, { buffer: noise, loop: true });
    wind = new BiquadFilterNode(audio, { type: "lowpass", frequency: 300 });
    const volume = new GainNode(audio, { gain: 0 });
    volume.gain.setTargetAtTime(0.18, audio.currentTime, 0.6);
    breeze.connect(wind).connect(volume).connect(audio.destination);
    breeze.start();
  }

  function updateAudio(distance, running) {
    if (!audio) return;
    const now = audio.currentTime;
    wind.frequency.value = 450 + 175 * sin(now * 0.59) + 110 * sin(now * 1.37) + 60 * sin(now * 2.31);
    if (!distance) {
      stride = 0;
      return;
    }
    stride += distance / (running ? 2.55 : 1.8);
    if (stride < 0.25) return;
    stride -= 1;

    // Layer the heel impact with a softer, delayed scuff through leaves.
    foot = -foot;
    const pan = new StereoPannerNode(audio, { pan: foot });
    pan.connect(audio.destination);
    const stepVolume = 0.25 * (running ? 1.25 : 1);
    function burst(delay, frequency, level, duration) {
      const source = new AudioBufferSourceNode(audio, { buffer: noise });
      const filter = new BiquadFilterNode(audio, {
        type: "bandpass",
        frequency: frequency * (0.85 + Math.random() * 0.3),
        Q: 0.85,
      });
      const envelope = new GainNode(audio);
      const start = now + delay;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(level * stepVolume, start + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter).connect(envelope).connect(pan);
      source.start(start, Math.random() * 4, duration);
    }
    burst(0, 125, 1.35, 0.21);
    burst(0.015, 650, 0.34, 0.24);
    burst(0.05 + Math.random() * 0.035, 2400, 0.13, 0.22);
  }

  document.onvisibilitychange = () => {
    if (document.hidden) audio?.suspend();
    else audio?.resume();
  };

  return { startAudio, updateAudio };
};
