"use strict";

window.ForestWalk = {};

ForestWalk.createGPU = async function (canvas, benchmarking) {
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  const device = await adapter.requestDevice({
    requiredFeatures: benchmarking ? ["timestamp-query"] : [],
  });
  const queue = device.queue;
  const context = canvas.getContext("webgpu");
  const canvasFormat = "bgra8unorm";
  const renderWidth = (canvas.width = 2560);
  const renderHeight = (canvas.height = 1440);
  console.log(adapter.info.vendor, adapter.info.architecture);
  let errorCount = 0;
  device.onuncapturederror = (event) => {
    if (errorCount++ < 3) {
      console.log(event.error.message.slice(0, 280));
    }
  };
  context.configure({
    device,
    format: canvasFormat,
  });

  function createBuffer(size, usage) {
    return device.createBuffer({
      size,
      usage,
    });
  }

  function uploadBuffer(data, usage = GPUBufferUsage.VERTEX) {
    const buffer = createBuffer(data.byteLength, GPUBufferUsage.COPY_DST | usage);
    queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  function createTexture(
    width,
    height,
    format = "rgba8unorm",
    usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    layers = 1,
    mipLevels = 1,
  ) {
    return device.createTexture({
      size: [width, height, layers],
      format,
      usage,
      mipLevelCount: mipLevels,
    });
  }

  return {
    device,
    queue,
    context,
    canvasFormat,
    renderWidth,
    renderHeight,
    createBuffer,
    uploadBuffer,
    createTexture,
  };
};
