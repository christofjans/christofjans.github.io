"use strict";

// Sculpt in the projector's frame so terrain slope can't separate the parts.
function buildBuddha(vertices, indices, oval) {
  const { sin, cos, PI, abs, exp, max, min } = Math;
  const bell = t => exp(-t * t);
  const clamp = t => min(1, max(0, t));
  const part = (x, y, d, ...args) =>
    oval(x, y + projector.ground - elevation(park.x + x, park.z - d), d, ...args);

  // Sweep closed rings, then derive smooth normals from the displaced surface.
  function surface(cols, rows, point) {
    const stride = GARDEN_VERTEX_FLOATS, start = vertices.length / stride;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < cols; i++) {
        const [x, y, d, tone] = point(2 * PI * i / cols, j / rows);
        vertices.push(x, y + projector.ground, -d, 0, 0, 0, tone);
      }
    }
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = start + j * cols + i, b = i + 1 === cols ? a + 1 - cols : a + 1;
        if (j) indices.push(a - cols, b - cols, b, a - cols, b, a);
        const left = (i ? a - 1 : a + cols - 1) * stride, right = b * stride;
        const low = (j ? a - cols : a) * stride, high = (j < rows ? a + cols : a) * stride;
        for (let k = 0; k < 3; k++) {
          const u = (k + 1) % 3, v = (k + 2) % 3;
          vertices[a * stride + 3 + k] =
            (vertices[right + u] - vertices[left + u]) * (vertices[high + v] - vertices[low + v]) -
            (vertices[right + v] - vertices[left + v]) * (vertices[high + u] - vertices[low + u]);
        }
      }
    }
  }

  // Catmull-Rom interpolation between anatomical cross-sections.
  function profile(sections, t) {
    const p = t * (sections.length - 1), i = min(Math.floor(p), sections.length - 2), f = p - i;
    return sections[i].map((b, k) => {
      const a = sections[max(0, i - 1)][k], c = sections[i + 1][k];
      const d = sections[min(i + 2, sections.length - 1)][k];
      return b + .5 * f * (c - a + f * (2*a - 5*b + 4*c - d + f * (3*(b-c) + d-a)));
    });
  }

  // Jaw, cheeks and temples. Concentrate the angular samples around the face.
  const head = [
    [3.37,.01,.02,.22], [3.4,.15,.19,.19], [3.5,.26,.32,.095],
    [3.63,.335,.393,.026], [3.78,.38,.423,.005], [3.93,.389,.43,0],
    [4.08,.39,.437,-.008], [4.22,.376,.415,-.018], [4.4,.27,.31,-.02],
    [4.5,.01,.01,0]
  ];
  surface(144, 108, (angle, t) => {
    const a = angle - .68 * sin(angle), front = cos(a);
    const [y, w, r, center] = profile(head, t);
    const x = -w * sin(a), u = abs(x);
    let d = center + r * front, tone = 1;
    if (front > 0) {
      const eye = (u - .158) / .111, lid = y - 3.854 - .022 * eye * eye - .008 * eye;
      const arch = y - 3.996 + .045 * eye * eye;
      const span = bell(eye ** 4);
      const lip = y - 3.574 - .018 * (u / .127) ** 2;
      const mouth = bell((u / .128) ** 4);
      const relief =
        .044 * bell((u-.21)/.13) * bell((y-3.76)/.13) -
        .038 * bell(eye/1.18) * bell((y-3.887)/.067) +
        .032 * bell(eye/1.36) * bell(arch/.044) +
        span * (.031 * bell((lid-.022)/.026) - .012 * bell(lid/.009)) +
        .083 * bell(u/.049) * bell((y-3.81)/.154) +
        .086 * bell(u/.057) * bell((y-3.723)/.048) +
        .049 * bell((u-.061)/.03) * bell((y-3.704)/.028) +
        .026 * bell(u/.148) * bell((y-3.59)/.083) +
        mouth * (.032 * bell((lip-.018-.009*bell((u-.036)/.02))/.017) +
          .036 * bell((lip+.021)/.021) - .009 * bell(lip/.008)) +
        .027 * bell(u/.11) * bell((y-3.46)/.043);
      d += relief * clamp(front * 3);
      tone -= .8 * span * bell(lid/.01) + .48 * bell(eye/1.15) * bell(arch/.014) +
        .75 * mouth * bell(lip/.009) + .79 * bell((u-.053)/.019) * bell((y-3.69)/.01);
    }
    return [x,y,d,tone];
  });
  part(0,4.025,.43,.022,.022,.018,2);
  for (const s of [-1,1]) {
    part(s*.392,3.769,.004,.078,.239,.081,.87,-s*.13);
    part(s*.419,3.828,.054,.039,.124,.035,.39,-s*.17);
    part(s*.407,3.79,.079,.017,.079,.018,.88,-s*.18);
  }

  // Stagger the curls along a hairline that drops behind the ears.
  part(0,4.164,-.052,.42,.39,.455,.38,0,40);
  part(0,4.51,-.055,.19,.188,.2,.47);
  for (let j = 0; j < 9; j++) {
    const a = j * .177, count = Math.round(32 * cos(a));
    for (let i = 0; i < count; i++) {
      const b = (i + .5 * (j % 2)) * 2 * PI / count;
      const h = a - .56 * (1 - cos(b)) * (1 - j / 9) - .057 * cos(6*b) * max(0,cos(b)) * (1 - j / 9);
      part(.412*cos(h)*sin(b),4.173+.39*sin(h),.456*cos(h)*cos(b)-.052,
        .052,.055,.052,.64,0,8);
    }
  }

  // The robe sweeps from under one arm across the opposite shoulder.
  const body = [
    [1.22,.68,.39],[1.58,.82,.51],[1.98,.74,.505],[2.36,.73,.46],
    [2.74,.857,.51],[2.99,.91,.47],[3.135,.793,.366],[3.225,.49,.305],
    [3.31,.286,.268],[3.49,.259,.263],[3.64,.29,.26]
  ];
  surface(152, 144, (a,t) => {
    const [y,w,r] = profile(body,t), x = -w*sin(a);
    const hem = y - 2.71 - .68*x - .29*x*x;
    const cloth = clamp(.5-hem*10) * clamp((3.33-y)*11);
    const fold = 24*hem + 1.8*sin(4*hem+x) + 2*x;
    const ridge = .5+.5*cos(fold);
    const thick = cloth*(.021+.046*ridge+.036*bell(hem/.079));
    return [x-thick*sin(a),y,(r+thick)*cos(a),(.98-cloth*(.38-.24*ridge))*clamp(.64+(3.44-y)*1.6)];
  });

  for (const s of [-1,1]) {
    const arm = [
      [1.866,.96,.175,.04,.05],[1.952,.977,.16,.194,.21],[2.12,.978,.091,.215,.24],
      [2.49,.92,.018,.211,.254],[2.86,.831,0,.248,.3],[3.04,.78,0,.212,.245],
      [3.15,.686,0,.116,.147],[3.17,.637,0,.01,.01]
    ];
    surface(32,42,(a,t) => {
      const [y,x,d,w,r] = profile(arm,t);
      const f = s > 0 ? .014*cos(27*y+4*cos(a)+2*sin(5*y)) : 0;
      return [s*x-(w+f)*sin(a),y,d+(r+f)*cos(a),s > 0 ? .73+7*f : .96];
    });
    // Forearms taper toward the overlapping palms in the lap.
    surface(32,30,(a,t) => {
      const r = (.115+.085*sin(PI*t)) * (.01+.99*clamp(12*min(t,1-t)));
      return [s*(.231+.824*t),1.88+.055*s+.17*t-.045*s*t-r*cos(a)*s,.766-.616*t*t+r*sin(a),.92];
    });
    part(s*.151,1.891+s*.057,.765,.285,.079,.164,.94,s*.14);
    for (let j=0; j<4; j++)
      part(-s*.052,1.891+s*.056,.711+j*.063,.194-.011*j,.038,.037,.89,-s*.06,16);
    part(s*.094,2.023,.863,.044,.14,.051,.97,s*.77);

    // Knees, crossed shins and upturned feet.
    part(s*.79,1.443,.298,.941,.355,.565,.61,s*.099,40);
    part(s*.679,1.318+s*.04,.783,.959,.24,.307,.63,s*.161,40);
    part(-s*.43,1.59+s*.047,.887,.434,.132,.216,.95,-s*.31,32);
    for (let j=0; j<5; j++)
      part(-s*(.775-.021*j),1.727+s*.047,.78+j*.069,.116-.009*j,.055,.042,.93,-s*.34,12);
  }
}
