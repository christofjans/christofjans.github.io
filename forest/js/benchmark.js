"use strict";

ForestWalk.createBenchmark = function (gpu) {
  const { device, createBuffer } = gpu;
  // GPU timing and benchmark reporting
  let timestamps;
  let queryBuffer;
  let readbackBuffer;
  const maxSamples = 30_000;
  const timestampPairBytes = 16;
  const frameTimings = new Float64Array(2 * maxSamples);
  let sampleCount = 0;
  function attach(shadowPass, displayPass) {
    timestamps = device.createQuerySet({
      type: "timestamp",
      count: 2,
    });
    queryBuffer = createBuffer(256, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC);
    readbackBuffer = createBuffer(
      maxSamples * timestampPairBytes,
      GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    );
    shadowPass.timestampWrites = {
      querySet: timestamps,
      beginningOfPassWriteIndex: 0,
    };
    displayPass.timestampWrites = {
      querySet: timestamps,
      endOfPassWriteIndex: 1,
    };
  }

  window.report = async () => {
    await readbackBuffer.mapAsync(GPUMapMode.READ);
    const mappedData = new Float64Array(readbackBuffer.getMappedRange());
    const samples = [];
    const words = new Uint32Array(mappedData.buffer);
    for (let frame = 0; frame < sampleCount; frame++) {
      const offset = 4 * frame;
      samples.push([
        frameTimings[2 * frame],
        frameTimings[2 * frame + 1],
        (4294967296 * (words[offset + 3] - words[offset + 1]) + words[offset + 2] - words[offset]) / 1e6,
      ]);
    }
    return samples;
  };

  function record(encoder, elapsed, frameDuration) {
    frameTimings[2 * sampleCount] = 1e3 * elapsed;
    frameTimings[2 * sampleCount + 1] = frameDuration;
    encoder.resolveQuerySet(timestamps, 0, 2, queryBuffer, 0);
    encoder.copyBufferToBuffer(
      queryBuffer,
      0,
      readbackBuffer,
      timestampPairBytes * sampleCount++,
      timestampPairBytes,
    );
  }

  return { attach, record };
};
