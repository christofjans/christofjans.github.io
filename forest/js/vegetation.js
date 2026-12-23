"use strict";

ForestWalk.createVegetation = function (gpu, terrain, rng) {
  const { createBuffer, uploadBuffer, queue } = gpu;
  const { terrainHeight, portal } = terrain;
  const { random, randomAngle } = rng;
  const { sin, cos, abs, hypot, sqrt } = Math;

  const trees = [];
  const ids = ForestWalk.materialIds;
  const variantCount = 8;
  // Match wood and shadowTree in shaders.js. Offsets here count floats.
  const uvOffset = 3;
  const materialOffset = uvOffset + 2;
  const vertexFloats = materialOffset + 3;
  const instanceFloats = 4; // World position and uniform scale.
  const floatBytes = Float32Array.BYTES_PER_ELEMENT;
  const meshBuffers = [
    {
      arrayStride: vertexFloats * floatBytes,
      attributes: [
        { shaderLocation: 0, offset: 0, format: "float32x3" },
        { shaderLocation: 1, offset: uvOffset * floatBytes, format: "float32x2" },
        { shaderLocation: 2, offset: materialOffset * floatBytes, format: "float32x3" },
      ],
    },
    {
      arrayStride: instanceFloats * floatBytes,
      stepMode: "instance",
      attributes: [{ shaderLocation: 3, offset: 0, format: "float32x4" }],
    },
  ];

  const detailDistanceSquared = 100 ** 2;
  const renderDistanceSquared = 350 ** 2;
  const detailedBatches = [];
  const simplifiedBatches = [];
  const vertices = [];
  const indices = [];

  function appendVertex(...attributes) {
    vertices.push(...attributes);
  }

  function appendQuadIndices() {
    const firstVertex = vertices.length / vertexFloats;
    indices.push(
      firstVertex,
      firstVertex + 1,
      firstVertex + 2,
      firstVertex + 2,
      firstVertex + 1,
      firstVertex + 3,
    );
  }

  function addFoliageQuad(x, y, z, angle, width, height, layer, lean = 0) {
    appendQuadIndices();
    for (const top of [1, 0]) {
      for (const side of [-0.5, 0.5]) {
        appendVertex(
          x + width * side * cos(angle) + top * lean * sin(angle),
          y + top * height,
          z + width * side * sin(angle) - top * lean * cos(angle),
          side + 0.5,
          1 - top,
          layer,
          0.8 + 0.28 * random(),
          0,
        );
      }
    }
  }

  function addBranch(startX, startY, startZ, endX, endY, endZ, startRadius, endRadius, sides = 6) {
    let azimuth = Math.atan2(endZ - startZ, endX - startX);
    let tilt = Math.atan2(hypot(endX - startX, endZ - startZ), endY - startY);
    if (sides === 14) {
      azimuth = tilt = 0;
    }
    for (let side = 0; side < sides; side++) {
      appendQuadIndices();
      for (const end of [0, 1]) {
        for (const corner of [side, side + 1]) {
          const angle = (6.283 * corner) / sides;
          const normalX = cos(azimuth) * cos(angle) * cos(tilt) - sin(azimuth) * sin(angle);
          const normalZ = sin(azimuth) * cos(angle) * cos(tilt) + cos(azimuth) * sin(angle);
          const radius = end ? endRadius : startRadius;
          appendVertex(
            (end ? endX : startX) + normalX * radius,
            (end ? endY : startY) - sin(tilt) * cos(angle) * radius,
            (end ? endZ : startZ) + normalZ * radius,
            (corner / sides) * 2,
            0.29 * (end ? endY : startY),
            ids.BARK,
            normalX,
            normalZ,
          );
        }
      }
    }
  }

  function addLeafCluster(tipX, tipY, tipZ) {
    for (let leaf = 0; leaf < 4; leaf++) {
      addFoliageQuad(
        tipX + 2 * random() - 1,
        tipY - 1.25 + 1.4 * random(),
        tipZ + 2 * random() - 1,
        randomAngle(),
        2.15 + 1.5 * random(),
        1.3 + 1.8 * random(),
        leaf % 2 ? ids.CANOPY : ids.LEAVES,
        3 * random() - 1.5,
      );
    }
  }

  function buildBranches(level, trunkX, baseY, trunkZ, radius) {
    for (let branch = 0; branch < (level ? 3 : 8); branch++) {
      const angle = randomAngle();
      const length = level ? (level < 3 ? 0.46 * random() : 1.4 + 2.8 * random()) : 1.3;
      const offsetX = sin(angle) * length;
      const offsetZ = cos(angle) * length;
      const branchY = level ? baseY + 1 + 1.6 * random() : -0.3;
      addBranch(
        trunkX,
        baseY + (level ? 0.2 : 0.65),
        trunkZ,
        trunkX + 0.64 * offsetX,
        branchY,
        trunkZ + 0.64 * offsetZ,
        level ? (level < 3 ? 0.22 * radius : 0.48 * radius) : 0.32,
        level ? (level < 3 ? 0.012 : 0.093) : 0.12,
      );
      if (level >= 3) {
        for (let fork = -1; fork <= 1; fork++) {
          const tipX = trunkX + offsetX + sin(angle + 1.5 * fork);
          const tipZ = trunkZ + offsetZ + cos(angle + 1.5 * fork);
          const tipY = branchY + 2 * random();
          addBranch(
            trunkX + 0.64 * offsetX,
            branchY,
            trunkZ + 0.64 * offsetZ,
            tipX,
            tipY,
            tipZ,
            0.105,
            0.023,
          );
          addLeafCluster(tipX, tipY, tipZ);
        }
      }
    }
  }

  function buildSimplifiedTree(trunkX, trunkZ, trunkRadius) {
    addBranch(0, -0.5, 0, trunkX, 16, trunkZ, trunkRadius, 0.16, 6);
    for (let canopy = 0; canopy < 18; canopy++) {
      addFoliageQuad(
        3 * sin(2.4 * canopy),
        6 + 0.54 * canopy,
        3 * cos(2.4 * canopy),
        randomAngle(),
        7,
        6,
        ids.CANOPY,
        2,
      );
    }
  }

  // Build detailed and simplified meshes for each tree variant.
  function buildTreeMesh(variant) {
    const firstDetailedIndex = indices.length;
    let trunkX = 0;
    let trunkZ = 0;
    const trunkRadius = 0.43 + 0.22 * random();
    for (let level = 0; level < 9; level++) {
      const nextX = trunkX + 0.6 * random() - 0.3;
      const nextZ = trunkZ + 0.6 * random() - 0.3;
      const baseY = 2 * level;
      const radius = trunkRadius * (1 - level / 10);
      addBranch(
        trunkX,
        level ? baseY : -0.55,
        trunkZ,
        nextX,
        baseY + 2,
        nextZ,
        level ? radius + 0.1 * trunkRadius : 1.51 * trunkRadius,
        radius,
        14,
      );
      // Generate each level's branches before drawing the next trunk offset.
      buildBranches(level, trunkX, baseY, trunkZ, radius);
      trunkX = nextX;
      trunkZ = nextZ;
    }
    const firstSimpleIndex = indices.length;
    buildSimplifiedTree(trunkX, trunkZ, trunkRadius);

    addBatch(variant, firstDetailedIndex, firstSimpleIndex, true);
    addBatch(variant, firstSimpleIndex, indices.length, false);
  }

  function addBatch(variant, firstIndex, endIndex, detailed) {
    const target = detailed ? detailedBatches : simplifiedBatches;
    target.push({
      variant,
      firstIndex,
      indexCount: endIndex - firstIndex,
      detailed,
      castsShadow: detailed,
      firstInstance: 0,
      instanceCount: 0,
    });
  }
  function placeTrees() {
    for (let gridX = -104; gridX < 104; gridX++) {
      for (let gridZ = -104; gridZ < 104; gridZ++) {
        const x = 6 * (gridX + 0.12 + 0.76 * random());
        const z = 6 * (gridZ + 0.12 + 0.76 * random());
        if (!(
          hypot(x, z) < 150 + 6 * sin(0.14 * z) + 4 * cos(0.24 * x) ||
          random() < 0.18 ||
          (z > 148 && z < 256 && abs(x - 3 * sin(0.1 * z)) < 1.6)
        )) {
          const scale = random() < 0.14 ? 0.19 + 0.23 * random() : 0.72 + 0.63 * random();
          // Keep the seeded sequence and variant slots intact outside the clearing.
          const cleared = hypot(x - portal.x, z - portal.z) < portal.clearing + 3;
          trees.push(x, terrainHeight(x, z), z, cleared ? 0 : scale);
        }
      }
    }
  }
  function buildPortal() {
    // Join successive horizontal outlines, finishing with a fan to the cap center.
    function stone(outline, levels, brightness, cx = portal.x, cz = portal.z) {
      for (let band = 1; band < levels.length; band++) {
        for (let i = 0; i < outline.length; i++) {
          appendQuadIndices();
          for (const [y, scale] of [levels[band - 1], levels[band]]) {
            for (const j of [i, (i + 1) % outline.length]) {
              const [x, z] = outline[j];
              appendVertex(cx + x * scale, portal.y + y, cz + z * scale,
                0, 0, ids.STONE, brightness, 0);
            }
          }
        }
      }
    }
    const circle = Array.from({ length: 80 }, (_, i) => {
      const a = i * Math.PI / 40;
      return [sin(a), cos(a)];
    });
    const r = portal.radius;
    stone(circle, [[-.2, r], [.14, r], [.2, r - .06], [.2, 0]], 1.15);

    // Offset by half a sector to leave an open approach from the lake.
    for (let i = 0; i < 8; i++) {
      const a = (i + .5) * Math.PI / 4;
      const height = 3.2 + .45 * sin(i * 4);
      const corners = [[-.46,-.4], [.42,-.4], [.6,-.22], [.6,.26],
        [.42,.4], [-.4,.4], [-.6,.21], [-.6,-.29]];
      const outline = corners.map(([x, z]) => [
        x * cos(a) + z * sin(a), z * cos(a) - x * sin(a),
      ]);
      const distance = r + .78;
      stone(outline, [[-.3, 1], [.25, 1], [height - .16, .87], [height, .68], [height, 0]], .95,
        portal.x + distance * sin(a), portal.z + distance * cos(a));
    }
  }

  function buildShoreRocks() {
    for (let rock = 0; rock < 4700; rock++) {
      const angle = randomAngle();
      const distance = 22 + 6 * random();
      const x = sin(angle) * distance;
      const z = cos(angle) * distance;
      let groundY = terrainHeight(x, z);
      if (groundY < -0.14 || groundY > 0.39 || random() > 0.49 + 0.38 * cos(27 * angle)) continue;
      const size = 0.017 + 0.175 * random() ** 3;
      const brightness = 0.67 + 0.58 * random();
      for (let sector = 0; sector < 7; sector++) {
        for (let band = 0; band < 3; band++) {
          appendQuadIndices();
          for (const ring of [band, band + 1]) {
            for (const corner of [sector, sector + 1]) {
              const longitude = 0.897598 * corner;
              const radius = size * sin(0.68 * ring) * (1 + 0.1 * sin(rock + 3.59 * corner));
              appendVertex(
                x + sin(longitude) * radius,
                groundY + size * (0.42 + 0.19 * sin(rock)) * cos(0.68 * ring),
                z + 0.78 * cos(longitude) * radius,
                0,
                0,
                ids.ROCK,
                brightness,
                0.6 * brightness,
              );
            }
          }
        }
      }
    }
  }
  // Preserve RNG consumption across mesh generation, placement and shoreline rocks.
  for (let variant = 0; variant < variantCount; variant++) {
    buildTreeMesh(variant);
  }
  placeTrees();
  const firstRockIndex = indices.length;
  buildPortal();
  const portalIndexCount = indices.length - firstRockIndex;
  buildShoreRocks();
  const vertexBuffer = uploadBuffer(new Float32Array(vertices));
  const indexBuffer = uploadBuffer(new Uint32Array(indices), GPUBufferUsage.INDEX);
  const visibleTrees = new Float32Array(trees.length);
  const instanceBuffer = createBuffer(
    visibleTrees.byteLength,
    GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  );
  // Preserve draw order even though each variant builds both meshes together.
  const batches = [...detailedBatches, ...simplifiedBatches];
  const shadowBatches = batches.filter((batch) => batch.castsShadow);
  const rockIndexCount = indices.length - firstRockIndex;
  const identityInstance = uploadBuffer(new Float32Array([0, 0, 0, 1]));

  function updateInstances({ x: cameraX, z: cameraZ, forwardX, forwardZ }) {
    // Group visible trees by detail level and mesh variant.
    let instanceOffset = 0;
    for (const batch of batches) {
      batch.firstInstance = instanceOffset / instanceFloats;
      batch.instanceCount = 0;
      const start = batch.variant * instanceFloats;
      for (
        let treeOffset = start;
        treeOffset < trees.length;
        treeOffset += variantCount * instanceFloats
      ) {
        if (!trees[treeOffset + 3]) continue;
        const dx = trees[treeOffset] - cameraX;
        const dz = trees[treeOffset + 2] - cameraZ;
        const distanceSquared = dx * dx + dz * dz;
        // Keep nearby casters behind the camera. Distant trees only need a padded view cone.
        if (batch.detailed) {
          if (distanceSquared > detailDistanceSquared) continue;
        } else {
          if (distanceSquared <= detailDistanceSquared || distanceSquared > renderDistanceSquared)
            continue;
          const forwardDistance = dx * forwardX + dz * forwardZ;
          if (forwardDistance < 0.48 * sqrt(distanceSquared) - 36) continue;
        }
        visibleTrees[instanceOffset++] = trees[treeOffset];
        visibleTrees[instanceOffset++] = trees[treeOffset + 1];
        visibleTrees[instanceOffset++] = trees[treeOffset + 2];
        visibleTrees[instanceOffset++] = trees[treeOffset + 3];
        batch.instanceCount++;
      }
    }
    queue.writeBuffer(instanceBuffer, 0, visibleTrees, 0, instanceOffset);
  }

  return {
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
  };
};
