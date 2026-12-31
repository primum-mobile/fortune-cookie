/**
 * Exact Physical Replica of an Authentic Fortune Cookie Paper Strip (1 unit = 1 cm).
 *
 * Real-world physical specs (Wonton Food / Golden Gate standard):
 *   - Dimensions: 6.5 cm x 1.52 cm (narrow 4.28 : 1 strip — NOT a postcard!)
 *   - Stock: thin matte uncoated off-white offset paper (~60gsm), subtle center bake crease,
 *     faint pulp fibers, micro-uneven rotary guillotine cut edge, subtle warm backlight translucency.
 *   - Print: ZERO decorative double borders, ZERO fake red square stamps, ZERO slop.
 *     Front: utilitarian slightly-imperfect industrial rotary-press ink (authentic Wonton cobalt blue,
 *            classic faded stamp red, or carbon black) with tiny edge registration cut tick.
 *     Back:  Original Chinese/Japanese text + Pinyin/Romaji, Lucky Numbers, and tiny source ref
 *            (tap the 3D slip to flip it over in your fingers, just like a real slip!).
 */
import * as THREE from 'three';

function hash2(ix, iy, seed = 409) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawPaperBase(ctx, w, h, seed) {
  // Uncoated off-white food-grade offset paper — matte, natural, zero artificial parchment gradient
  ctx.fillStyle = '#f1eee7';
  ctx.fillRect(0, 0, w, h);

  // Extremely subtle paper pulp mottling & tiny real fiber hairs
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 3, seed) * w;
    const y = hash2(i, 7, seed) * h;
    const r = 0.6 + hash2(i, 11, seed) * 1.4;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(175, 166, 150, 0.065)' : 'rgba(255, 254, 250, 0.09)';
    ctx.fillRect(x, y, r * 2.5, r);
  }
  for (let i = 0; i < 160; i++) {
    const x = hash2(i, 19, seed + 17) * w;
    const y = hash2(i, 23, seed + 17) * h;
    const len = 5 + hash2(i, 29, seed + 17) * 16;
    const a = hash2(i, 31, seed + 17) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(155, 146, 132, 0.085)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // Faint real fold crease shading down the center (where it sat bent inside the hot folded cookie)
  const cx = w * (0.495 + (hash2(seed, 5, 99) - 0.5) * 0.03);
  const crease = ctx.createLinearGradient(cx - 18, 0, cx + 18, 0);
  crease.addColorStop(0, 'rgba(110, 100, 86, 0)');
  crease.addColorStop(0.46, 'rgba(110, 100, 86, 0.075)');
  crease.addColorStop(0.51, 'rgba(255, 255, 255, 0.16)');
  crease.addColorStop(1, 'rgba(110, 100, 86, 0)');
  ctx.fillStyle = crease;
  ctx.fillRect(cx - 18, 0, 36, h);

  // Subtle paper cut edge darkening (guillotine trim)
  ctx.strokeStyle = 'rgba(128, 118, 104, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
}

/**
 * Adds authentic tiny ink micro-imperfection (like rotary rubber-plate press ink soaking into matte paper)
 */
function softenInkGrain(ctx, w, h, seed) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 240; i++) {
    const x = hash2(i, 41, seed + 301) * w;
    const y = hash2(i, 47, seed + 301) * h;
    ctx.fillStyle = 'rgba(241, 238, 231, 0.12)';
    ctx.fillRect(x, y, 2.2, 1.4);
  }
  ctx.restore();
}

function chooseInkPalette(fortune) {
  // Real commercial fortune cookie presses predominantly use Wonton cobalt blue,
  // classic faded press red (for temple/I Ching slips), or dry carbon black.
  if (fortune.category === 'I Ching' || fortune.category === 'Temple Oracle') {
    return { ink: '#8f2c24', muted: 'rgba(143, 44, 36, 0.72)' }; // Classic muted stamp red
  }
  if (fortune.category === 'Taoism' || fortune.category === 'Chan / Zen') {
    return { ink: '#252422', muted: 'rgba(37, 36, 34, 0.68)' }; // Dry carbon ink black
  }
  return { ink: '#1e3c78', muted: 'rgba(30, 60, 120, 0.74)' }; // Authentic Wonton press blue
}

export function renderRealFortuneFront(fortune) {
  const w = 1280;
  const h = 300;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const seed = fortune.id * 37 + 13;

  drawPaperBase(ctx, w, h, seed);
  const { ink, muted } = chooseInkPalette(fortune);

  // Authentic tiny industrial rotary-cutter registration mark at extreme left & right edge
  // (Real artifact from Wonton Food / web-fed fortune paper slitting machines!)
  ctx.fillStyle = muted;
  ctx.fillRect(0, 12, 11, 22);
  ctx.fillRect(w - 11, h - 34, 11, 22);

  // Slight natural rotary-press misalignment (~1-2px offset, ~0.2 deg tilt)
  ctx.save();
  ctx.translate(w * 0.5 + (hash2(seed, 2, 71) - 0.5) * 8, h * 0.5 + (hash2(seed, 4, 71) - 0.5) * 4);
  ctx.rotate((hash2(seed, 6, 71) - 0.5) * 0.006);

  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Utilitarian real fortune typography (clean Times / narrow press serif — zero ornament)
  const maxW = w - 135;
  let fontSize = fortune.english.length > 105 ? 35 : fortune.english.length > 68 ? 41 : 47;
  ctx.font = `400 ${fontSize}px "Times New Roman", Times, Georgia, serif`;
  let lines = wrapText(ctx, fortune.english, maxW);
  if (lines.length > 3) {
    fontSize = 31;
    ctx.font = `400 ${fontSize}px "Times New Roman", Times, Georgia, serif`;
    lines = wrapText(ctx, fortune.english, maxW);
  }

  const lh = fontSize * 1.28;
  const totalH = (lines.length - 1) * lh;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, -totalH * 0.5 + idx * lh - 10);
  });

  // Quiet single-line traditional attribution at very bottom (tiny authentic press caption)
  ctx.fillStyle = muted;
  ctx.font = '400 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
  const hexTag = fortune.category === 'I Ching' ? `${fortune.ref}` : `${fortune.category} · ${fortune.ref}`;
  ctx.fillText(hexTag, 0, h * 0.5 - 32);

  ctx.restore();
  softenInkGrain(ctx, w, h, seed);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

export function renderRealFortuneBack(fortune, luckyNumbers) {
  const w = 1280;
  const h = 300;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const seed = fortune.id * 53 + 91;

  drawPaperBase(ctx, w, h, seed);
  const { ink, muted } = chooseInkPalette(fortune);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Classic real fortune-slip reverse side: Original Chinese/Japanese + Pinyin + Lucky Numbers
  ctx.fillStyle = ink;
  const cjkSize = fortune.original.length > 22 ? 32 : 40;
  ctx.font = `400 ${cjkSize}px "Songti TC", "STSong", "Noto Serif TC", "Hiragino Mincho ProN", serif`;
  ctx.fillText(fortune.original, 0, -48);

  ctx.fillStyle = muted;
  ctx.font = 'italic 400 24px "Times New Roman", Times, Georgia, serif';
  ctx.fillText(fortune.reading, 0, 8);

  // Authentic plain-text Lucky Numbers line (exactly like real Wonton Food backs!)
  ctx.fillStyle = ink;
  ctx.font = '500 23px "Helvetica Neue", Helvetica, Arial, sans-serif';
  const padded = luckyNumbers.map((n) => String(n).padStart(2, '0')).join('   ');
  ctx.fillText(`Lucky Numbers   ${padded}`, 0, 68);

  ctx.fillStyle = muted;
  ctx.font = '400 15px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText(`${fortune.source}   ·   #${String(fortune.id).padStart(3, '0')} / 108`, 0, 112);

  ctx.restore();
  softenInkGrain(ctx, w, h, seed);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution 3D physical fortune paper strip (6.5 cm x 1.52 cm) with separate
 * front & back faces (zero mirror-inverted text on back!), authentic bend crease,
 * subtle warm translucency when backlit, and smooth 180-deg flip-to-read-back gesture.
 */
export class RealFortuneSlip {
  constructor() {
    this.width = 6.5; // 65 mm real fortune slip length
    this.height = 1.52; // 15.2 mm real fortune slip width
    this.segX = 56;
    this.segY = 8;

    this.group = new THREE.Group();
    this.group.visible = false;

    // Front face & back face offset by 0.008 cm (0.08 mm real paper thickness!)
    this.frontGeom = new THREE.PlaneGeometry(this.width, this.height, this.segX, this.segY);
    this.backGeom = new THREE.PlaneGeometry(this.width, this.height, this.segX, this.segY);
    // Rotate back geometry 180 deg around Y so back text reads left-to-right properly!
    this.backGeom.rotateY(Math.PI);

    this.baseFront = new Float32Array(this.frontGeom.attributes.position.array);
    this.baseBack = new Float32Array(this.backGeom.attributes.position.array);

    const makePaperMat = () => {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.90,
        metalness: 0.0,
        side: THREE.FrontSide,
        envMapIntensity: 0.35,
      });
      // Subtle real-world 60gsm thin paper translucency & micro-fiber tooth (A-Wagen inspired!)
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          // Subtle warm diffuse paper transmission glow when held under the warm table lamp
          gl_FragColor.rgb += diffuseColor.rgb * vec3(0.085, 0.068, 0.045);
          #include <dithering_fragment>
          `
        );
      };
      return m;
    };

    this.frontMat = makePaperMat();
    this.backMat = makePaperMat();

    this.frontMesh = new THREE.Mesh(this.frontGeom, this.frontMat);
    this.backMesh = new THREE.Mesh(this.backGeom, this.backMat);
    this.frontMesh.castShadow = true;
    this.frontMesh.receiveShadow = true;
    this.backMesh.castShadow = true;
    this.backMesh.receiveShadow = true;

    this.group.add(this.frontMesh);
    this.group.add(this.backMesh);

    this.frontTex = null;
    this.backTex = null;
    this.flipped = false;
    this.flipAngle = 0;
    this.tiltX = 0;
    this.tiltY = 0;
    this.lastCreaseBend = -1;
  }

  setFortune(fortune, luckyNumbers) {
    if (this.frontTex) this.frontTex.dispose();
    if (this.backTex) this.backTex.dispose();

    this.frontTex = renderRealFortuneFront(fortune);
    this.backTex = renderRealFortuneBack(fortune, luckyNumbers);

    this.frontMat.map = this.frontTex;
    this.frontMat.needsUpdate = true;
    this.backMat.map = this.backTex;
    this.backMat.needsUpdate = true;
    this.flipped = false;
    this.flipAngle = 0;
  }

  toggleFlip() {
    this.flipped = !this.flipped;
    return this.flipped;
  }

  /**
   * Resting tiny white corner subtly peeking ~5 mm out of the closed cookie's dark folded pocket!
   * (Authentic real-world detail — you almost always see a tiny corner of white paper tucked in the slot!)
   */
  updateTuckedInside(cookiePivotPos, cookieQuat, tension, time) {
    this.group.visible = true;
    const peekOut = 0.06 + tension * 0.24;

    // Tucked inside the hollow folded cookie pocket with one small white corner barely peeking from the right lip slit
    const localOffset = new THREE.Vector3(
      0.85 - tension * 0.55,
      1.12 - tension * 0.65,
      0.08 + tension * 0.55
    );
    localOffset.applyQuaternion(cookieQuat);
    this.group.position.copy(cookiePivotPos).add(localOffset);

    this.group.quaternion.copy(cookieQuat);
    this.group.rotateZ(-0.46 + tension * 0.38 + Math.sin(time * 6.0) * tension * 0.03);
    this.group.rotateX(0.18);
    this.group.scale.setScalar(0.66 + tension * 0.14);

    this.applyFoldDeformation(peekOut, time);
  }

  /**
   * Smoothly emerges from the cracked cookie, glides into the camera's macro focal plane,
   * and uncurls while keeping a real slight center crease & delicate paper bow.
   */
  updateMacroReveal(revealT, time, camera, pointerTiltX = 0, pointerTiltY = 0, dt = 0.016) {
    this.group.visible = true;
    const t = Math.max(0, Math.min(1, revealT));
    const glide = 1.0 - Math.pow(1.0 - t, 3.2);
    const unfold = Math.max(0, Math.min(1, (t - 0.08) / 0.85));
    const smoothUnfold = 1.0 - Math.pow(1.0 - unfold, 2.7);

    // Smooth 180-deg flip animation when user taps to read Chinese + Lucky Numbers on back
    const targetFlip = this.flipped ? Math.PI : 0.0;
    this.flipAngle += (targetFlip - this.flipAngle) * Math.min(1, dt * 8.5);

    this.tiltX += (pointerTiltX - this.tiltX) * Math.min(1, dt * 7.5);
    this.tiltY += (pointerTiltY - this.tiltY) * Math.min(1, dt * 7.5);

    // Compute exact macro focus position directly in front of camera so the 6.5 cm narrow strip
    // fills ~84% of portrait screen width with generous macro bokeh around it!
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    // Compute exact macro focus distance & gentle portrait fit so BOTH left and right cut ends
    // (plus authentic rotary cutter marks) sit completely inside ~88% of viewport width!
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const hHalfTan = Math.tan(vFovRad * 0.5) * aspect;
    // Place slip comfortably in front of the broken cookie halves (~13.5..15.5 cm from lens)
    // and scale cleanly so it fills ~88% of horizontal width on narrow phones without ever clipping!
    const targetDist = 14.2;
    const viewWidthAtDist = 2.0 * targetDist * hHalfTan;
    const fitScale = Math.min(1.0, (viewWidthAtDist * 0.88) / this.width);

    const startPos = new THREE.Vector3(0.1, 2.5, 0.2);
    const endPos = camera.position
      .clone()
      .addScaledVector(camDir, targetDist)
      .addScaledVector(camUp, Math.sin(time * 1.15) * 0.045 + 0.1)
      .addScaledVector(camRight, this.tiltX * 0.1);

    this.group.position.lerpVectors(startPos, endPos, glide);
    this.group.scale.setScalar(fitScale * (0.72 + glide * 0.28));

    // Face camera cleanly, plus gentle hand-held tilt & flip rotation
    this.group.quaternion.copy(camera.quaternion);
    this.group.rotateY(this.flipAngle + this.tiltX * 0.22 + Math.cos(time * 0.65) * 0.018);
    this.group.rotateX(this.tiltY * 0.16 - 0.04 * (1 - glide) + Math.sin(time * 0.85) * 0.012);
    this.group.rotateZ(0.015 * Math.sin(time * 0.7) - 0.018 * (1 - glide));

    this.applyFoldDeformation(smoothUnfold, time);
    return targetDist;
  }

  applyFoldDeformation(unfold, time) {
    const halfW = this.width * 0.5;
    const fold = 1.0 - unfold;

    const deform = (geom, base, zOffset) => {
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const nx = bx / halfW; // -1..1
        const absX = Math.abs(nx);

        // Tight bent horseshoe fold inside cookie -> gently bowed strip with subtle real center crease!
        const bendAngle = nx * (fold * 2.25 + 0.12);
        const radius = 1.15 + unfold * 6.5;
        const xBent = Math.sin(bendAngle) * radius * (0.42 + 0.58 * unfold);
        const zBent = (Math.cos(bendAngle) - 1.0) * radius * (0.52 + 0.08 * unfold);

        const x = xBent * fold + bx * unfold;

        // Subtle permanent center crease V-ridge + delicate natural curl at the two ends + micro-flutter
        const centerCrease = -0.055 * (1.0 - Math.min(1.0, absX * 3.5)) * unfold;
        const endCurl = 0.085 * Math.pow(absX, 2.6) * unfold;
        const slightTwist = 0.024 * nx * (by / (this.height * 0.5)) * unfold;
        const breath = Math.sin(nx * 2.4 + time * 1.3) * 0.014 * unfold;

        const z = zBent * (0.28 + fold * 0.82) + centerCrease + endCurl + slightTwist + breath + zOffset;
        pos.setXYZ(i, x, by, z);
      }
      pos.needsUpdate = true;
      geom.computeVertexNormals();
    };

    deform(this.frontGeom, this.baseFront, 0.004);
    deform(this.backGeom, this.baseBack, -0.004);
  }
}
