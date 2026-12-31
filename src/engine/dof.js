// True Optical Thin-Lens Macro Depth of Field (CoC + 32-tap Golden-Angle Vogel Disk Bokeh).
// Runs in linear HDR HalfFloat space BEFORE tone mapping so out-of-focus speculars
// bloom into authentic creamy macro bokeh discs while keeping the focused cookie / paper razor-sharp.
import * as THREE from 'three';

const VERTEX = `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createMacroDOF() {
  const cocTarget = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const outTarget = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const scene = new THREE.Scene();
  const flat = new THREE.Camera();

  // Pass 1: Decompress TAA luminance into linear HDR + compute signed physical CoC in alpha channel
  const cocMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      tColor: { value: null },
      tDepth: { value: null },
      uNear: { value: 1.0 },
      uFar: { value: 160.0 },
      uFocusDist: { value: 23.0 },
      uFocusRange: { value: 2.2 },
      uAperture: { value: 1.0 },
    },
    vertexShader: VERTEX,
    fragmentShader: `
      varying vec2 at;
      uniform sampler2D tColor;
      uniform highp sampler2D tDepth;
      uniform float uNear, uFar, uFocusDist, uFocusRange, uAperture;

      float linearDepth(float d) {
        return (uNear * uFar) / max(1e-5, uFar - d * (uFar - uNear));
      }

      vec3 loosen(vec3 c) {
        return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.012);
      }

      void main() {
        vec3 col = min(loosen(texture2D(tColor, at).rgb), vec3(48.0));
        float d = texture2D(tDepth, at).r;
        float z = d >= 0.99995 ? uFar : linearDepth(d);
        // Smooth optical dead-zone right across the focal plane for macro crispness
        float diff = z - uFocusDist;
        float signedExcess = sign(diff) * max(0.0, abs(diff) - uFocusRange * 0.25);
        float coc = clamp((signedExcess / max(z, 2.0)) * 3.4 * uAperture, -1.0, 1.0);
        gl_FragColor = vec4(col, coc);
      }
    `,
  });

  // Pass 2: 32-tap Golden-Angle Vogel Disk Physical Bokeh Gather with foreground/background leak rejection
  const bokehMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      tCoc: { value: cocTarget.texture },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uMaxRadiusPx: { value: 16.0 },
    },
    vertexShader: VERTEX,
    fragmentShader: `
      varying vec2 at;
      uniform sampler2D tCoc;
      uniform vec2 uTexel;
      uniform float uMaxRadiusPx;

      const int TAPS = 48;
      const float GOLDEN_ANGLE = 2.39996323;

      // Jimenez Interleaved Gradient Noise rotates the aperture disk per pixel so bokeh is creamy-smooth
      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        vec4 center = texture2D(tCoc, at);
        float centerCoc = center.a;
        float absCenter = abs(centerCoc);

        float maxRad = uMaxRadiusPx;
        if (maxRad < 0.25) {
          gl_FragColor = vec4(center.rgb, 1.0);
          return;
        }

        vec3 bgAcc = center.rgb * 0.001;
        float bgW = 0.001;

        vec3 fgAcc = vec3(0.0);
        float fgW = 0.0;

        float searchRad = max(absCenter, 0.20) * maxRad;
        float rot = ign(gl_FragCoord.xy) * 6.2831853;

        for (int i = 0; i < TAPS; i++) {
          float fi = float(i) + 0.5;
          float r = sqrt(fi / float(TAPS));
          float theta = fi * GOLDEN_ANGLE + rot;
          vec2 offset = vec2(cos(theta), sin(theta)) * (r * searchRad) * uTexel;
          vec4 s = texture2D(tCoc, clamp(at + offset, vec2(0.001), vec2(0.999)));

          float sampleCoc = s.a;
          float sampleRad = abs(sampleCoc) * maxRad;
          float tapDist = r * searchRad;

          float luma = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
          float highlightW = 1.0 + smoothstep(0.9, 3.8, luma) * 0.22 * abs(sampleCoc);

          if (sampleCoc < -0.02) {
            float coverage = smoothstep(tapDist - 1.35, tapDist + 1.35, sampleRad);
            float w = coverage * highlightW;
            fgAcc += s.rgb * w;
            fgW += w;
          }

          float bgCov = smoothstep(tapDist - 1.35, tapDist + 1.35, min(sampleRad, absCenter * maxRad + 0.85));
          if (sampleCoc >= centerCoc - 0.08) {
            float w = bgCov * highlightW;
            bgAcc += s.rgb * w;
            bgW += w;
          }
        }

        vec3 bgCol = bgAcc / bgW;
        // Blend sharp center cleanly when center is crisp inside the focal plane
        float sharpMix = 1.0 - smoothstep(0.02, 0.16, absCenter);
        vec3 baseCol = mix(bgCol, center.rgb, sharpMix);

        // Composite soft foreground bokeh over the base
        float fgAlpha = clamp(fgW / (float(TAPS) * 0.36), 0.0, 1.0);
        vec3 fgCol = fgW > 1e-4 ? (fgAcc / fgW) : baseCol;
        vec3 finalCol = mix(baseCol, fgCol, fgAlpha * smoothstep(0.05, 0.45, fgAlpha));

        gl_FragColor = vec4(max(finalCol, vec3(0.0)), 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cocMat);
  quad.frustumCulled = false;
  scene.add(quad);

  return {
    get texture() {
      return outTarget.texture;
    },
    size(w, h) {
      cocTarget.setSize(w, h);
      outTarget.setSize(w, h);
      bokehMat.uniforms.uTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
    },
    render(renderer, steadyColorTex, depthTex, camera, { focusDist, focusRange, aperture, maxRadiusPx }) {
      cocMat.uniforms.tColor.value = steadyColorTex;
      cocMat.uniforms.tDepth.value = depthTex;
      cocMat.uniforms.uNear.value = camera.near;
      cocMat.uniforms.uFar.value = camera.far;
      cocMat.uniforms.uFocusDist.value = focusDist;
      cocMat.uniforms.uFocusRange.value = focusRange;
      cocMat.uniforms.uAperture.value = aperture;

      quad.material = cocMat;
      renderer.setRenderTarget(cocTarget);
      renderer.render(scene, flat);

      bokehMat.uniforms.uMaxRadiusPx.value = maxRadiusPx * Math.min(window.devicePixelRatio || 1, 2) * 0.72;
      quad.material = bokehMat;
      renderer.setRenderTarget(outTarget);
      renderer.render(scene, flat);
    },
  };
}
