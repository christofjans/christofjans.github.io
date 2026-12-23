"use strict";

function createSnapshot(canvas) {
  const map = document.getElementById("minimap");
  const flash = document.getElementById("flash");
  let pending = 0;
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyP" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      pending++;
    }
  });

  async function capture() {
    const photo = document.createElement("canvas");
    photo.width = canvas.width;
    photo.height = canvas.height;
    const ctx = photo.getContext("2d");
    ctx.drawImage(canvas, 0, 0);

    // Freeze both layers before decoding the SVG, while the camera still matches.
    const bounds = map.getBoundingClientRect();
    const style = getComputedStyle(map);
    const border = parseFloat(style.borderWidth);
    const size = bounds.width - 2 * border;
    const svg = map.cloneNode(true);
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.style.background = style.backgroundColor;
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(new XMLSerializer().serializeToString(svg));
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const outline = style.borderColor;
    ctx.scale(photo.width / innerWidth, photo.height / innerHeight);
    ctx.translate(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await image.decode();

    const radius = size / 2;
    function circle(r) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.save();
    ctx.shadowColor = "#0009";
    ctx.shadowBlur = 18 * ctx.getTransform().a;
    ctx.fillStyle = "#030919aa";
    circle(radius + border + 4);
    ctx.arc(0, 0, radius + border, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.restore();
    ctx.save();
    circle(radius);
    ctx.clip();
    ctx.drawImage(image, -radius, -radius, size, size);
    ctx.restore();
    circle(radius + border / 2);
    ctx.lineWidth = border;
    ctx.strokeStyle = outline;
    ctx.stroke();

    flash.animate([{ opacity: 0.85 }, { opacity: 0 }], 180);
    const blob = await new Promise(resolve => photo.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Vesper-" + stamp + ".png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  return () => {
    if (!pending) return;
    pending--;
    capture().catch(error => console.error("Snapshot failed", error));
  };
}
