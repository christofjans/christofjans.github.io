"use strict";

function createSignPainters({ g, rand, label, ink, white }) {
  function drawVerticalSign(k, brand, word) {
    g.lineWidth = 8;
    g.strokeRect(31, 7, 450, 498);
    for (let j = 0; j < 4; j++) label(word[j], 256, 76 + 115 * j, 368, 88, "Microsoft YaHei");
    label(brand + "   /   0" + k, 256, 486, 315, 13);
  }

  function drawBanner(k, brand, word) {
    if (k % 3 == 1) {
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = g.strokeStyle = ink;
    }
    label(k % 2 ? word : brand, 256, 213, 448, 243);
    label(k % 2 ? brand + "   //   24H" : word + "   •   24H", 253, 425, 344, 65);
    g.fillRect(22, 34, 468, 12);
    g.fillRect(22, 480, 468, 7);
  }

  function drawStorefront(k, brand, word) {
    // shop windows, vending fronts and shutters
    g.fillStyle = "#292936";
    g.fillRect(0, 0, 512, 512);
    if (k % 4 == 0) {
      for (let j = 0; j < 64; j++) {
        g.fillStyle = j % 2 ? "#151522" : "#090916";
        g.fillRect(0, j * 8, 512, 8);
      }
      g.fillStyle = "#797989";
      label("閉店   /   " + brand, 256, 203, 214, 34);
      g.fillRect(0, 431, 512, 4);
    } else if (k % 4 == 1) {
      for (let j = 0; j < 4; j++) {
        g.fillStyle = "#080818";
        g.fillRect(j * 128 + 3, 0, 121, 512);
        g.fillStyle = "#464656";
        g.fillRect(j * 128 + 6, 35, 115, 400);
        g.fillStyle = white;
        g.fillRect(j * 128 + 14, 42, 97, 7);
        g.fillRect(j * 128 + 6, 229, 115, 17);
        g.fillStyle = "#10101a";
        g.fillRect(j * 128 + 9, 305, 110, 128);
      }
      g.fillStyle = white;
      label(brand, 256, 135, 220, 55);
    } else if (k % 4 == 2) {
      g.fillStyle = "#0a0a15";
      g.fillRect(0, 0, 512, 512);
      for (let j = 0; j < 42; j++) {
        g.fillStyle = j % 6 ? "#343440" : "#808090";
        g.fillRect(j * 12, 50, 4, 462);
      }
      g.fillStyle = white;
      label(word, 256, 154, 319, 91);
      label("OPEN  /  24 HOURS", 256, 245, 185, 19);
    } else {
      for (let j = 0; j < 6; j++) {
        g.fillStyle = "#070817";
        g.fillRect(4 + j * 85, 10, 78, 482);
        for (let r = 0; r < 5; r++) {
          g.fillStyle = "rgba(255,255,255," + (0.06 + rand() * 0.31) + ")";
          g.fillRect(9 + j * 85, 17 + r * 94, 68, 86);
          for (let a = 0; a < 6; a++) {
            g.fillStyle = rand() < 0.5 ? "#121221" : "#878798";
            g.fillRect(10 + j * 85 + a * 11, 91 + r * 94, 8, -rand() * 48);
          }
        }
      }
      g.fillStyle = white;
      g.fillRect(0, 54, 512, 6);
      g.fillRect(0, 326, 512, 3);
      label(word, 254, 193, 230, 38);
    }
  }

  return { drawVerticalSign, drawBanner, drawStorefront };
}

// Portrait mask for the two faces of each portal screen.
function drawForestScreen({ g, label, ink, white }) {
  g.fillStyle = ink;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = white;
  label("F O R E S T", 256, 71, 426, 48);
  g.beginPath();
  g.ellipse(256, 222, 162, 76, 0, 0, 2 * Math.PI);
  g.fill();
  for (const [x, top, tone] of [[65, 224, "#888"], [440, 188, "#888"], [148, 197, "#444"],
    [338, 172, "#444"], [236, 130, ink], [42, 240, ink], [470, 258, ink]]) {
    g.fillStyle = tone;
    for (let i = 0; i < 5; i++) {
      const y = top + i * 31, w = 48 + i * 18;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y + 72);
      g.lineTo(x - w, y + 72);
      g.fill();
    }
  }
  g.fillStyle = ink;
  g.fillRect(0, 326, 512, 186);
  g.fillStyle = white;
  for (let i = 0; i < 3; i++) g.fillRect(188 - i * 36, 342 + i * 17, 136 + i * 72, 5);
  label("ENTER", 256, 446, 280, 30);
}
