"use strict";

// IDs through BARK are texture layers. Higher IDs use procedural shading.
ForestWalk.materialIds = {
  LEAVES: 0,
  CANOPY: 1,
  GRASS: 2,
  FERN: 3,
  CLUSTER: 4,
  FLOWER: 5,
  BARK: 6,
  LAND: 7,
  WATER: 8,
  ROCK: 9,
  BLADE: 10,
  STONE: 11,
};
ForestWalk.createMaterials = function (gpu, rng) {
  const { createTexture, queue } = gpu;
  const { random, randomAngle } = rng;
  const { sin, cos, sqrt } = Math;

  // Paint foliage, flowers and bark into separate texture layers.
  const mipLevels = 10;
  const ids = ForestWalk.materialIds;
  const layers = [];
  layers[ids.LEAVES] = () => drawFoliage(14);
  layers[ids.CANOPY] = () => drawFoliage(29);
  layers[ids.GRASS] = drawGrass;
  layers[ids.FERN] = drawFern;
  layers[ids.CLUSTER] = () => drawFlowers(true);
  layers[ids.FLOWER] = () => drawFlowers(false);
  layers[ids.BARK] = drawBark;
  const materialTexture = createTexture(
    512,
    512,
    "rgba8unorm",
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    layers.length,
    mipLevels,
  );
  const tileCanvas = document.createElement("canvas");
  const brush = tileCanvas.getContext("2d");

  function drawLeaf(x, y, length, width, angle, color, useColor = false) {
    brush.save();
    brush.translate(x, y);
    brush.rotate(angle);
    brush.fillStyle = useColor ? color : "rgb(" + color + " " + color + " " + color + ")";
    brush.beginPath();
    brush.moveTo(0, 0);
    brush.bezierCurveTo(-width, 0.3 * -length, -width, 0.84 * -length, 0, -length);
    brush.bezierCurveTo(width, 0.7 * -length, width, 0.25 * -length, 0, 0);
    brush.fill();
    brush.restore();
  }

  function drawStroke(startX, startY, endX, endY, width, brightness) {
    brush.strokeStyle = "rgb(" + brightness + " " + brightness + " " + brightness + ")";
    brush.lineWidth = width;
    brush.beginPath();
    brush.moveTo(startX, startY);
    brush.lineTo(endX, endY);
    brush.stroke();
  }
  function drawFoliage(clusterCount) {
    for (let cluster = 0; cluster < clusterCount; cluster++) {
      const angle = randomAngle();
      const radius = 155 * sqrt(random());
      const centerX = 256 + sin(angle) * radius;
      const centerY = 256 + cos(angle) * radius;
      drawStroke(256, 300, centerX, centerY, 2, 76);
      for (let leaf = 0; leaf < 17; leaf++) {
        const offset = 51 * random();
        const leafAngle = randomAngle();
        drawLeaf(
          centerX + offset * sin(leafAngle),
          centerY + offset * cos(leafAngle),
          19 + 30 * random(),
          6 + 8 * random(),
          leafAngle,
          90 + 115 * random() + 0.17 * (256 - centerY),
        );
      }
    }
  }

  function drawGrass() {
    for (let blade = 0; blade < 125; blade++) {
      const baseX = 72 + 368 * random();
      const tipY = 60 + 369 * random();
      const bend = 0.32 * (baseX - 256) + 100 * random() - 50;
      const brightness = 80 + 163 * random();
      brush.fillStyle = "rgb(" + brightness + " " + brightness + " " + brightness + ")";
      brush.beginPath();
      brush.moveTo(baseX - 5, 512);
      brush.quadraticCurveTo(baseX, tipY, baseX + bend, tipY);
      brush.quadraticCurveTo(baseX + 10, tipY + 30, baseX + 6, 512);
      brush.fill();
    }
  }

  function drawFern() {
    for (let frond = 0; frond < 11; frond++) {
      const angle = 0.24 * (frond - 5);
      const length = 180 + 240 * random();
      const brightness = 110 + 120 * random();
      for (let segment = 0; segment < 25; segment++) {
        const progress = segment / 25;
        const x = 256 + sin(angle) * length * progress * 0.62;
        const y = 512 - length * progress * cos(0.78 * angle) + progress * progress * 55;
        for (const side of [-1, 1]) {
          drawLeaf(
            x,
            y,
            53 * (1 - progress * progress) + 7,
            9,
            angle + 1.15 * side,
            brightness + 0.9 * segment,
          );
        }
      }
    }
  }

  function drawFlowers(clustered) {
    for (let stem = 0; stem < 6; stem++) {
      const x = 53 + 77 * stem;
      const topY = 42 + 210 * random();
      drawStroke(x + 10, 512, x, topY, 3, 120);
      for (let leaf = 0; leaf < 12; leaf++) {
        drawLeaf(
          x + 5,
          500 - 160 * random(),
          52 + 48 * random(),
          10,
          2 * random() - 1,
          90 + 95 * random(),
        );
      }
      for (let flower = 0; flower < (clustered ? 17 : 1); flower++) {
        const flowerX = x + sin(2.4 * flower) * flower * 0.62;
        const flowerY = topY + 7 * flower;
        const petalLength = clustered ? 5 + 0.32 * flower : 17;
        for (let petal = 0; petal < 8; petal++) {
          drawLeaf(
            flowerX,
            flowerY,
            petalLength,
            0.36 * petalLength,
            0.785 * petal,
            clustered ? (flower % 3 ? "#ffebc3" : "#e8c084") : stem % 2 ? "#fed358" : "#f2f0ff",
            true,
          );
        }
        brush.fillStyle = "#ffac20";
        brush.beginPath();
        brush.arc(flowerX, flowerY, 0.31 * petalLength, 0, 7);
        brush.fill();
      }
    }
  }

  function drawBark() {
    brush.fillStyle = "#888";
    brush.fillRect(0, 0, 512, 512);
    for (let stroke = 0; stroke < 19_000; stroke++) {
      const x = 512 * random();
      const y = 512 * random();
      const length = (100 * random()) / (1 + 0.002 * stroke);
      drawStroke(
        x,
        y,
        x + 5 * random() - 2,
        y + length,
        (7 * random()) / (1 + 4e-4 * stroke),
        58 + 147 * random(),
      );
    }
  }

  // Layer order determines texture indices and the random sequence used by trees.
  for (const [layer, paint] of layers.entries()) {
    tileCanvas.width = tileCanvas.height = 512;
    paint();
    brush.globalCompositeOperation = "copy";
    for (let mipLevel = 0; mipLevel < mipLevels; mipLevel++) {
      const size = 512 >> mipLevel;
      if (mipLevel) {
        brush.drawImage(tileCanvas, 0, 0, 2 * size, 2 * size, 0, 0, size, size);
      }
      queue.copyExternalImageToTexture(
        {
          source: tileCanvas,
        },
        {
          texture: materialTexture,
          mipLevel,
          origin: [0, 0, layer],
        },
        [size, size],
      );
    }
  }

  return materialTexture;
};
