// Temporal Anti-Aliasing & contrast-preserving micro-sharpening,
// modeled directly on A-Wagen's steady.js (Halton 2/3 subpixel jitter,
// Catmull-Rom 5-tap history lookup, neighborhood clamping, Karis tone-compression).
import * as THREE from 'three';

const radical = (i, b) => {
  let f = 1;
  let r = 0;
  while (i) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r - 0.5;
};

const SHIFTS = Array.from({ length: 12 }, (_, i) => [radical(i + 1, 2), radical(i + 1, 3)]);

export const ROUNDS = 22;

export function createSteady(film) {
  film.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);

  const makeTarget = () =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

  let now = makeTarget();
  let old = makeTarget();
  let frameIndex = 0;
  let fresh = true;

  const before = new THREE.Matrix4();
  const seen = new THREE.Matrix4();
  const back = new THREE.Matrix4();
  const kept = [0, 0];

  const uniforms = {
    film: { value: film.texture },
    depth: { value: film.depthTexture },
    old: { value: null },
    size: { value: new THREE.Vector2(4, 4) },
    share: { value: 1.0 },
    back: { value: back },
    before: { value: before },
  };

  const quadScene = new THREE.Scene();
  const flatCam = new THREE.Camera();
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms,
      vertexShader: `
        varying vec2 at;
        void main() {
          at = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 at;
        uniform sampler2D film, old;
        uniform highp sampler2D depth;
        uniform vec2 size;
        uniform float share;
        uniform mat4 back, before;

        vec3 press(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }

        vec3 was(vec2 uv) {
          vec2 s = uv * size;
          vec2 c = floor(s - 0.5) + 0.5;
          vec2 f = s - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
          vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
          vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
          vec2 w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w = w1 + w2;
          vec2 edge = vec2(1.0) - 0.5 / size;
          vec2 a = clamp((c - 1.0) / size, vec2(0.0), edge);
          vec2 m = clamp((c + w2 / w) / size, vec2(0.0), edge);
          vec2 b = clamp((c + 2.0) / size, vec2(0.0), edge);
          vec4 r =
            vec4(texture2D(old, vec2(m.x, a.y)).rgb, 1.0) * w.x * w0.y +
            vec4(texture2D(old, vec2(a.x, m.y)).rgb, 1.0) * w0.x * w.y +
            vec4(texture2D(old, m).rgb, 1.0) * w.x * w.y +
            vec4(texture2D(old, vec2(b.x, m.y)).rgb, 1.0) * w3.x * w.y +
            vec4(texture2D(old, vec2(m.x, b.y)).rgb, 1.0) * w.x * w3.y;
          return max(r.rgb / max(r.a, 1e-4), 0.0);
        }

        void main() {
          ivec2 top = ivec2(size) - 1;
          ivec2 p = clamp(ivec2(at * size), ivec2(0), top);
          vec3 c = press(min(texelFetch(film, p, 0).rgb, vec3(60.0)));
          vec3 lo = c, hi = c;
          float d = texelFetch(depth, p, 0).r;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              ivec2 q = clamp(p + ivec2(x, y), ivec2(0), top);
              vec3 s = press(min(texelFetch(film, q, 0).rgb, vec3(60.0)));
              lo = min(lo, s);
              hi = max(hi, s);
              d = min(d, texelFetch(depth, q, 0).r);
            }
          }
          vec4 w = back * vec4(vec3(at, d) * 2.0 - 1.0, 1.0);
          vec4 o = before * vec4(w.xyz / max(w.w, 1e-5), 1.0);
          vec2 uv = o.xy / max(o.w, 1e-5) * 0.5 + 0.5;
          float k = share;
          if (o.w <= 0.0 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
            k = 1.0;
          }
          vec3 result = k > 0.999 ? c : mix(clamp(was(uv), lo, hi), c, k);
          gl_FragColor = vec4(result, 1.0);
        }
      `,
    })
  );
  quad.frustumCulled = false;
  quadScene.add(quad);

  // Contrast-preserving unsharp & Karis-decompression helpers for final composite
  const showSnippet = `
    vec3 crisp(sampler2D t, vec2 p, vec2 one) {
      vec3 c = texture2D(t, p).rgb;
      vec3 a = texture2D(t, p + vec2(one.x, 0.0)).rgb;
      vec3 b = texture2D(t, p - vec2(one.x, 0.0)).rgb;
      vec3 d = texture2D(t, p + vec2(0.0, one.y)).rgb;
      vec3 e = texture2D(t, p - vec2(0.0, one.y)).rgb;
      return clamp(
        c + (c - 0.25 * (a + b + d + e)) * 0.42,
        min(c, min(min(a, b), min(d, e))),
        max(c, max(max(a, b), max(d, e)))
      );
    }
    vec3 loosen(vec3 c) {
      return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.012);
    }
  `;

  return {
    showSnippet,
    get texture() {
      return now.texture;
    },
    reset() {
      fresh = true;
    },
    size(w, h) {
      now.setSize(w, h);
      old.setSize(w, h);
      uniforms.size.value.set(w, h);
      fresh = true;
    },
    shift(camera, jitterAmount = 1.0) {
      const e = camera.projectionMatrix.elements;
      const s = SHIFTS[frameIndex++ % SHIFTS.length];
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      kept[0] = e[8];
      kept[1] = e[9];
      if (jitterAmount > 0.01) {
        e[8] += (s[0] * 2.0 * jitterAmount) / Math.max(1, uniforms.size.value.x);
        e[9] += (s[1] * 2.0 * jitterAmount) / Math.max(1, uniforms.size.value.y);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
    },
    undo(camera) {
      const e = camera.projectionMatrix.elements;
      e[8] = kept[0];
      e[9] = kept[1];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
    mix(renderer, camera, isMoving) {
      this.undo(camera);
      back.copy(seen).invert();
      [now, old] = [old, now];
      uniforms.old.value = old.texture;
      uniforms.share.value = fresh ? 1.0 : isMoving ? 0.34 : 0.11;
      renderer.setRenderTarget(now);
      renderer.render(quadScene, flatCam);
      before.copy(seen);
      fresh = false;
    },
  };
}
