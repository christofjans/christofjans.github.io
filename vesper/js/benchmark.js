"use strict";

function createBenchmark(device) {
  const capacity = 32768;
  // Each timestamp pair starts at a 256-byte query resolve offset.
  const strideBytes = 256;
  const strideTicks = strideBytes / BigUint64Array.BYTES_PER_ELEMENT;
  const size = capacity * strideBytes;
  const query = device.createQuerySet({ type: "timestamp", count: 2 });
  const resolve = device.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const times = new Float64Array(capacity);
  let first = -1;
  let count = 0;
  let elapsed = 0;

  function attach(firstPass, lastPass) {
    firstPass.timestampWrites = { querySet: query, beginningOfPassWriteIndex: 0 };
    lastPass.timestampWrites = { querySet: query, endOfPassWriteIndex: 1 };
  }

  function flightTime(now) {
    if (now <= 3000) return;
    if (first < 0) first = now;
    elapsed = now - first;
    return elapsed * 0.001;
  }

  function resolveFrame(encoder) {
    if (first < 0) return false;
    times[count] = elapsed;
    encoder.resolveQuerySet(query, 0, 2, resolve, count++ * strideBytes);
    if (elapsed < 60000) return false;
    encoder.copyBufferToBuffer(resolve, 0, read, 0, count * strideBytes);
    return true;
  }

  async function report() {
    await read.mapAsync(GPUMapMode.READ);
    const stamps = new BigUint64Array(read.getMappedRange()),
      log = [];
    for (let i = 0; i < count; i++)
      log.push([times[i], Number(stamps[strideTicks * i + 1] - stamps[strideTicks * i]) / 1e6]);
    window.result = log;
    read.unmap();
  }

  return { attach, flightTime, resolveFrame, report };
}
