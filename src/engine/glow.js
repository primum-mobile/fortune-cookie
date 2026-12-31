// 5-step dual-pyramid warm film halation veil, directly modeled on A-Wagen's glow.js.
// Bright specular highlights bloom subtly with warm slide-film halation tint (1.16, 0.92, 0.70).
import * as THREE from 'three';

const STEPS = 5;
const VERTEX = `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createGlower() {
  const make = () =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

  const down = Array.from({ length: STEPS }, make);
  const up = Array.from({ length: STEPS - 1 }, make);
  const flat = new THREE.Camera();
  const scene = new THREE.Scene();

  const pass = (fragmentBody, extraUniforms = {}) =>
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: VERTEX,
      fragmentShader: `varying vec2 at; uniform sampler2D film; uniform vec2 dot_;\n${fragmentBody}`,
      uniforms: {
        film: { value: null },
        dot_: { value: new THREE.Vector2(1, 1) },
        ...extraUniforms,
      },
    });

  const pick = pass(
    `
    uniform float from;
    vec3 shine(vec2 o) {
      vec3 c = texture2D(film, clamp(at + o * dot_, dot_ * 0.5, 1.0 - dot_ * 0.5)).rgb;
      c = min(c, vec3(24.0));
      float g = max(c.r, max(c.g, c.b));
      return c * smoothstep(from, from * 2.4, g);
    }
    vec4 w(vec3 c) { return vec4(c, 1.0) / (1.0 + 0.25 * max(c.r, max(c.g, c.b))); }
    void main() {
      vec4 s = w(shine(vec2(-1.0, -1.0))) + w(shine(vec2(1.0, -1.0))) +
               w(shine(vec2(-1.0, 1.0))) + w(shine(vec2(1.0, 1.0)));
      gl_FragColor = vec4(s.rgb / max(s.a, 1e-4), 1.0);
    }
  `,
    { from: { value: 1.25 } }
  );

  const less = pass(`
    void main() {
      vec3 c = texture2D(film, at).rgb * 4.0;
      for (int i = 0; i < 4; i++) {
        vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
        c += texture2D(film, clamp(at + o * dot_, vec2(0.0), vec2(1.0))).rgb;
      }
      gl_FragColor = vec4(c / 8.0, 1.0);
    }
  `);

  const more = pass(
    `
    uniform sampler2D own;
    uniform float wide;
    void main() {
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
        c += texture2D(film, clamp(at + o * dot_ * 0.5, vec2(0.0), vec2(1.0))).rgb * 2.0;
        c += texture2D(film, clamp(at + (i < 2 ? vec2(o.y, 0.0) : vec2(0.0, o.y)) * dot_, vec2(0.0), vec2(1.0))).rgb;
      }
      gl_FragColor = vec4(mix(texture2D(own, at).rgb, (c / 12.0) * vec3(1.16, 0.92, 0.70), wide), 1.0);
    }
  `,
    { own: { value: null }, wide: { value: 0.62 } }
  );

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pick);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const run = (renderer, mat, srcTex, target) => {
    mesh.material = mat;
    mat.uniforms.film.value = srcTex;
    const img = srcTex.image;
    mat.uniforms.dot_.value.set(1 / Math.max(1, img.width), 1 / Math.max(1, img.height));
    renderer.setRenderTarget(target);
    renderer.render(scene, flat);
  };

  return {
    get texture() {
      return up[0].texture;
    },
    pick,
    more,
    size(w, h) {
      let k = 4;
      for (let i = 0; i < STEPS; i++, k *= 2) {
        const x = Math.max(2, Math.round(w / k));
        const y = Math.max(2, Math.round(h / k));
        down[i].setSize(x, y);
        up[i]?.setSize(x, y);
      }
    },
    mix(renderer, hdrTex) {
      run(renderer, pick, hdrTex, down[0]);
      for (let i = 1; i < STEPS; i++) {
        run(renderer, less, down[i - 1].texture, down[i]);
      }
      for (let i = STEPS - 2; i >= 0; i--) {
        more.uniforms.own.value = down[i].texture;
        run(renderer, more, (up[i + 1] || down[i + 1]).texture, up[i]);
      }
    },
  };
}
