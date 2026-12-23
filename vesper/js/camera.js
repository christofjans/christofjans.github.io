"use strict";

/**
 * Reused each frame. The forward vector shares storage with the GPU uniform.
 * @typedef {Object} CameraState
 * @property {number} x World-space eye position along X.
 * @property {number} y Eye height in world space.
 * @property {number} z World-space eye position along Z.
 * @property {number} time Scene time in seconds.
 * @property {number} yaw Heading in radians.
 * @property {Float32Array} values Four vec4s matching the WGSL Camera.
 * @property {Float32Array} forward View direction.
 */
function createCamera(canvas, obstacles, bench) {
  const { sin, cos, abs, min, max } = Math;
  const startZ = park.z - 8;
  let flying = location.hash === "#fly",
    x = park.x,
    z = startZ,
    y = elevation(x, z) + 1.68,
    yaw = 0,
    pitch = 0.16,
    time = 0,
    prev = 0,
    fixed = false;
  const keys = new Set(),
    values = new Float32Array(16);
  const pressed = (code) => (keys.has(code) ? 1 : 0);
  const forward = values.subarray(12, 15);
  // Eye position, scene time and yaw, plus the packed uniform values.
  /** @type {CameraState} */
  const state = { x, y, z, time, yaw, values, forward };

  canvas.addEventListener("click", () => canvas.requestPointerLock());
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement) {
      yaw += e.movementX * 0.0018;
      pitch = max(-1.48, min(1.48, pitch - e.movementY * 0.0018));
    }
  });
  // Physical key positions, so WASD works on any keyboard layout.
  window.addEventListener("keydown", (e) => keys.add(e.code));
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());
  window.addEventListener("hashchange", () => {
    if (flying === (location.hash === "#fly")) return;
    flying = location.hash === "#fly";
    // A free camera may be over a building. Resume walking at a safe spot.
    if (!flying && !fixed) {
      x = park.x;
      z = startZ;
    }
  });
  function canMoveTo(nextX, nextZ) {
    const [u, v] = layout.grid(nextX, nextZ);
    if (abs(u) > HALF_EXTENT - 1 || abs(v) > HALF_EXTENT - 1) return false;
    if (flying) return true;
    if (Math.hypot(nextX - park.x, nextZ - park.z) < 1.35) return false;
    for (let i = 0; i < obstacles.length; i += OBSTACLE_FLOATS) {
      const dx = nextX - obstacles[i],
        dz = nextZ - obstacles[i + 1];
      if (abs(dx) > 24 || abs(dz) > 24) continue;
      const cosAngle = obstacles[i + 4],
        sinAngle = obstacles[i + 5];
      if (abs(cosAngle * dx - sinAngle * dz) < obstacles[i + 2] && abs(sinAngle * dx + cosAngle * dz) < obstacles[i + 3])
        return false;
    }
    return true;
  }
  window.pose = (eyeX, eyeY, eyeZ, viewYaw, viewPitch) => {
    fixed = true;
    x = eyeX;
    y = eyeY;
    z = eyeZ;
    yaw = viewYaw;
    pitch = viewPitch;
    time = 3;
  };
  function fly(t) {
    const along = START_Z + t * 5.4;
    [x, z] = layout.originalWorld(3.7 * sin(t * 0.22), along);
    y = elevation(x, z) + 1.68 + 5 * sin(t * 0.10472) ** 4;
    yaw = layout.heading(0, along) + 0.46 * sin(t * 0.37);
    pitch = 0.14 + 0.2 * sin(t * 0.26);
  }
  window.flyAt = (t) => {
    fixed = true;
    fly(t);
    time = t;
  };

  function update(now, flightTime) {
    const dt = min(0.05, (now - prev) * 0.001);
    prev = now;
    if (flightTime !== undefined) {
      time = flightTime;
      fly(time);
    } else if (!fixed) {
      time += dt;
      const moveForward = pressed("KeyW") - pressed("KeyS"),
        right = pressed("KeyD") - pressed("KeyA"),
        lift = flying ? pressed("Space") - pressed("KeyQ") : 0;
      if (moveForward || right || lift) {
        const sprint = pressed("ShiftLeft") || pressed("ShiftRight");
        const along = flying ? moveForward * cos(pitch) : moveForward,
          up = flying ? lift + moveForward * sin(pitch) : 0,
          distance = dt * (flying ? 16 : 4.8) * (sprint ? 2 : 1) / max(1, Math.hypot(along, right, up)),
          nextX = x + (along * sin(yaw) + right * cos(yaw)) * distance,
          nextZ = z + (along * cos(yaw) - right * sin(yaw)) * distance;
        const walking = !bench && !flying;
        const wasOutside = walking && Math.hypot(x - portal.x, z - portal.z) > portal.radius;
        if (canMoveTo(nextX, z)) x = nextX;
        if (canMoveTo(x, nextZ)) z = nextZ;
        y += up * distance;
        if (wasOutside && Math.hypot(x - portal.x, z - portal.z) <= portal.radius) {
          location.assign("https://blog.christofjans.com/forest/index.html");
        }
      }
      const floor = elevation(x, z) + 1.68;
      y = flying ? max(floor, y) : floor;
    }
    // WGSL Camera packs eye/time, right/projection scale, up and front into four vec4s.
    values[0] = x;
    values[1] = y;
    values[2] = z;
    values[3] = time;
    values[4] = cos(yaw);
    values[5] = 0;
    values[6] = -sin(yaw);
    values[7] = (FOCAL_SCALE * CANVAS_HEIGHT) / CANVAS_WIDTH;
    values[8] = -sin(yaw) * sin(pitch);
    values[9] = cos(pitch);
    values[10] = -cos(yaw) * sin(pitch);
    forward[0] = sin(yaw) * cos(pitch);
    forward[1] = sin(pitch);
    forward[2] = cos(yaw) * cos(pitch);
    state.x = x;
    state.y = y;
    state.z = z;
    state.time = time;
    state.yaw = yaw;
    return state;
  }

  return { update };
}
