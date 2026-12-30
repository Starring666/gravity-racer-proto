import * as THREE from 'three';

// The sun and all rigid scenery are stationary between layout changes.
// Keep Three's actual packed PCF map and depth buffer. Save only the small
// rectangles about to be overwritten by moving casters, then put them back
// before the next pass. This also restores shadows when a car disappears.
const size = 512;
function patchList() {
  const slots = Array.from({length: 32}, () => new THREE.Vector4());
  const offsets = new Int32Array(2 * slots.length);
  let count = 0, overflow = false;

  function add(x, y, right, top) {
    if (right <= x || top <= y) return;
    // Combine overlapping footprints (e.g. four wheels and one chassis).
    for (let i = 0; i < count; i++) {
      const r = slots[i];
      if (x > r.z + 3 || right < r.x - 3 || y > r.w + 3 || top < r.y - 3) continue;
      x = Math.min(x, r.x); y = Math.min(y, r.y);
      right = Math.max(right, r.z); top = Math.max(top, r.w);
      r.copy(slots[--count]);
      i = -1;
    }
    if (count === slots.length) overflow = true;
    else slots[count++].set(x, y, right, top);
  }

  function pack() {
    if (overflow) return false;
    let x = 0, y = 0, row = 0;
    for (let i = 0; i < count; i++) {
      const r = slots[i], w = r.z-r.x, h = r.w-r.y;
      if (x+w > size) { x = 0; y += row; row = 0; }
      if (!Number.isFinite(w+h) || w > size || y+h > size) return false;
      offsets[i*2] = x; offsets[i*2+1] = y;
      x += w; row = Math.max(row, h);
    }
    return true;
  }

  function copy(gl, restore) {
    const mask = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
    for (let i = 0; i < count; i++) {
      const r = slots[i], x = offsets[2*i], y = offsets[2*i+1];
      const u = x+r.z-r.x, v = y+r.w-r.y;
      if (restore) gl.blitFramebuffer(x,y,u,v,r.x,r.y,r.z,r.w,mask,gl.NEAREST);
      else gl.blitFramebuffer(r.x,r.y,r.z,r.w,x,y,u,v,mask,gl.NEAREST);
    }
  }
  return { add, pack, copy, reset() { count = 0; overflow = false; } };
}

export function installSunCache(renderer, scene, sun, getTrack) {
  const gl = renderer.getContext(), shadow = sun.shadow;
  // The two integration points below (shadowMap.render and framebuffer
  // handles) are specific to the game's pinned Three r168 WebGL2 renderer.
  if (THREE.REVISION !== '168' || !gl.blitFramebuffer) return;
  const moving = new THREE.Group();
  const projection = new THREE.Matrix4(), center = new THREE.Vector3();
  const scratch = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  let last = patchList(), next = patchList(), layout = null;
  let target = null, backup = null, disabled = false;
  const map = renderer.shadowMap, draw = map.render;
  const framebuffer = rt => renderer.properties.get(rt).__webglFramebuffer;

  function include(mesh) {
    if (!mesh.castShadow || !mesh.isMesh) return;
    const source = mesh.isInstancedMesh ? mesh : mesh.geometry;
    if (!source.boundingSphere) source.computeBoundingSphere();
    const sphere = source.boundingSphere;
    // Orthographic projection: row lengths bound the projected sphere
    // even under non-uniform parent scaling. Pad for raster rounding.
    projection.multiplyMatrices(shadow.matrix, mesh.matrixWorld);
    center.copy(sphere.center).applyMatrix4(projection);
    const e = projection.elements, w = target.width, h = target.height;
    const dx = sphere.radius * Math.hypot(e[0],e[4],e[8]);
    const dy = sphere.radius * Math.hypot(e[1],e[5],e[9]);
    next.add(Math.max(0, Math.floor((center.x-dx)*w)-2),
             Math.max(0, Math.floor((center.y-dy)*h)-2),
             Math.min(w, Math.ceil((center.x+dx)*w)+2),
             Math.min(h, Math.ceil((center.y+dy)*h)+2));
  }

  function restoreAndSave() {
    const fb = framebuffer(target);
    // Both targets use Three's identical single-sample color/depth formats.
    // Restore both bindings before returning to Three's state cache.
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, backup);
      last.copy(gl, true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, backup);
      next.copy(gl, false);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    }
    const tmp = last; last = next; next = tmp;
  }

  map.render = function(lights, world, camera) {
    if (world !== scene || !map.enabled || !map.needsUpdate || disabled)
      return draw.call(map, lights, world, camera);
    const track = getTrack();
    if (!track || track.resizing || track.servicing || lights.length !== 1 ||
        lights[0] !== sun || map.type !== THREE.PCFSoftShadowMap || !shadow.autoUpdate) {
      layout = null;
      return draw.call(map, lights, world, camera);
    }
    if (layout !== track.shadowLayout || target !== shadow.map) {
      layout = null;
      const movers = track.shadowLayout.movers.filter(root => root.visible);
      for (const root of movers) root.visible = false;
      try {
        draw.call(map, lights, track.group, camera);
      } finally {
        for (const root of movers) root.visible = true;
      }
      map.needsUpdate = true;
      target = shadow.map;
      renderer.initRenderTarget(scratch);
      backup = framebuffer(scratch);
      if (!target || !backup || !framebuffer(target) || target.samples || target.depthTexture) {
        disabled = true;
        scratch.dispose();
        return draw.call(map, lights, world, camera);
      }
      last.reset();
      layout = track.shadowLayout;
    }

    // Borrow already-updated world matrices without reparenting any objects.
    const roots = moving.children;
    for (const child of scene.children) if (child !== track.group) roots.push(child);
    for (const root of layout.movers) roots.push(root);
    next.reset();
    moving.traverseVisible(include);
    if (!next.pack()) {
      roots.length = 0;
      layout = null;
      return draw.call(map, lights, world, camera);
    }
    // Replace only the fixed sun's clear, for the duration of this single
    // shadow pass. All depth materials, tests and PCF filtering stay stock.
    const clear = renderer.clear;
    renderer.clear = function(...args) {
      if (renderer.getRenderTarget() === target) restoreAndSave();
      else clear.apply(renderer, args);
    };
    try {
      draw.call(map, lights, moving, camera);
    } finally {
      renderer.clear = clear;
      roots.length = 0;
    }
  };
}
