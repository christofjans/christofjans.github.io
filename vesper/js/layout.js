"use strict";

// Two reversible shears followed by a rotation around the starting point.
// Each wave is [amplitude, spatial frequency, phase].
const layout = (() => {
  const angle = 0.26,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const avenues = [
    [13, 0.018, 0.4],
    [3, 0.032, -1.2],
  ];
  const streets = [
    [11, 0.021, -0.7],
    [3, 0.035, 1.3],
  ];
  const wave = (terms, t) => terms.reduce((v, [a, k, p]) => v + a * Math.sin(k * t + p), 0);
  const ox = wave(avenues, START_Z),
    oz = wave(streets, 0);
  // Invert the small displacement by fixed-point iteration. The camera
  // flight uses the original mapping along the protected avenue.
  function world(x, z) {
    let u = x, v = z;
    for (let i = 0; i < 6; i++) {
      const [dx, dz] = roads.offset(u, v);
      u = x - dx;
      v = z - dz;
    }
    return originalWorld(u, v);
  }
  function originalWorld(x, z) {
    x += wave(avenues, z) - ox;
    z += wave(streets, x) - oz - START_Z;
    return [c * x + s * z, START_Z + c * z - s * x];
  }
  function grid(x, z) {
    const u = c * x - s * (z - START_Z);
    const v = START_Z + s * x + c * (z - START_Z) - wave(streets, u) + oz;
    const a = u - wave(avenues, v) + ox;
    const [dx, dz] = roads.offset(a, v);
    return [a + dx, v + dz];
  }
  function heading(x, z, alongX = false) {
    const [a, b] = world(x, z);
    const [d, e] = world(x + (alongX ? 0.1 : 0), z + (alongX ? 0 : 0.1));
    return alongX ? Math.atan2(b - e, d - a) : Math.atan2(d - a, e - b);
  }
  // Emit the same inverse for the ground plane.
  const expr = (terms, t) =>
    terms.map(([a, k, p]) => a.toFixed(1) + "*sin(" + k + "*" + t + " + " + p + ")").join(" + ");
  const derivative = (terms, t) =>
    terms.map(([a, k, p]) => a * k + "*cos(" + k + "*" + t + " + " + p + ")").join(" + ");
  const wgsl = `
fn streetGrid(p:vec2f)->vec4f{
 let u=${c}*p.x-${s}*(p.y-START_Z);
 let v=START_Z+${s}*p.x+${c}*(p.y-START_Z)-(${expr(streets, "u")}) + ${oz};
 let f=${derivative(avenues, "v")};
 let h=${derivative(streets, "u")};
 // Gradient lengths convert coordinate differences to perpendicular distances.
 let scale=vec2f(length(vec2f(1.+f*h,f)),length(vec2f(h,1.)));
 return vec4f(u-(${expr(avenues, "v")}) + ${ox},v,scale);
}`;
  return { world, originalWorld, grid, heading, wgsl };
})();
