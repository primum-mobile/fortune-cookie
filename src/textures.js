/**
 * Photorealistic real-world material textures (calibrated for AgX tone mapping
 * under realistic 3300K tungsten table lighting — zero garish orange, zero lunar craters,
 * zero decorative stripes).
 */
import * as THREE from 'three';

function hash2(ix, iy, seed = 1337) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, y, seed = 1337) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x, y, octaves = 5, seed = 1337) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return val / norm;
}

function worley2D(x, y, seed = 701) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 99;
  let cellRand = 0.5;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const px = cx + 0.15 + 0.7 * hash2(cx, cy, seed);
      const py = cy + 0.15 + 0.7 * hash2(cx, cy, seed + 31);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f1 = d;
        cellRand = hash2(cx, cy, seed + 79);
      }
    }
  }
  return { f1, cellRand };
}

function normalFromHeight(height, size, strength, wrap = THREE.ClampToEdgeWrapping) {
  const data = new Uint8Array(size * size * 4);
  const idx = (x, y) => ((y + size) % size) * size + ((x + size) % size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = height[idx(x - 1, y - 1)];
      const t = height[idx(x, y - 1)];
      const tr = height[idx(x + 1, y - 1)];
      const l = height[idx(x - 1, y)];
      const r = height[idx(x + 1, y)];
      const bl = height[idx(x - 1, y + 1)];
      const b = height[idx(x, y + 1)];
      const br = height[idx(x + 1, y + 1)];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);

      const o = (y * size + x) * 4;
      data[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Authentic macro baked fortune-cookie wafer textures (1024x1024).
 * Real baked vanilla-egg tuile palette: pale honey-buff center fading organically
 * into crisp toasted chestnut-amber circular rim, with micro-scale shallow griddle
 * pores (0.3-0.9mm) and fine dry biscuit sugar grain.
 */
export function bakeAuthenticWaferMaps(size = 768) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const thickness = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    const dy = v * 2 - 1;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const dx = u * 2 - 1;
      const r = Math.min(1.1, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);

      // Broad uneven oven-heat browning clouds
      const ovenCloud = fbm2D(u * 4.2 + 1.3, v * 4.2 + 6.1, 4, 101);
      const batterWave = fbm2D(u * 12.0 + 3.7, v * 12.0 + 2.4, 4, 223);
      const dryGrain = fbm2D(u * 58.0, v * 58.0, 3, 389);
      const sugarMicro = valueNoise2D(u * 185.0, v * 185.0, 563);

      // Real baked-batter micro air-pinholes (tiny, shallow, sparse — true macro tuile skin!)
      const p1 = worley2D(u * 68.0, v * 68.0, 709);
      const p2 = worley2D(u * 136.0, v * 136.0, 929);

      let pore = 0;
      if (p1.cellRand > 0.62) {
        const rad = 0.12 + (p1.cellRand - 0.62) * 0.24;
        const d = p1.f1 / rad;
        if (d < 1.0) {
          pore -= Math.pow(1.0 - d * d, 1.45) * 0.16;
        }
      }
      if (p2.cellRand > 0.48) {
        const rad = 0.18 + (p2.cellRand - 0.48) * 0.18;
        const d = p2.f1 / rad;
        if (d < 1.0) {
          pore -= Math.pow(1.0 - d * d, 1.3) * 0.11;
        }
      }

      // Subtle hot-folded stretch creases right near the pinched central dowel saddle
      const distCenter = Math.hypot(dx, dy);
      const pinchZone = Math.exp(-(dx * dx * 12.0 + dy * dy * 18.0)) * smoothstep(0.04, 0.16, distCenter);
      const crease = pinchZone * (Math.sin(ang * 12.0 + ovenCloud * 3.0) * 0.085);

      // Very subtle griddle batter-spread concentric ripple
      const spreadRipple = Math.sin(r * 24.0 + ovenCloud * 5.0) * 0.022;

      const h =
        0.5 +
        (ovenCloud - 0.5) * 0.11 +
        (batterWave - 0.5) * 0.08 +
        (dryGrain - 0.5) * 0.09 +
        (sugarMicro - 0.5) * 0.055 +
        pore +
        crease +
        spreadRipple;

      const idx = py * size + px;
      height[idx] = h;

      // Authentic neutral-calibrated fortune cookie albedo (pale vanilla-biscuit -> golden tan -> toasted brown edge)
      const rimNoise = (ovenCloud - 0.5) * 0.22 + (batterWave - 0.5) * 0.07;
      const toastMid = smoothstep(0.46, 0.88, r + rimNoise);
      const toastEdge = smoothstep(0.78, 0.99, r + rimNoise * 0.75);
      const poreShade = Math.max(0, -pore) * 1.4;

      // Pale vanilla-wheat baked batter center
      let cr = 229 - ovenCloud * 16 + (batterWave - 0.5) * 14;
      let cg = 200 - ovenCloud * 19 + (batterWave - 0.5) * 13;
      let cb = 148 - ovenCloud * 18 + (batterWave - 0.5) * 11;

      // Soft warm golden-biscuit transition
      cr = cr * (1 - toastMid * 0.17) + 188 * (toastMid * 0.17);
      cg = cg * (1 - toastMid * 0.30) + 132 * (toastMid * 0.30);
      cb = cb * (1 - toastMid * 0.44) + 74 * (toastMid * 0.44);

      // Crispy caramelized toasted circular outer rim
      cr = cr * (1 - toastEdge * 0.42) + 114 * (toastEdge * 0.42);
      cg = cg * (1 - toastEdge * 0.56) + 64 * (toastEdge * 0.56);
      cb = cb * (1 - toastEdge * 0.68) + 30 * (toastEdge * 0.68);

      // Gentle pore occlusion + micro-flour grain
      const micro = (dryGrain - 0.5) * 9 + (sugarMicro - 0.5) * 7;
      cr = cr - poreShade * 34 + micro;
      cg = cg - poreShade * 32 + micro * 0.9;
      cb = cb - poreShade * 24 + micro * 0.75;

      const o = idx * 4;
      albedo[o] = Math.max(0, Math.min(255, Math.round(cr)));
      albedo[o + 1] = Math.max(0, Math.min(255, Math.round(cg)));
      albedo[o + 2] = Math.max(0, Math.min(255, Math.round(cb)));
      albedo[o + 3] = 255;

      // Dry velvety satin-matte baked wafer: center ~0.72, caramelized sugary edge ~0.50, pores ~0.88
      const rough = Math.max(
        0.42,
        Math.min(0.95, 0.74 - toastMid * 0.11 - toastEdge * 0.13 + poreShade * 0.25 + (dryGrain - 0.5) * 0.12)
      );
      const rb = Math.round(rough * 255);
      roughness[o] = rb;
      roughness[o + 1] = rb;
      roughness[o + 2] = rb;
      roughness[o + 3] = 255;

      // Thinness map for subtle physical backlight translucency along thin crisp edges
      const thin = Math.max(0.12, Math.min(1.0, 0.24 + smoothstep(0.35, 0.98, r) * 0.62 + poreShade * 0.2));
      const tb = Math.round(thin * 255);
      thickness[o] = tb;
      thickness[o + 1] = tb;
      thickness[o + 2] = tb;
      thickness[o + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.generateMipmaps = true;
  albedoMap.minFilter = THREE.LinearMipmapLinearFilter;
  albedoMap.magFilter = THREE.LinearFilter;
  albedoMap.anisotropy = 8;
  albedoMap.needsUpdate = true;

  const normalMap = normalFromHeight(height, size, 1.45);
  normalMap.anisotropy = 8;

  const roughnessMap = new THREE.DataTexture(roughness, size, size, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  const thicknessMap = new THREE.DataTexture(thickness, size, size, THREE.RGBAFormat);
  thicknessMap.colorSpace = THREE.NoColorSpace;
  thicknessMap.generateMipmaps = true;
  thicknessMap.needsUpdate = true;

  return { albedoMap, normalMap, roughnessMap, thicknessMap };
}

/**
 * Dry, crisp, flaky pale-ivory interior biscuit cross-section revealed along the 1.4mm snapped edge.
 */
export function bakeFractureCrumbMaps(size = 256) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const cell = worley2D(u * 42.0, v * 12.0, 1187);
      const grain = fbm2D(u * 70.0, v * 28.0, 4, 1303);
      const hole = smoothstep(0.08, 0.42, cell.f1);
      const crust = 1.0 - smoothstep(0.0, 0.24, Math.min(v, 1.0 - v));

      const i = py * size + px;
      height[i] = 0.22 + hole * 0.52 + (grain - 0.5) * 0.34;

      const r = 236 * (0.78 + hole * 0.22) - crust * 44 + (grain - 0.5) * 16;
      const g = 216 * (0.74 + hole * 0.26) - crust * 58 + (grain - 0.5) * 14;
      const b = 174 * (0.70 + hole * 0.30) - crust * 62 + (grain - 0.5) * 12;

      const o = i * 4;
      albedo[o] = Math.max(0, Math.min(255, Math.round(r)));
      albedo[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
      albedo[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
      albedo[o + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.generateMipmaps = true;
  albedoMap.needsUpdate = true;

  const normalMap = normalFromHeight(height, size, 2.9, THREE.RepeatWrapping);
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { albedoMap, normalMap };
}

/**
 * Hand-thrown matte dark stoneware dish & teacup clay (authentic unornamented dark ceramic — NO fake gold stripe).
 */
export function bakeDarkStonewareMaps(size = 512) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    const dy = v * 2 - 1;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const dx = u * 2 - 1;
      const r = Math.hypot(dx, dy);
      const wheel = Math.sin(r * 96.0) * 0.5 + 0.5;
      const glaze = fbm2D(u * 14.0, v * 14.0, 4, 3011);
      const clayGrain = fbm2D(u * 64.0, v * 64.0, 3, 3067);

      const i = py * size + px;
      height[i] = 0.5 + (wheel - 0.5) * 0.14 + (glaze - 0.5) * 0.22 + (clayGrain - 0.5) * 0.11;

      // Smooth natural mineral variation on matte dark iron-rich stoneware (no pixel speckles!)
      const rimWear = smoothstep(0.87, 0.99, r) * 14;
      const base = 30 + glaze * 12 + (clayGrain - 0.5) * 6 + rimWear;
      const o = i * 4;
      albedo[o] = Math.round(base);
      albedo[o + 1] = Math.round(base * 0.95);
      albedo[o + 2] = Math.round(base * 0.90);
      albedo[o + 3] = 255;

      const rv = Math.max(0.38, Math.min(0.84, 0.50 + glaze * 0.18 + (clayGrain - 0.5) * 0.08));
      const rb = Math.round(rv * 255);
      roughness[o] = rb;
      roughness[o + 1] = rb;
      roughness[o + 2] = rb;
      roughness[o + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.generateMipmaps = true;
  albedoMap.anisotropy = 8;
  albedoMap.needsUpdate = true;

  const normalMap = normalFromHeight(height, size, 0.72);

  const roughnessMap = new THREE.DataTexture(roughness, size, size, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return { albedoMap, normalMap, roughnessMap };
}

/**
 * Aged dark seasoned walnut / hand-rubbed lacquer table surface with subtle grain and fine worn scratches.
 */
export function bakeAgedWalnutLacquerMaps(size = 512) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const warp = fbm2D(u * 2.8, v * 2.8, 3, 2003);
      const grain = Math.sin((v * 22.0 + warp * 4.8) * Math.PI) * 0.5 + 0.5;
      const pores = fbm2D(u * 14.0, v * 110.0, 3, 2089);
      const wear = fbm2D(u * 6.5 + 4.1, v * 6.5 + 1.2, 3, 2141);

      const i = py * size + px;
      height[i] = 0.5 + (grain - 0.5) * 0.14 + (pores - 0.5) * 0.15;

      const t = grain * 0.55 + pores * 0.45;
      const o = i * 4;
      // Rich understated aged dark walnut-ebony (natural wood tone, never synthetic pitch black)
      albedo[o] = Math.round(24 + t * 18 + wear * 6);
      albedo[o + 1] = Math.round(17 + t * 12 + wear * 4);
      albedo[o + 2] = Math.round(14 + t * 9 + wear * 3);
      albedo[o + 3] = 255;

      const rv = Math.max(0.18, Math.min(0.48, 0.24 + pores * 0.14 + (1 - wear) * 0.08));
      const rb = Math.round(rv * 255);
      roughness[o] = rb;
      roughness[o + 1] = rb;
      roughness[o + 2] = rb;
      roughness[o + 3] = 255;
    }
  }

  const setupWrap = (tex) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = setupWrap(new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat));
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setupWrap(normalFromHeight(height, size, 0.52, THREE.RepeatWrapping));
  const roughnessMap = setupWrap(new THREE.DataTexture(roughness, size, size, THREE.RGBAFormat));
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { albedoMap, normalMap, roughnessMap };
}
