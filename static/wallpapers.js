"use strict";

(() => {
  const dayLength = 86_400_000;
  const surfaces = Array.from(document.querySelectorAll(".scenic-surface"));
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  let dayTimer;

  document.querySelector("#next-scene").addEventListener("click",()=>updateWallpaper(true));
  function updateWallpaper(advance = false) {
    clearTimeout(dayTimer);
    const { day, changed } = applyDailyWallpaper(true, advance);
    if (changed && !motion.matches) {
      for (const surface of surfaces) {
        if (!surface.hidden) surface.dataset.wallpaperChange = "true";
      }
    }
    const nextMidnight = Date.parse(day + "T00:00:00+08:00") + dayLength;
    dayTimer = setTimeout(updateWallpaper, Math.max(100, nextMidnight - Date.now() + 50));
  }

  function clearDepth(surface) {
    for (const name of ["--scene-x", "--scene-y", "--foreground-x", "--foreground-y", "--air-x", "--air-y"]) {
      surface.style.removeProperty(name);
    }
  }

  for (const surface of surfaces) {
    let frame = 0;
    let point = null;
    surface.addEventListener("animationend",event=>{
      if (event.animationName==="wallpaper-reveal") delete surface.dataset.wallpaperChange;
    });
    surface.addEventListener("pointermove", event => {
      if (motion.matches || !pointer.matches || event.pointerType !== "mouse") return;
      point = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!point || surface.hidden) return;
        const bounds = surface.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const x = (point.x - bounds.left) / bounds.width - .5;
        const y = (point.y - bounds.top) / bounds.height - .5;
        surface.style.setProperty("--scene-x", (x * -13).toFixed(1) + "px");
        surface.style.setProperty("--scene-y", (y * -9).toFixed(1) + "px");
        surface.style.setProperty("--foreground-x", (x * -19).toFixed(1) + "px");
        surface.style.setProperty("--foreground-y", (y * -14).toFixed(1) + "px");
        surface.style.setProperty("--air-x", (x * 10).toFixed(1) + "px");
        surface.style.setProperty("--air-y", (y * 8).toFixed(1) + "px");
      });
    });
    surface.addEventListener("pointerleave", () => {
      point = null;
      clearDepth(surface);
    });
    const resetDepth = () => {
      point = null;
      clearDepth(surface);
    };
    motion.addEventListener("change",resetDepth);
    pointer.addEventListener("change",resetDepth);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateWallpaper();
  });
  updateWallpaper();
})();
