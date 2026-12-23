"use strict";

ForestWalk.createTerrain = function (gpu) {
  const { createTexture, uploadBuffer, queue } = gpu;
  const { sin, cos, sqrt, min, max } = Math;

  // Sample the lake basin and surrounding hills.

  // Cover the irregular shore (radius up to 27.6) but stop before the southwest hollow.
  const lakeHalfSize = 29;
  function naturalHeight(x, z) {
    const distance = sqrt(x * x + z * z);
    const shoreDistance = distance - 25 + 1.1 * sin(0.49 * x + sin(0.32 * z)) + 1.5 * cos(0.33 * z);
    return (
      min(1.25, 0.19 * shoreDistance) +
      min(1, max(0, (distance - 28) / 39)) *
        (2 * sin(0.061 * x + 0.04 * z) +
          1.6 * cos(0.087 * z) +
          0.54 * sin(0.18 * x) * cos(0.13 * z) +
          0.14 * cos(0.5 * x + 0.4 * z) +
          0.06 * sin(1.3 * x) * cos(0.9 * z) +
          max(0, min(1, (distance - 115) / 55)) * (5 * sin(0.033 * x) * cos(0.038 * z) + 3))
    );
  }
  const portal = { x: 48, z: -228, radius: 3, clearing: 7 };
  portal.y = naturalHeight(portal.x, portal.z);
  function terrainHeight(x, z) {
    const height = naturalHeight(x, z);
    const dx = x - portal.x;
    const dz = z - portal.z;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared >= 144) return height;
    // Level the stone circle and blend back into the hillside.
    const t = max(0, (sqrt(distanceSquared) - 5) / 7);
    return portal.y + (height - portal.y) * t * t * (3 - 2 * t);
  }

  const size = 2048;
  const heightTexture = createTexture(
    size,
    size,
    "r32float",
    GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  );
  const heightData = new Float32Array(size * size);
  for (let pixel = 0; pixel < heightData.length; pixel++) {
    heightData[pixel] = terrainHeight(
      0.5 * ((pixel % size) - size / 2),
      0.5 * (Math.floor(pixel / size) - size / 2),
    );
  }
  queue.writeTexture(
    {
      texture: heightTexture,
    },
    heightData,
    {
      bytesPerRow: size * heightData.BYTES_PER_ELEMENT,
    },
    [size, size],
  );

  const gridCells = 768;
  const rowStride = gridCells + 1;
  const indices = [];
  for (let row = 0; row < gridCells; row++) {
    for (let column = 0; column < gridCells; column++) {
      const firstVertex = rowStride * row + column;
      indices.push(
        firstVertex,
        firstVertex + 1,
        firstVertex + rowStride,
        firstVertex + rowStride,
        firstVertex + 1,
        firstVertex + rowStride + 1,
      );
    }
  }
  const terrainIndexBuffer = uploadBuffer(new Uint32Array(indices), GPUBufferUsage.INDEX);

  return {
    portal,
    gridCells,
    terrainHeight,
    lakeHalfSize,
    heightTexture,
    terrainIndexBuffer,
    indexCount: indices.length,
  };
};
