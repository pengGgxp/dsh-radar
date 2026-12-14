/* DSH Radar floating capsule geometry. Classic JS; pure and DOM-free. */
const RadarPosition = (function () {
  'use strict';

  var SAFE = 12;

  function finite(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  function axis(value, size, viewport) {
    var extent = Math.max(0, finite(size, 0));
    var view = Math.max(0, finite(viewport, 0));
    var available = view - extent;
    /* A normal viewport can honour a 12px inset on both sides. When the
       viewport is narrower than the floating element plus both insets, keep
       the element in the viewport instead of producing an inverted range. */
    var min = available >= SAFE * 2 ? SAFE : 0;
    var max = available >= 0 ? (available >= SAFE * 2 ? available - SAFE : available) : 0;
    return { min: min, max: Math.max(min, max) };
  }

  function clamp(x, y, width, height, viewportWidth, viewportHeight) {
    var xr = axis(x, width, viewportWidth);
    var yr = axis(y, height, viewportHeight);
    var px = finite(x, xr.min);
    var py = finite(y, yr.min);
    return {
      x: Math.min(xr.max, Math.max(xr.min, px)),
      y: Math.min(yr.max, Math.max(yr.min, py))
    };
  }

  function moved(dx, dy) {
    var x = finite(dx, 0), y = finite(dy, 0);
    return x * x + y * y >= 25;
  }

  return { clamp: clamp, moved: moved };
})();
