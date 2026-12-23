"use strict";

// Frame order: mirrored city into the reflection target, then sky, ground,
// city and transparent geometry (including rain) into the 4× MSAA scene, then bloom and
// tone mapping to the canvas.
async function createRenderer({ device, context, canvasFormat }, atlas, { data, instanceFloatCount, chunks, trackStart, beams }, trains, aircraft, { drips }, benchmark) {
  const queue = device.queue;
  function createBuffer(contents, usage, length = contents.length) {
    const buffer = device.createBuffer({ size: length * contents.BYTES_PER_ELEMENT, usage: usage | GPUBufferUsage.COPY_DST });
    queue.writeBuffer(buffer, 0, contents, 0, length);
    return buffer;
  }
  const instances = createBuffer(data, GPUBufferUsage.VERTEX, instanceFloatCount),
    uniform = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    network = createBuffer(roads.nodes, GPUBufferUsage.STORAGE),
    trainBuffer = createBuffer(trains.data, GPUBufferUsage.VERTEX),
    aircraftBuffer = createBuffer(aircraft.data, GPUBufferUsage.VERTEX);
  let trainCount = 0, aircraftCount = 0;
  const shader = device.createShaderModule({ code: shaderSource });
  for (const m of (await shader.getCompilationInfo()).messages)
    if (m.type == "error") throw Error(m.lineNum + " " + m.message);

  // Render targets
  const hdr = "rgba16float",
    depth = "depth24plus",
    sampler = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
  function target(scale, format = hdr, sampleCount = 1) {
    return device
      .createTexture({ size: [CANVAS_WIDTH / scale, CANVAS_HEIGHT / scale], sampleCount, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT, format })
      .createView();
  }
  function createRenderTargets() {
    return {
      reflection: target(2),
      reflectionDepth: target(2, depth),
      scene: target(1),
      multisampledScene: target(1, hdr, 4),
      sceneDepth: target(1, depth, 4),
    };
  }

  // Pipelines. depthMode is null (no depth buffer), "write" or "test".
  const additive = { operation: "add", srcFactor: "one", dstFactor: "one" };
  const instanceLayout = { arrayStride: INSTANCE_FLOATS * 4, attributes: instanceAttributes, stepMode: "instance" };
  function pipeline({ vertex, fragment, buffers = [], constants = {}, format = hdr, blend, cullMode = "none", frontFace = "ccw", depthMode = null, samples = 4 }) {
    return device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: vertex, constants, buffers },
      fragment: { module: shader, entryPoint: fragment, constants, targets: [{ format, blend }] },
      multisample: { count: samples },
      primitive: { cullMode, frontFace },
      depthStencil: depthMode ? { format: depth, depthCompare: "greater", depthWriteEnabled: depthMode === "write" } : undefined,
    });
  }
  // Resources bind in order. Null leaves a binding unused by that pipeline.
  function bindGroup(pipeline, resources) {
    return device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: resources
        .map((resource, binding) => ({ binding, resource }))
        .filter((e) => e.resource),
    });
  }
  function attachments(view, { load = false, depthView, loadDepth = false, resolveTarget } = {}) {
    const color = { view, loadOp: load ? "load" : "clear", clearValue: [0.039, 0.062, 0.11, 1], storeOp: "store" };
    if (resolveTarget) color.resolveTarget = resolveTarget;
    const descriptor = { colorAttachments: [color] };
    if (depthView)
      descriptor.depthStencilAttachment = { view: depthView, depthClearValue: 0, depthLoadOp: loadDepth ? "load" : "clear", depthStoreOp: "store" };
    return descriptor;
  }
  /**
   * @typedef {Object} RenderPass
   * @property {GPURenderPipeline} pipeline Initial pipeline for the pass.
   * @property {GPUBindGroup} group Resources for bind group zero.
   * @property {GPURenderPassDescriptor} descriptor Attachments and optional timestamps.
   */
  /** @returns {RenderPass} */
  const stage = (pipeline, resources, descriptor) => ({ pipeline, group: bindGroup(pipeline, resources), descriptor });
  const surface = (options) => pipeline({ vertex: "vert", fragment: "surface", buffers: [instanceLayout], ...options });
  const fullscreen = (fragment, options) => pipeline({ vertex: "full", fragment, samples: 1, ...options });

  const cameraBinding = { buffer: uniform };
  const world = [cameraBinding, sampler, atlas.createView()];

  // Both city passes draw aircraft with thinner haze, including a separate
  // vertex shader for the blimp envelope.
  function createCityPass({ view, depthView, mirrored }) {
    const flip = mirrored ? -1 : 1;
    const options = {
      constants: { flip, transparent: false },
      cullMode: mirrored ? "front" : "back",
      depthMode: "write",
      samples: mirrored ? 1 : 4,
    };
    const descriptor = attachments(view, { depthView, load: !mirrored, loadDepth: !mirrored });
    const city = stage(surface(options), world, descriptor);
    const aerial = surface({ ...options, constants: { ...options.constants, aerial: true } });
    const envelope = surface({ ...options, vertex: "envelope", constants: { flip, aerial: true } });
    return {
      ...city,
      aerial: { pipeline: aerial, group: bindGroup(aerial, world) },
      envelope: { pipeline: envelope, group: bindGroup(envelope, world) },
    };
  }

  function createScenePasses({ reflection, reflectionDepth, scene, multisampledScene, sceneDepth }) {
    const reflectionPass = createCityPass({ view: reflection, depthView: reflectionDepth, mirrored: true });
    const sky = stage(fullscreen("sky", { samples: 4 }), [cameraBinding], attachments(multisampledScene));
    const ground = stage(
      pipeline({ vertex: "terrain", fragment: "street", depthMode: "write" }),
      [cameraBinding, sampler, { buffer: network }, reflection],
      attachments(multisampledScene, { load: true, depthView: sceneDepth }),
    );
    const main = createCityPass({ view: multisampledScene, depthView: sceneDepth, mirrored: false });

    // Holograms, the park, beams and rain blend over the city before resolve.
    const transparent = stage(
      surface({
        constants: { flip: 1, transparent: true },
        cullMode: "back",
        depthMode: "test",
        blend: { color: additive, alpha: additive },
      }),
      world,
      attachments(multisampledScene, { load: true, depthView: sceneDepth, loadDepth: true, resolveTarget: scene }),
    );
    return { reflectionPass, sky, ground, main, transparent };
  }

  function createPostProcessingPasses(scene) {
    const small = target(2), medium = target(8), wide = target(32);
    const source = (view) => [null, sampler, null, null, view];
    const downsample = (from, to) => stage(fullscreen("down"), source(from), attachments(to));
    const finalPass = stage(
      fullscreen("finish", { format: canvasFormat }),
      [...source(scene), small, medium, wide],
      attachments(null),
    );
    const postPasses = [downsample(scene, small), downsample(small, medium), downsample(medium, wide), finalPass];
    return { postPasses, finalPass };
  }

  const targets = createRenderTargets();
  const { reflectionPass, sky, ground, main, transparent } = createScenePasses(targets);
  const { postPasses, finalPass } = createPostProcessingPasses(targets.scene);
  benchmark?.attach(reflectionPass.descriptor, finalPass.descriptor);

  // Holograms also draw from their own buffer in the transparent pass. The
  // `vert` shader skips them in the solid passes.
  const holograms = [];
  forEachInstance(data, instanceFloatCount, (i) => {
    if (data[i + Instance.MATERIAL] >= Material.HOLOGRAM) holograms.push(...data.subarray(i, i + INSTANCE_FLOATS));
  });
  const hologramBuffer = createBuffer(new Float32Array(holograms), GPUBufferUsage.VERTEX),
    hologramCount = holograms.length / INSTANCE_FLOATS;

  const mesh = parkMesh();
  const gardenVertices = createBuffer(mesh.vertices, GPUBufferUsage.VERTEX),
    gardenIndices = createBuffer(mesh.indices, GPUBufferUsage.INDEX);
  const garden = pipeline({
    vertex: "garden",
    fragment: "gardenColor",
    buffers: [{
      arrayStride: GARDEN_VERTEX_FLOATS * 4,
      attributes: ["float32x3", "float32x3", "float32"].map((format, i) => ({ format, offset: i * 12, shaderLocation: i })),
    }],
    blend: { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: {} },
    frontFace: "cw",
    cullMode: "back",
    depthMode: "write",
  });
  const gardenGroup = bindGroup(garden, [cameraBinding]);

  function createTransparentPipelines() {
    function effect(vertex, fragment, stride) {
      const buffers = stride ? [{
        arrayStride: stride * Float32Array.BYTES_PER_ELEMENT,
        stepMode: "instance",
        attributes: instanceAttributes.slice(0, 2),
      }] : [];
      const shaderPipeline = pipeline({
        vertex, fragment, buffers,
        blend: { color: additive, alpha: additive },
        depthMode: "test",
      });
      return { pipeline: shaderPipeline, group: bindGroup(shaderPipeline, [cameraBinding]) };
    }

    return {
      beam: effect("beam", "beamColor", BEAM_FLOATS),
      // Rain streaks use the instance index. Drips read their emitters.
      rain: effect("rain", "rainColor"),
      drip: effect("drip", "dripColor", DRIP_FLOATS),
    };
  }

  const beamBuffer = createBuffer(beams, GPUBufferUsage.VERTEX);
  const dripBuffer = createBuffer(drips, GPUBufferUsage.VERTEX);
  const effects = createTransparentPipelines();

  // Drawing
  const visibilityRadiusSquared = 106000;
  const detailRadiusSquared = 47000;
  const parkRadius = 230, parkDetailRadius = 130;
  const instanceTotal = instanceFloatCount / INSTANCE_FLOATS;
  const submit = [null];

  function begin(encoder, renderPass) {
    const passEncoder = encoder.beginRenderPass(renderPass.descriptor);
    passEncoder.setPipeline(renderPass.pipeline);
    passEncoder.setBindGroup(0, renderPass.group);
    return passEncoder;
  }

  function drawFullscreen(encoder, renderPass) {
    const passEncoder = begin(encoder, renderPass);
    passEncoder.draw(3);
    passEncoder.end();
  }

  function drawGround(encoder) {
    const passEncoder = begin(encoder, ground);
    passEncoder.draw(TERRAIN_CELLS * TERRAIN_CELLS * 6);
    passEncoder.end();
  }

  // Skip lot chunks that are far away or behind the camera, and drop facade
  // details beyond the detail radius. Tracks, trains and aircraft always draw.
  function drawCity(encoder, renderPass, { x, z, forward }) {
    const passEncoder = begin(encoder, renderPass);
    const [forwardX, forwardY, forwardZ] = forward;
    passEncoder.setVertexBuffer(0, instances);
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i],
        dx = chunk.X - x,
        dz = chunk.Z - z,
        distanceSquared = dx * dx + dz * dz;
      if (distanceSquared > visibilityRadiusSquared) continue;
      const forwardDistance = dx * forwardX + dz * forwardZ;
      if (forwardDistance < -45 - 200 * Math.abs(forwardY)) continue;
      const end = distanceSquared < detailRadiusSquared ? chunk.endInstance : chunk.detailStart;
      passEncoder.draw(BOX_VERTICES, end - chunk.firstInstance, 0, chunk.firstInstance);
    }
    passEncoder.draw(BOX_VERTICES, instanceTotal - trackStart, 0, trackStart);
    passEncoder.setVertexBuffer(0, trainBuffer);
    passEncoder.draw(BOX_VERTICES, trainCount);
    passEncoder.setPipeline(renderPass.aerial.pipeline);
    passEncoder.setBindGroup(0, renderPass.aerial.group);
    passEncoder.setVertexBuffer(0, aircraftBuffer);
    // The blimp is always written last, even when no drones are visible.
    passEncoder.draw(BOX_VERTICES, aircraftCount - 1);
    passEncoder.setPipeline(renderPass.envelope.pipeline);
    passEncoder.setBindGroup(0, renderPass.envelope.group);
    passEncoder.draw(6 * BLIMP_RINGS * BLIMP_SIDES, 1, 0, aircraftCount - 1);
    passEncoder.end();
  }

  function drawPark(passEncoder, camera) {
    const distance = Math.hypot(camera.x - park.x, camera.z - park.z);
    if (distance >= parkRadius) return;
    passEncoder.setPipeline(garden);
    passEncoder.setBindGroup(0, gardenGroup);
    passEncoder.setVertexBuffer(0, gardenVertices);
    passEncoder.setIndexBuffer(gardenIndices, "uint32");
    passEncoder.drawIndexed(distance < parkDetailRadius ? mesh.indices.length : mesh.leaves);
  }

  function drawBeams(passEncoder) {
    passEncoder.setPipeline(effects.beam.pipeline);
    passEncoder.setBindGroup(0, effects.beam.group);
    passEncoder.setVertexBuffer(0, beamBuffer);
    passEncoder.draw(6, beams.length / BEAM_FLOATS);
  }

  function drawRain(passEncoder) {
    passEncoder.setPipeline(effects.drip.pipeline);
    passEncoder.setBindGroup(0, effects.drip.group);
    passEncoder.setVertexBuffer(0, dripBuffer);
    passEncoder.draw(6, drips.length / DRIP_FLOATS);
    passEncoder.setPipeline(effects.rain.pipeline);
    passEncoder.setBindGroup(0, effects.rain.group);
    passEncoder.draw(6, RAIN_STREAKS);
  }

  function drawTransparent(encoder, camera) {
    const passEncoder = begin(encoder, transparent);
    passEncoder.setVertexBuffer(0, hologramBuffer);
    passEncoder.draw(BOX_VERTICES, hologramCount);
    drawPark(passEncoder, camera);
    drawBeams(passEncoder);
    drawRain(passEncoder);
    passEncoder.end();
  }

  function drawPostProcessing(encoder) {
    finalPass.descriptor.colorAttachments[0].view = context.getCurrentTexture().createView();
    for (let i = 0; i < postPasses.length; i++) drawFullscreen(encoder, postPasses[i]);
  }

  /** @param {CameraState} camera */
  function render(camera) {
    queue.writeBuffer(uniform, 0, camera.values);
    // Trains and aircraft follow scene time, so fixed views and the benchmark repeat.
    trainCount = trains.update(camera.time);
    queue.writeBuffer(trainBuffer, 0, trains.data, 0, trainCount * INSTANCE_FLOATS);
    aircraftCount = aircraft.update(camera.time, camera.x, camera.z);
    queue.writeBuffer(aircraftBuffer, 0, aircraft.data, 0, aircraftCount * INSTANCE_FLOATS);
    const encoder = device.createCommandEncoder();
    drawCity(encoder, reflectionPass, camera);
    drawFullscreen(encoder, sky);
    drawGround(encoder);
    drawCity(encoder, main, camera);
    drawTransparent(encoder, camera);
    drawPostProcessing(encoder);
    const done = benchmark?.resolveFrame(encoder);
    submit[0] = encoder.finish();
    queue.submit(submit);
    return done;
  }

  return { render };
}
