"use strict";

function createMinimap() {
  const streets = document.getElementById("streets");
  const marker = document.getElementById("portal-marker");
  const markerLimit = 90 - marker.r.baseVal.value - marker.getAttribute("stroke-width") / 2;
  const heading = document.getElementById("heading");

  // Trace the same curved centerlines as the streets drawn over the fill.
  let fills = "";
  for (const { x, z } of plazas) {
    fills += "M";
    for (const [dx, dz] of [[1,0], [0,1], [-1,0], [0,-1]]) {
      for (let t = -LOT / 2; t < LOT / 2; t += 5) {
        const [a, b] = layout.world(x + dx*t + dz*LOT/2, z + dz*t - dx*LOT/2);
        fills += a.toFixed(2) + " " + (-b).toFixed(2) + " ";
      }
    }
    fills += "Z";
  }
  document.getElementById("plazas").setAttribute("d", fills);

  // Batch the three street widths so moving the map only changes one transform.
  const paths = new Map();
  for (const { x, z, axis, lanes } of roads.edges) {
    let path = "M";
    for (let t = 0; t <= LOT; t += 5) {
      const [a, b] = layout.world(x + (axis ? 0 : t), z + (axis ? t : 0));
      path += a.toFixed(2) + " " + (-b).toFixed(2) + " ";
    }
    paths.set(lanes, (paths.get(lanes) || "") + path);
  }
  for (const [lanes, d] of paths) {
    const path = document.createElementNS(streets.namespaceURI, "path");
    path.setAttribute("d", d);
    path.setAttribute("stroke-width", .7 + 2.8 * lanes);
    streets.appendChild(path);
  }

  const lawn = document.getElementById("lawn"), home = document.getElementById("home");
  lawn.setAttribute("d", "M" + park.outline.map(([x,z]) => x + " " + -z).join(" ") + "Z");
  let lastX, lastZ, lastYaw;
  return ({ x, z, yaw }) => {
    if (x !== lastX || z !== lastZ) {
      streets.setAttribute("transform", `translate(${-x} ${z})`);
      lawn.setAttribute("transform", streets.getAttribute("transform"));
      const dx = park.x - x, dy = z - park.z, distance = Math.hypot(dx, dy);
      const outside = distance > 90 && park.outline.every(([a,b]) => (a-x)**2 + (b-z)**2 >= 90**2);
      home.setAttribute("visibility", outside ? "visible" : "hidden");
      if (outside) home.setAttribute("transform", "translate(" + 84*dx/distance + " " + 84*dy/distance + ")");
      const px = portal.x - x, py = z - portal.z;
      const scale = markerLimit / Math.max(markerLimit, Math.hypot(px, py));
      marker.setAttribute("transform", "translate(" + px * scale + " " + py * scale + ")");
      lastX = x;
      lastZ = z;
    }
    if (yaw !== lastYaw) {
      heading.setAttribute("transform", `rotate(${yaw * 180 / Math.PI})`);
      lastYaw = yaw;
    }
  };
}
