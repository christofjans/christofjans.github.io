"use strict";

ForestWalk.createRenderer = async function (
  gpu,
  materialTexture,
  terrain,
  vegetation,
  cameraBytes,
  benchmark,
) {
  const {
    device,
    queue,
    context,
    canvasFormat,
    renderWidth,
    renderHeight,
    createBuffer,
    createTexture,
  } = gpu;
  const { heightTexture, terrainIndexBuffer, indexCount } = terrain;
  const {
    vertexBuffer,
    indexBuffer,
    instanceBuffer,
    batches,
    shadowBatches,
    meshBuffers,
    identityInstance,
    firstRockIndex,
    portalIndexCount,
    rockIndexCount,
    updateInstances,
  } = vegetation;

  const sampleCount = 4;
  const shadowSize = 4096;
  const grids = { nearGrass: 700, farGrass: 1000, nearHerbs: 300, farHerbs: 340 };
  const grassCount = grids.nearGrass ** 2 + grids.farGrass ** 2;
  const herbCount = grids.nearHerbs ** 2 + grids.farHerbs ** 2;
  const shader = await ForestWalk.createShader(gpu, terrain, grids, sampleCount);

  // Render targets, bindings and pipelines
  const cameraBuffer = createBuffer(cameraBytes, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
  const shadowView = createTexture(shadowSize, shadowSize, "depth32float").createView();
  const createMultisampleView = (format) =>
    device
      .createTexture({
        size: [renderWidth, renderHeight],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        sampleCount,
      })
      .createView();
  const depthView = createMultisampleView("depth32float");
  const colorView = createMultisampleView("rgba8unorm");
  const historyViews = [0, 1].map(() =>
    createTexture(renderWidth, renderHeight, "rgba16float").createView(),
  );
  const linearFilter = {
    magFilter: "linear",
    minFilter: "linear",
  };

  const cameraBinding = { 0: { buffer: cameraBuffer } };
  const treeBindings = {
    ...cameraBinding,
    1: materialTexture.createView(),
    2: device.createSampler({
      ...linearFilter,
      mipmapFilter: "linear",
      lodMaxClamp: 5,
      addressModeU: "repeat",
      addressModeV: "repeat",
    }),
  };
  const heightView = heightTexture.createView();
  const shadowBindings = { 4: shadowView, 5: device.createSampler({ compare: "less" }) };
  const sceneBindings = { ...treeBindings, 3: heightView, ...shadowBindings };
  const historySampler = device.createSampler(linearFilter);

  function createPipeline({
    vertex,
    fragment,
    bindings = sceneBindings,
    format = "rgba8unorm",
    buffers = [],
    topology = "triangle-list",
    shadowOnly = false,
    fullscreen = false,
    alphaToCoverageEnabled = false,
  }) {
    const pipeline = device.createRenderPipeline({
      label: vertex + " / " + fragment,
      layout: "auto",
      multisample: { count: shadowOnly || fullscreen ? 1 : sampleCount, alphaToCoverageEnabled },
      vertex: { module: shader, entryPoint: vertex, buffers },
      fragment: { module: shader, entryPoint: fragment, targets: shadowOnly ? [] : [{ format }] },
      primitive: { topology },
      // The scene uses reversed depth, while the shadow map uses conventional depth.
      depthStencil: fullscreen
        ? undefined
        : {
            format: "depth32float",
            depthWriteEnabled: true,
            depthCompare: shadowOnly ? "less" : "greater",
          },
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: Object.entries(bindings).map(([binding, resource]) => ({
        binding: Number(binding),
        resource,
      })),
    });
    return { pipeline, bindGroup };
  }
  const woodPipeline = createPipeline({
    vertex: "wood",
    fragment: "shade",
    buffers: meshBuffers,
    alphaToCoverageEnabled: true,
  });
  const terrainPipeline = createPipeline({ vertex: "land", fragment: "shade" });
  const waterPipeline = createPipeline({
    vertex: "water",
    fragment: "shade",
    topology: "triangle-strip",
  });
  const grassPipeline = createPipeline({ vertex: "blade", fragment: "shade" });
  const herbPipeline = createPipeline({
    vertex: "herbs",
    fragment: "shade",
    topology: "triangle-strip",
  });
  const shadowPipeline = createPipeline({
    vertex: "shadowTree",
    fragment: "mask",
    shadowOnly: true,
    buffers: meshBuffers,
    bindings: treeBindings,
  });

  // Resolve reads the opposite texture. Display always reads this frame's output.
  const historyFrames = historyViews.map((view, index) => ({
    resolvePass: passDescriptor(view),
    resolvePipeline: createPipeline({
      vertex: "screen",
      fragment: "finish",
      fullscreen: true,
      format: "rgba16float",
      bindings: {
        ...cameraBinding,
        ...shadowBindings,
        7: depthView,
        8: historyViews[1 - index],
        9: historySampler,
        10: colorView,
      },
    }),
    displayPipeline: createPipeline({
      vertex: "screen",
      fragment: "show",
      fullscreen: true,
      format: canvasFormat,
      bindings: { ...cameraBinding, 3: heightView, 6: view },
    }),
  }));

  function passDescriptor(color, depth) {
    return {
      colorAttachments: color
        ? [
            {
              view: color,
              loadOp: "clear",
              storeOp: "store",
            },
          ]
        : [],
      depthStencilAttachment: depth,
    };
  }

  function depthAttachment(view, clearValue) {
    return {
      view,
      depthClearValue: clearValue,
      depthLoadOp: "clear",
      depthStoreOp: "store",
    };
  }

  const shadowPass = passDescriptor(null, depthAttachment(shadowView, 1));
  const scenePass = passDescriptor(colorView, depthAttachment(depthView, 0));
  const displayPass = passDescriptor(colorView);
  const commands = [null];
  let frameIndex = 0;
  benchmark?.attach(shadowPass, displayPass);

  function bindPipeline(pass, { pipeline, bindGroup }) {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
  }

  function drawTrees(pass, shadowOnly) {
    bindPipeline(pass, shadowOnly ? shadowPipeline : woodPipeline);
    pass.setVertexBuffer(0, vertexBuffer);
    pass.setVertexBuffer(1, instanceBuffer);
    pass.setIndexBuffer(indexBuffer, "uint32");
    const draws = shadowOnly ? shadowBatches : batches;
    for (const { firstIndex, indexCount, firstInstance, instanceCount } of draws) {
      if (instanceCount) {
        pass.drawIndexed(indexCount, instanceCount, firstIndex, 0, firstInstance);
      }
    }
  }

  function renderShadows(encoder) {
    const pass = encoder.beginRenderPass(shadowPass);
    drawTrees(pass, true);
    pass.setVertexBuffer(1, identityInstance);
    pass.drawIndexed(portalIndexCount, 1, firstRockIndex);
    pass.end();
  }

  function renderScene(encoder) {
    const pass = encoder.beginRenderPass(scenePass);
    bindPipeline(pass, terrainPipeline);
    pass.setIndexBuffer(terrainIndexBuffer, "uint32");
    pass.drawIndexed(indexCount);
    bindPipeline(pass, waterPipeline);
    pass.draw(4);
    drawTrees(pass, false);
    pass.setVertexBuffer(1, identityInstance);
    pass.drawIndexed(rockIndexCount, 1, firstRockIndex);
    bindPipeline(pass, grassPipeline);
    pass.draw(3, grassCount);
    bindPipeline(pass, herbPipeline);
    pass.draw(4, herbCount);
    pass.end();
  }

  function resolveFrame(encoder, history) {
    const pass = encoder.beginRenderPass(history.resolvePass);
    bindPipeline(pass, history.resolvePipeline);
    pass.draw(3);
    pass.end();
  }

  function displayFrame(encoder, history) {
    displayPass.colorAttachments[0].view = context.getCurrentTexture().createView();
    const pass = encoder.beginRenderPass(displayPass);
    bindPipeline(pass, history.displayPipeline);
    pass.draw(3);
    pass.end();
  }

  function render(camera, elapsed, frameDuration) {
    const { cameraData } = camera;
    queue.writeBuffer(cameraBuffer, 0, cameraData);
    updateInstances(camera);

    const encoder = device.createCommandEncoder();
    const history = historyFrames[frameIndex++ % historyFrames.length];
    renderShadows(encoder);
    renderScene(encoder);
    resolveFrame(encoder, history);
    displayFrame(encoder, history);

    if (benchmark && elapsed >= 0) benchmark.record(encoder, elapsed, frameDuration);
    commands[0] = encoder.finish();
    queue.submit(commands);
  }

  return { render };
};
