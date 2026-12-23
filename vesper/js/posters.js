"use strict";

function createPosterPainters({ g, rand, label, ink, white }) {
  const { PI } = Math;
  function ring(x, y, r, l = 3) {
    g.lineWidth = l;
    g.beginPath();
    g.arc(x, y, r, 0, PI * 2);
    g.stroke();
  }
  function drawPoster(k, brand, word) {
    g.save();
    g.translate(256, 204);
    g.scale(1, 0.71);
    if (k % 4 == 0) {
      // orbital wireframe
      g.rotate(-0.4);
      for (let j = 1; j <= 13; j++) {
        g.beginPath();
        g.ellipse(0, 0, (173 * j) / 13, 173, 0, 0, 7);
        g.stroke();
      }
      g.lineWidth = 7;
      g.beginPath();
      g.ellipse(0, 0, 237, 59, 0, 0, 7);
      g.stroke();
    } else if (k % 4 == 1) {
      g.beginPath();
      g.moveTo(-233, 0);
      g.quadraticCurveTo(0, -231, 233, 0);
      g.quadraticCurveTo(0, 231, -233, 0);
      g.fill();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(0, 0, 115, 0, 7);
      g.fill();
      ring(0, 0, 88, 6);
      ring(0, 0, 53, 21);
      for (let j = 0; j < 72; j++) {
        g.rotate(PI / 36);
        g.fillRect(-1, 116, 3, 66 * rand());
      }
    } else if (k % 4 == 2) {
      for (let j = 0; j < 24; j++) {
        g.rotate(PI / 12);
        g.beginPath();
        g.ellipse(52, 0, 131, 49, k * 0.09, 0, 7);
        g.stroke();
      }
      ring(0, 0, 194);
    } else {
      g.beginPath();
      g.arc(0, 0, 181, 0, 7);
      g.fill();
      g.fillStyle = ink;
      for (let j = 0; j < 12; j++) g.fillRect(-190, -54 + j * 21, 380, j + 2);
      g.beginPath();
      g.moveTo(-230, 177);
      g.lineTo(21, -42);
      g.lineTo(211, 177);
      g.fill();
      g.fillStyle = white;
      label(word.slice(0, 2), 0, 113, 109, 51);
    }
    g.restore();
    label(brand, 256, 393, 410, 65);
    label(word + "    /    SERIES  " + (40 + k), 256, 460, 322, 21);
    label("N° " + (708 + k) + "   —   " + brand + "   INDUSTRIES", 137, 30, 222, 12);
    for (let j = 0; j < 30; j++) g.fillRect(365 + j * 4, 21, rand() * 4, 17);
  }

  function drawCampaign(k) {
    const [name, copy] = posterCampaigns[k].split(" ");
    function oval(x, y, w, h = w, color = white) {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, 2 * PI);
      g.fill();
    }
    function path(d, color = white, width = 0) {
      const p = new Path2D(d);
      if (width) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke(p);
      } else {
        g.fillStyle = color;
        g.fill(p);
      }
    }
    g.save();
    g.lineJoin = g.lineCap = "round";
    const reverse = k % 3 === 1;
    g.fillStyle = white;
    label(name, 256, reverse ? 79 : 396, 438, 81, k % 2 ? "Impact" : "Arial Black");
    label(copy, 256, 472, 142, 25);
    g.fillRect(34, 469, 132, 4);
    g.fillRect(346, 469, 132, 4);
    g.translate(256, reverse ? 286 : 175);
    g.scale(1, .83);
    if (k < 8) drawMascot(k, oval, path);
    else drawEmblem(k, oval, path);
    g.restore();
  }

  function drawMascot(k, oval, path) {
    // Ears, helmets and silhouettes behind the face.
    if (k === 3) ring(0, 0, 165, 12);
    if (k === 4) path("M0 -85 Q12 -185 109 -170 Q82 -102 0 -85");
    if (k === 6) oval(0, -66, 84);
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      if (k === 0 || k === 2) {
        path(k === 0 ? "M52 -68 L124 -148 L123 8" : "M32 -58 L163 -160 L112 36");
        path("M81 -70 L114 -111 L106 -47", ink);
      }
      if (k === 1) {
        oval(55, -91, 33, 91);
        oval(55, -112, 13, 52, ink);
      }
      if (k === 5 || k === 6) oval(111, -48, 53);
      path("M183 -105 l7 25 21 7 -21 7 -7 25 -7 -25 -21 -7 21 -7Z");
      g.restore();
    }
    oval(0, 13, k === 7 ? 102 : 139, k === 7 ? 148 : 107);
    for (const s of [-1, 1]) {
      oval(s*52, 4, 15, 22, ink);
      oval(s*52-4, -5, 6);
      oval(s*78, 35, 14, 6, "#888");
    }
    path("M-21 28 Q-11 46 0 28 Q11 46 21 28", ink, 6);
    if (k === 3) path("M-17 25 H17 L0 47", ink);
    if (k === 0 || k === 1 || k === 5) {
      path("M-96 68 H96 L69 164 H-69Z", ink, 16);
      path("M-96 68 H96 L69 164 H-69Z");
      if (k === 0) path("M-85 96 Q-60 78 -34 96 T18 96 T70 96 M68 66 L169 5 M84 68 L187 29", "#777", 9);
      else if (k === 1) {
        path("M51 90 L126 -12", "#777", 13);
        for (let i=-2;i<=2;i++) oval(i*25, 133+i%2*10, 10, 10, ink);
      } else path("M-16 140 L14 94 M-22 128 Q-31 90 3 91 M22 106 Q30 140 -4 143", ink, 9);
    }
  }

  function drawEmblem(k, oval, path) {
    const line = (d, width = 14) => path(d, white, width);
    switch (k) {
      case 8:
        oval(0, 53, 157, 57);
        path("M-178 12 Q-177 -154 175 -65 L179 12Z");
        path("M-97 12 L-19 -80 M-8 12 L62 -76 M76 12 L138 -62", ink, 16);
        break;
      case 9:
        ring(0, 0, 145, 13);
        for (let i=0;i<9;i++) {
          path("M17 6 L124 7 Q127 50 102 74Z");
          g.rotate(2*PI/9);
        }
        break;
      case 10:
        line("M95 0 Q219 -18 112 79 H80 M-55 -42 Q-95 -71 -55 -124 M9 -42 Q-31 -80 9 -148 M-142 133 H142");
        path("M-118 -12 H118 Q118 114 0 114 Q-118 114 -118 -12");
        break;
      case 11:
        oval(0,-68,85);
        path("M-90 0 H90 L0 169Z");
        path("M-68 0 L22 102 M68 0 L-22 102",ink,10);
        break;
      case 12:
        g.rotate(.7);
        line("M0 -174 V174");
        for (let y of [-109,-18,73]) oval(0,y,58,40);
        break;
      case 13:
        line("M-189 0 Q0 -226 189 0 Q0 226 -189 0Z");
        ring(0,0,67,19);
        oval(0,0,31);
        break;
      case 14:
        for(let i=0;i<6;i++){
          line("M0 0 L70 -33 V-103");
          oval(70,-103,25);
          g.rotate(PI/3);
        }
        break;
      case 15:
        line("M-125 16 C-213 -127 -42 -175 0 -74 C42 -175 213 -127 125 16 L0 149 L-80 71 M-186 23 H-50 L-20 -32 L10 72 L43 23 H186");
        break;
      case 16:
        for(let i=0;i<4;i++){
          line("M-99 -99 H99 V99");
          for(let x=-75;x<=75;x+=30) line("M"+x+" -114 v-35");
          g.rotate(PI/2);
        }
        path("M-61 -61 H61 V61 H-61Z");
        break;
      case 17:
        line("M-132 31 V-11 A132 132 0 0 1 132 -11 V31",25);
        for(let s of [-1,1]) oval(115*s,63,42,69);
        break;
      case 18:
        line("M0 -144 L-155 119 H155Z M-199 13 L-69 -24 L93 19 L197 -16 M102 41 L197 15 M118 68 L197 49");
        break;
      case 19:
        path("M-168 -96 L-69 -58 L-28 -99 Q33 11 164 42 L179 98 H-177Z");
        path("M-165 69 H166 M-82 21 L-13 -21 M-25 31 L30 0",ink,15);
        break;
      case 20:
        line("M-50 -149 H50 M0 -142 V-75 M-93 -70 H93 L116 138 H-116Z",21);
        oval(0,32,53);
        break;
      case 21:
        line("M-167 -44 L-98 -120 H98 L167 -44 L0 140Z M-167 -44 H167 M0 140 L-67 -44 L0 -120 L67 -44 L0 140");
        break;
      case 22:
        for(let r=55;r<160;r+=21) ring(0,0,r,8);
        oval(0,0,37);
        line("M170 -126 V-13 L81 82",19);
        break;
      case 23:
        line("M-96 -90 H96 Q150 -90 163 72 Q163 152 72 52 H-72 Q-163 152 -163 72 Q-150 -90 -96 -90Z M-110 -14 H-46 M-78 -46 V18",21);
        oval(65,0,15); oval(102,-33,15);
        break;
      case 24:
        ring(0,0,146,19);
        for(let i=0;i<5;i++){
          oval(0,-83,38);
          g.rotate(2*PI/5);
        }
        oval(0,0,14);
        break;
      case 25:
        for(let i=-8;i<=8;i++) {
          const h=23+111*Math.cos(i*.74)**2;
          line("M"+i*23+" "+(-h)+" v"+2*h,15);
        }
        break;
      case 26:
        g.rotate(.55);
        path("M0 -175 Q28 -145 23 -43 L173 44 V69 L22 33 L14 119 L62 150 V164 L0 152 L-62 164 V150 L-14 119 L-22 33 L-173 69 V44 L-23 -43 Q-28 -145 0 -175");
        break;
      case 27:
        path("M-191 -88 H52 Q102 -88 194 71 H-191Z");
        path("M-191 -43 H80 L111 1 H-191Z",ink);
        line("M-188 106 H184");
        break;
      case 28:
        oval(-22,0,147); oval(35,-40,134,134,ink);
        path("M70 -100 L86 -25 L152 -8 L86 7 L70 82 L54 7 L-12 -8 L54 -25Z");
        break;
      case 29:
        path("M-189 -85 H179 Q162 0 70 0 L40 77 L114 117 H-123 L-58 77 L-74 0 Q-158 0 -189 -85");
        line("M-63 -124 L-89 -158 M0 -124 V-165 M63 -124 L89 -158");
        break;
      case 30:
        oval(90,-68,68);
        path("M-207 119 L-46 -141 L61 32 L99 -18 L205 119Z");
        path("M-142 83 L-46 -81 L-16 -26Z",ink);
        break;
      case 31:
        line("M0 -157 L145 -81 V78 L0 157 L-145 78 V-81Z M-145 -81 L0 0 L145 -81 M0 0 V157 M-72 -117 L72 -42 V117",17);
    }
  }

  return { drawPoster, drawCampaign };
}
