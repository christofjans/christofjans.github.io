"use strict";

ForestWalk.createCamera = function (canvas, terrain, audio, benchmarking) {
  const { terrainHeight, lakeHalfSize, portal } = terrain;
  const { startAudio, updateAudio } = audio;
  const { sin, cos, min, max, sqrt, abs } = Math;
  // CameraUniforms stores the current frame followed by the previous frame.
  // Each vec4 packs xyz plus time, horizontal jitter, vertical jitter or noise phase.
  const vectorFloats = 4;
  const frameFloats = 4 * vectorFloats;
  const cameraData = new Float32Array(2 * frameFloats);
  function cameraVector(slot) {
    const offset = slot * vectorFloats;
    return cameraData.subarray(offset, offset + vectorFloats);
  }
  const eye = cameraVector(0);
  const right = cameraVector(1);
  const up = cameraVector(2);
  const forward = cameraVector(3);

  const walkSpeed = 3.55;
  const runSpeed = 8;
  // Camera controls and preset views
  let cameraX = 4;
  let cameraZ = 30;
  let yaw = -0.19;
  let pitch = -0.125;
  let eyeHeight = 1.62;
  const keys = new Set();
  let fixedTime = -1;

  canvas.onclick = () => {
    canvas.requestPointerLock();
    startAudio();
  };
  onmousemove = (event) => {
    if (document.pointerLockElement) {
      yaw += 0.002 * event.movementX;
      pitch = min(1.54, max(-1.54, pitch - 0.002 * event.movementY));
    }
  };
  onkeydown = (event) => {
    keys.add(event.code);
    if (!event.repeat && ["KeyW", "KeyS", "KeyD", "KeyA"].includes(event.code)) startAudio();
  };
  onkeyup = (event) => keys.delete(event.code);
  onblur = () => keys.clear();
  const poses = [
    [0, 214, 0.31, 0.22, 1.62],
    [4, 30, -0.19, -0.125, 1.62],
    [-6, 183, -1.21, 0.02, 1.62],
    [0, 153, 0.02, -0.09, 1.62],
    [25, 83, -0.54, -0.09, 1.62],
    [12, 45, -0.2, -0.51, 23],
  ];

  function followPath(seconds) {
    cameraZ = 241 - 4.36 * seconds;
    cameraX = 3 * sin(0.1 * cameraZ) + 0.84 * max(0, seconds - 42);
    yaw = 0.25 * sin(0.33 * seconds) - 0.044 * max(0, seconds - 42);
    pitch = 0.145 * cos(0.207 * seconds) - 0.22 * min(1, max(0, (seconds - 38) / 13));
    eyeHeight = 1.7 + 4.6 * Math.exp(-((seconds - 43) ** 2) / 41);
  }

  window.pose = (index) => {
    [cameraX, cameraZ, yaw, pitch, eyeHeight] = poses[index];
    fixedTime = 1;
  };
  window.seek = (seconds) => {
    followPath(seconds);
    fixedTime = seconds;
  };

  function update(elapsed, deltaTime) {
    if (benchmarking) followPath(max(0, elapsed));
    else {
      const advance = keys.has("KeyW") - keys.has("KeyS");
      const strafe = keys.has("KeyD") - keys.has("KeyA");
      const running = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const oldX = cameraX,
        oldZ = cameraZ;
      const step =
        (deltaTime * (running ? runSpeed : walkSpeed)) /
        max(1, sqrt(advance * advance + strafe * strafe));
      cameraX = max(-499, min(499, cameraX + step * (advance * sin(yaw) + strafe * cos(yaw))));
      cameraZ = max(-499, min(499, cameraZ + step * (strafe * sin(yaw) - advance * cos(yaw))));
      // Only trigger on entry, so returning via browser history is safe.
      if (Math.hypot(cameraX - portal.x, cameraZ - portal.z) <= portal.radius &&
          Math.hypot(oldX - portal.x, oldZ - portal.z) > portal.radius) {
        location.assign("https://blog.christofjans.com/vesper/index.html");
      }
      updateAudio(Math.hypot(cameraX - oldX, cameraZ - oldZ), running);
    }

    // Keep the previous camera basis for temporal reprojection.
    cameraData.copyWithin(frameFloats, 0, frameFloats);
    eye[0] = cameraX;
    let groundY = terrainHeight(cameraX, cameraZ);
    // Dry valleys outside the water quad can dip below lake level.
    if (abs(cameraX) <= lakeHalfSize && abs(cameraZ) <= lakeHalfSize) groundY = max(0, groundY);
    eye[1] = groundY + eyeHeight;
    eye[2] = cameraZ;
    eye[3] = fixedTime < 0 ? elapsed : fixedTime;
    right[0] = cos(yaw);
    right[1] = 0;
    right[2] = sin(yaw);
    right[3] = 0;
    up[0] = -sin(yaw) * sin(pitch);
    up[1] = cos(pitch);
    up[2] = cos(yaw) * sin(pitch);
    up[3] = 0;
    forward[0] = sin(yaw) * cos(pitch);
    forward[1] = sin(pitch);
    forward[2] = -cos(yaw) * cos(pitch);
    forward[3] = 0;
  }

  return {
    update,
    cameraData,
    get forwardX() {
      return forward[0];
    },
    get forwardZ() {
      return forward[2];
    },
    get x() {
      return cameraX;
    },
    get z() {
      return cameraZ;
    },
  };
};
