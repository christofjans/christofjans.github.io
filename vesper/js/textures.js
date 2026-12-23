"use strict";

function createTextures(device, { rand }) {
  const queue = device.queue;
  const c = document.createElement("canvas"),
    g = c.getContext("2d");
  c.width = c.height = 512;
  const words =
      "極楽電脳 夜行列車 東京通信 未来銀行 九龍飯店 霓虹商店 無限遊戯 電子音楽 深夜市場 星際旅行 新世界線 東方製薬 天空劇場 海洋研究 夢幻茶房 中央特急".split(
        " ",
      ),
    brands =
      "ORBIT KAIRO SYNTH NOVA NAMI LUMEN HAKU ZENITH VANTA HELIX NEON OSAKA AXIOM ATLAS SONIC METRO".split(
        " ",
      );
  function label(t, x, y, w, h, font = "Arial Black") {
    g.save();
    g.translate(x, y);
    g.font = '900 100px "' + font + '", "Microsoft YaHei",sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.scale(w / g.measureText(t).width, h / 82);
    g.fillText(t, 0, 0);
    g.restore();
  }
  const white = "#fff", ink = "#03040b";
  const tools = { g, rand, label, ink, white };
  const { drawVerticalSign, drawBanner, drawStorefront } = createSignPainters(tools);
  const { drawPoster, drawCampaign } = createPosterPainters(tools);

  // Preserve painter order because the city continues the same random sequence.
  const painters = [
    [Atlas.VERTICAL_SIGN, drawVerticalSign],
    [Atlas.BANNER, drawBanner],
    [Atlas.POSTER, drawPoster],
    [Atlas.STOREFRONT, drawStorefront],
  ];
  const mipLevels = 8;
  const atlas = device.createTexture({
    size: [512, 512, Atlas.FOREST + 1],
    format: "rgba8unorm",
    mipLevelCount: mipLevels,
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
  });

  function uploadLayer(layer) {
    const mipCanvas = document.createElement("canvas");
    for (let level = 0; level < mipLevels; level++) {
      mipCanvas.width = mipCanvas.height = 512 >> level;
      mipCanvas.getContext("2d").drawImage(c, 0, 0, mipCanvas.width, mipCanvas.height);
      queue.copyExternalImageToTexture(
        { source: mipCanvas },
        { texture: atlas, mipLevel: level, origin: [0, 0, layer] },
        [mipCanvas.width, mipCanvas.height],
      );
    }
  }

  for (const [firstLayer, paint] of painters) {
    for (let variant = 0; variant < VARIANTS; variant++) {
      g.fillStyle = ink;
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = g.strokeStyle = white;
      paint(variant, brands[variant], words[variant]);
      uploadLayer(firstLayer + variant);
    }
  }
  posterCampaigns.forEach((_, i) => {
    g.fillStyle = ink;
    g.fillRect(0, 0, 512, 512);
    drawCampaign(i);
    uploadLayer(Atlas.CAMPAIGN + i);
  });
  drawForestScreen(tools);
  uploadLayer(Atlas.FOREST);
  return atlas;
}
