/**
 * Photorealistic Fortune Cookie Engine (1 unit = 1 cm).
 * Built on A-Wagen's rendering architecture:
 *   - Blender Cycles path-traced AO, multi-bounce GI, and stoneware soft contact shadows
 *   - True Linear HDR HalfFloat render pipeline -> AgX tone mapping
 *   - A-Wagen steady.js Temporal AA + micro-sharpening
 *   - Physical Macro Thin-Lens Optical Depth of Field (32-tap Vogel-disk bokeh + auto rack-focus)
 *   - A-Wagen glow.js 5-step warm slide-film halation veil
 *   - Subtle monochrome 35mm film grain & natural photographic colour depth
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildCrumbGeometry, seamU } from './cookieGeometry.js';
import {
  bakeAgedWalnutLacquerMaps,
  bakeAuthenticWaferMaps,
  bakeDarkStonewareMaps,
  bakeFractureCrumbMaps,
} from './textures.js';
import { RealFortuneSlip } from './paperSlip.js';
import { createSteady } from './engine/steady.js';
import { createMacroDOF } from './engine/dof.js';
import { createGlower } from './engine/glow.js';

/**
 * Generates an understated, realistic tea-room / late-night table PMREM environment
 * (soft overhead 3300K pendant, subtle rim lantern, cool night window — zero neon colors).
 */
function createRealisticRoomEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x09090b);

  // Soft overhead warm-white dining/tea-house pendant diffuser (3300K creamy white)
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe1be).multiplyScalar(2.4), side: THREE.DoubleSide })
  );
  keyPanel.position.set(-6, 12, 6);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  // Subtle rear-right warm lamp reflection card (smooth broad speculars on teacup & glaze)
  const rimLamp = new THREE.Mesh(
    new THREE.SphereGeometry(4.4, 24, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd2a8).multiplyScalar(2.4) })
  );
  rimLamp.position.set(11, 7, -12);
  envScene.add(rimLamp);

  // Faint cool night window on far left for natural warm/cool shadow depth
  const windowPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7a96bf).multiplyScalar(0.75), side: THREE.DoubleSide })
  );
  windowPanel.position.set(-16, 6, -4);
  windowPanel.lookAt(0, 0, 0);
  envScene.add(windowPanel);

  // Warm wood floor bounce
  const tableBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1e1611), side: THREE.DoubleSide })
  );
  tableBounce.rotation.x = -Math.PI / 2;
  tableBounce.position.y = -8;
  envScene.add(tableBounce);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Custom wafer shader combining procedural micro-grain PBR with Blender Cycles
 * path-traced AO + Multi-Bounce GI (from UV1 / LightUV), gentle backlit thin-edge
 * translucency, and hairline fracture crack darkening along the jagged break seam.
 */
function createAuthenticWaferMaterial(waferMaps, cyclesAO, cyclesGI) {
  const uniforms = {
    uThicknessMap: { value: waferMaps.thicknessMap },
    uCyclesAO: { value: cyclesAO },
    uCyclesGI: { value: cyclesGI },
    uBakedAOStrength: { value: 0.92 },
    uBakedGIStrength: { value: 0.85 },
    uOpenFade: { value: 1.0 }, // Fades closed-cavity GI cleanly as halves open
    uSSSStrength: { value: 0.34 },
    uKeyDir: { value: new THREE.Vector3(-0.4, 0.82, 0.41).normalize() },
    uRimDir: { value: new THREE.Vector3(0.58, 0.48, -0.65).normalize() },
    uCrackStress: { value: 0.0 },
  };

  const mat = new THREE.MeshPhysicalMaterial({
    map: waferMaps.albedoMap,
    normalMap: waferMaps.normalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap: waferMaps.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
    sheen: 0.16,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color(0xf0dfc2),
    clearcoat: 0.04,
    clearcoatRoughness: 0.62,
    envMapIntensity: 0.82,
  });

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 uv1;
        varying vec3 vCookieWorldPos;
        varying vec3 vCookieWorldNormal;
        varying vec2 vCookieUv;
        varying vec2 vLightUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cwp = modelMatrix * vec4(transformed, 1.0);
        vCookieWorldPos = cwp.xyz;
        vCookieWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vCookieUv = uv;
        vLightUv = uv1;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uThicknessMap;
        uniform sampler2D uCyclesAO;
        uniform sampler2D uCyclesGI;
        uniform float uBakedAOStrength;
        uniform float uBakedGIStrength;
        uniform float uOpenFade;
        uniform float uSSSStrength;
        uniform vec3 uKeyDir;
        uniform vec3 uRimDir;
        uniform float uCrackStress;
        varying vec3 vCookieWorldPos;
        varying vec3 vCookieWorldNormal;
        varying vec2 vCookieUv;
        varying vec2 vLightUv;

        float cookieSeamDist(vec2 uv) {
          float t = uv.y * 2.0 - 1.0;
          float u = uv.x * 2.0 - 1.0;
          float env = pow(max(0.0, 1.0 - t * t), 0.35);
          float jag = (
            sin(t * 19.7 + 0.5) * 0.021 +
            sin(t * 43.3 - 1.2) * 0.011 +
            cos(t * 81.1 + 2.1) * 0.0055
          ) * env;
          return abs(u - jag);
        }`
      )
      .replace(
        '#include <ao_fragment>',
        `#include <ao_fragment>
        // Apply true Cycles path-traced AO & multi-bounce GI lightmap
        float bakedAo = texture2D(uCyclesAO, vLightUv).r;
        // Softly relax deep closed-cavity AO slightly once broken open so interior stays natural
        float effAo = mix(1.0, mix(0.24, 1.0, pow(bakedAo, 1.15)), uBakedAOStrength * mix(0.65, 1.0, uOpenFade));
        reflectedLight.indirectDiffuse *= effAo;
        reflectedLight.indirectSpecular *= mix(1.0, effAo, 0.85);
        reflectedLight.directDiffuse *= mix(1.0, effAo, 0.38);

        // Warm path-traced multi-bounce indirect irradiance trapped inside the folded cookie pocket
        vec3 bakedGi = pow(texture2D(uCyclesGI, vLightUv).rgb, vec3(2.2));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * bakedGi * 0.42 * uBakedGIStrength * mix(0.35, 1.0, uOpenFade);
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Subtle natural egg-wafer backlight translucency along thin crisp edges (NOT neon orange)
        vec3 Vdir = normalize(cameraPosition - vCookieWorldPos);
        vec3 Ndir = normalize(vCookieWorldNormal);
        float trans = texture2D(uThicknessMap, vCookieUv).r;

        vec3 backRim = normalize(-uRimDir + Ndir * 0.42);
        float sssRim = pow(clamp(dot(Vdir, backRim), 0.0, 1.0), 3.0);
        vec3 backKey = normalize(-uKeyDir + Ndir * 0.50);
        float sssKey = pow(clamp(dot(Vdir, backKey), 0.0, 1.0), 2.5) * 0.35;
        float rimWrap = pow(1.0 - abs(dot(Ndir, Vdir)), 2.6) * 0.25;

        vec3 sssCol = vec3(0.88, 0.56, 0.26) * trans * uSSSStrength * (sssRim * 0.8 + sssKey + rimWrap);
        gl_FragColor.rgb += sssCol * 0.34;

        // Hairline stress fracture darkening along the jagged break seam right before cracking
        if (uCrackStress > 0.02) {
          float dSeam = cookieSeamDist(vCookieUv);
          float crackW = mix(0.0022, 0.014, uCrackStress);
          float crackMask = (1.0 - smoothstep(0.0, crackW, dSeam)) * uCrackStress;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.035, 0.022, 0.012), crackMask * 0.86);
        }

        #include <dithering_fragment>`
      );
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

export class FortuneScene {
  constructor(canvas, { audio, onTensionChange, onCracked, onFlipChanged, onReady }) {
    this.canvas = canvas;
    this.audio = audio;
    this.onTensionChange = onTensionChange;
    this.onCracked = onCracked;
    this.onFlipChanged = onFlipChanged;
    this.onReady = onReady;

    this.state = 'whole'; // 'whole' | 'open'
    this.tension = 0;
    this.tapStress = 0;
    this.lastMilestone = 0;
    this.revealTime = 0;
    this.assetsLoaded = false;

    // Natural resting orientation on the stoneware dish (matches Blender Cycles bake — BOTH lobes grounded!)
    this.basePitch = THREE.MathUtils.degToRad(38.0);
    this.baseYaw = THREE.MathUtils.degToRad(14.0);
    this.baseRoll = THREE.MathUtils.degToRad(1.2);
    this.cookieBaseY = 3.25;

    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.targetInspectYaw = 0;
    this.targetInspectPitch = 0;
    this.pointerTiltX = 0;
    this.pointerTiltY = 0;

    // Optical rack-focus state (cm)
    this.currentFocusDist = 23.0;
    this.targetFocusDist = 23.0;

    // Pointer gesture state
    this.activePointers = new Map();
    this.dragMode = null;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragMoved = 0;
    this.pinchStartDist = 0;
    this.pullStartTension = 0;

    // Fractured halves rigid-body physics
    this.leftPos = new THREE.Vector3();
    this.rightPos = new THREE.Vector3();
    this.leftVel = new THREE.Vector3();
    this.rightVel = new THREE.Vector3();
    this.leftRot = new THREE.Euler();
    this.rightRot = new THREE.Euler();
    this.leftAngVel = new THREE.Vector3();
    this.rightAngVel = new THREE.Vector3();

    this.settings = {};
    this.raycaster = new THREE.Raycaster();
    this.isMoving = true;

    this.initRendererAndPipeline();
    this.initLights();
    this.initPaperAndCrumbs();
    this.bindEvents();

    this.loadAssets().then(() => {
      this.assetsLoaded = true;
      this.onReady?.();
    });

    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    this.rafId = requestAnimationFrame(this.animate);
  }

  initRendererAndPipeline() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false, // Handled cleanly by A-Wagen steady.js TAA + HDR pipeline
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090807);
    this.scene.fog = new THREE.FogExp2(0x090807, 0.011);

    // Real 65mm macro lens perspective (1 unit = 1 cm)
    this.camera = new THREE.PerspectiveCamera(32, 1, 1.2, 160);
    this.scene.environment = createRealisticRoomEnv(this.renderer);

    // A-Wagen Linear HDR HalfFloat Film Target -> Steady TAA -> Optical Macro DOF -> Warm Film Halation -> AgX Sheet
    this.film = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.steady = createSteady(this.film);
    this.dof = createMacroDOF();
    this.glow = createGlower();

    this.sheetScene = new THREE.Scene();
    this.flatCam = new THREE.Camera();
    this.sheetMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tFilm: { value: null },
        tVeil: { value: null },
        uVeilGain: { value: 0.28 },
        uColourDepth: { value: 1.12 },
        uGrain: { value: 0.022 },
        uTime: { value: 0 },
        uSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: `
        varying vec2 at;
        void main() {
          at = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 at;
        uniform sampler2D tFilm;
        uniform sampler2D tVeil;
        uniform float uVeilGain;
        uniform float uColourDepth;
        uniform float uGrain;
        uniform float uTime;
        uniform vec2 uSize;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec3 c = min(texture2D(tFilm, at).rgb, vec3(48.0));
          // Subtle warm slide-film halation veil (A-Wagen glow.js)
          c += texture2D(tVeil, at).rgb * uVeilGain;

          // A-Wagen photographic colour depth restoration before AgX tone mapping
          float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = max(mix(vec3(g), c, mix(uColourDepth, 1.0, smoothstep(1.4, 5.5, g))), vec3(0.0));

          // Natural physical cos^4 optical lens vignetting (gentle, never a harsh black ring)
          vec2 p = (at - 0.5) * vec2(uSize.x / max(1.0, uSize.y), 1.0);
          float vig = 1.0 - smoothstep(0.32, 1.18, dot(p, p)) * 0.32;
          c *= vig;

          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>

          // Ultra-fine organic 35mm monochrome grain (breaks up dark wood/stoneware banding)
          float n = hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 193.0) - 0.5;
          gl_FragColor.rgb = clamp(gl_FragColor.rgb + n * uGrain, 0.0, 1.0);
        }
      `,
    });
    const sheetQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sheetMat);
    sheetQuad.frustumCulled = false;
    this.sheetScene.add(sheetQuad);

    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    const pw = Math.max(4, Math.round(w * dpr));
    const ph = Math.max(4, Math.round(h * dpr));
    this.film.setSize(pw, ph);
    this.steady.size(pw, ph);
    this.dof.size(pw, ph);
    this.glow.size(pw, ph);
    this.sheetMat.uniforms.uSize.value.set(pw, ph);

    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;

    // Exact macro framing so the 8cm cookie + 15cm dish sit naturally on BOTH portrait phones and desktop
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const hHalfTan = Math.tan(vFovRad * 0.5) * aspect;
    // Ensure at least ~11.5 cm horizontal view width across the dish at cookie plane
    const distNeeded = 5.6 / Math.max(0.14, hHalfTan);
    const dist = Math.max(20.5, Math.min(28.5, distNeeded));
    const elev = aspect < 0.72 ? 12.2 : 10.6;

    this.camera.position.set(2.2, elev, dist);
    this.camera.lookAt(0.0, 2.25, -0.4);
    this.camera.updateProjectionMatrix();
    this.steady.reset();
  }

  initLights() {
    // Realistic dim night tea-house ambient (cool night sky vs warm dark wood floor)
    this.hemiLight = new THREE.HemisphereLight(0x8899b5, 0x2a1d14, 0.42);
    this.scene.add(this.hemiLight);

    // Overhead soft warm-white 3300K pendant lamp (matches Blender Cycles KeyLantern!)
    this.keyLight = new THREE.SpotLight(0xffe1bd, 2.55, 95, Math.PI * 0.40, 0.72, 0.85);
    this.keyLight.position.set(-10.0, 22.0, 11.0);
    this.keyLight.target.position.set(0, 2.0, 0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 8;
    this.keyLight.shadow.camera.far = 48;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.06;
    this.keyLight.shadow.radius = 4.5;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Rear-right warm grazing rim lantern (kisses wafer edge, teacup glaze & chopstick sheen!)
    this.rimLight = new THREE.PointLight(0xffcda0, 2.6, 75, 0.85);
    this.rimLight.position.set(12.0, 11.5, -13.0);
    this.scene.add(this.rimLight);

    // Subtle background teacup & walnut table grazing accent (gives deep blurred tea-house depth!)
    this.backAccent = new THREE.PointLight(0xffd6ad, 1.45, 45, 1.1);
    this.backAccent.position.set(-10.5, 9.5, -14.5);
    this.scene.add(this.backAccent);

    // Subtle cool night-window bounce from far left (creates true photographic depth)
    this.coolFill = new THREE.DirectionalLight(0x9ab4de, 0.48);
    this.coolFill.position.set(-22.0, 12.0, -6.0);
    this.scene.add(this.coolFill);

    // Gentle front fill strictly to keep the macro-held fortune paper strip cleanly legible
    this.paperFill = new THREE.PointLight(0xfff1dc, 0.72, 42, 1.1);
    this.paperFill.position.set(-2.5, 11.5, 16.0);
    this.scene.add(this.paperFill);
  }

  initPaperAndCrumbs() {
    this.cookiePivot = new THREE.Group();
    this.cookiePivot.position.set(0, this.cookieBaseY, 0);
    this.scene.add(this.cookiePivot);

    this.cookieBody = new THREE.Group();
    this.cookiePivot.add(this.cookieBody);

    // Authentic narrow 6.5 cm x 1.52 cm fortune paper strip
    this.paperSlip = new RealFortuneSlip();
    this.scene.add(this.paperSlip.group);

    // Irregular 3D crispy wafer shards (1 unit = 1 cm)
    this.crumbTextures = bakeFractureCrumbMaps(256);
    this.maxCrumbs = 96;
    const crumbGeom = buildCrumbGeometry(11);
    const crumbMat = new THREE.MeshStandardMaterial({
      color: 0xd9bb8b,
      normalMap: this.crumbTextures.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.90,
      metalness: 0.0,
    });
    this.crumbMesh = new THREE.InstancedMesh(crumbGeom, crumbMat, this.maxCrumbs);
    this.crumbMesh.castShadow = true;
    this.crumbMesh.receiveShadow = true;
    this.crumbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.crumbMesh);

    this.crumbs = [];
    this.dummy = new THREE.Object3D();
    for (let i = 0; i < this.maxCrumbs; i++) {
      this.crumbs.push({
        active: false,
        settled: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: 0.14,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.crumbMesh.instanceMatrix.needsUpdate = true;
  }

  async loadAssets() {
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    const loadTex = (url, isSRGB = false) =>
      new Promise((resolve, reject) => {
        texLoader.load(
          url,
          (t) => {
            t.flipY = false; // glTF UV convention!
            t.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = 8;
            resolve(t);
          },
          undefined,
          reject
        );
      });

    const base = import.meta.env.BASE_URL || './';
    const [leftGLB, rightGLB, stageGLB, cyclesAO, cyclesGI, dishShadow] = await Promise.all([
      gltfLoader.loadAsync(`${base}assets/cookie_left.glb`),
      gltfLoader.loadAsync(`${base}assets/cookie_right.glb`),
      gltfLoader.loadAsync(`${base}assets/stage.glb`),
      loadTex(`${base}assets/cookie_ao.jpg`, false),
      loadTex(`${base}assets/cookie_gi.jpg`, false),
      loadTex(`${base}assets/dish_shadow.jpg`, false),
    ]);

    // 1) Bake procedural high-res tactile wafer, stoneware, and aged walnut textures
    this.waferMaps = bakeAuthenticWaferMaps(768);
    // Align procedural textures to glTF UV flipY=false
    for (const t of [this.waferMaps.albedoMap, this.waferMaps.normalMap, this.waferMaps.roughnessMap, this.waferMaps.thicknessMap]) {
      t.flipY = false;
      t.needsUpdate = true;
    }

    this.waferMaterial = createAuthenticWaferMaterial(this.waferMaps, cyclesAO, cyclesGI);
    this.fractureMaterial = new THREE.MeshStandardMaterial({
      map: this.crumbTextures.albedoMap,
      normalMap: this.crumbTextures.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });

    const extractCookieMesh = (glb) => {
      let mesh = null;
      glb.scene.traverse((child) => {
        if (child.isMesh && !mesh) mesh = child;
      });
      // Assign [WaferSkin, FracturedCrossSection] across the two GLB material groups
      if (mesh.geometry.groups && mesh.geometry.groups.length >= 2) {
        mesh.material = [this.waferMaterial, this.fractureMaterial];
      } else {
        mesh.material = this.waferMaterial;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // GLTF splits multi-material meshes into sibling primitives inside a parent Group!
    const buildHalfGroup = (glb) => {
      const grp = new THREE.Group();
      const meshes = [];
      glb.scene.traverse((child) => {
        if (child.isMesh) meshes.push(child);
      });
      // Largest primitive = wafer skin (slot 0); smaller primitive = jagged fracture edge (slot 1)
      meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count);
      meshes.forEach((m, idx) => {
        m.material = idx === 0 ? this.waferMaterial : this.fractureMaterial;
        m.castShadow = true;
        m.receiveShadow = true;
        grp.add(m);
      });
      return grp;
    };

    this.leftHalf = buildHalfGroup(leftGLB);
    this.rightHalf = buildHalfGroup(rightGLB);
    this.cookieBody.add(this.leftHalf);
    this.cookieBody.add(this.rightHalf);

    // Exact resting contact calculation: nestle both bottom lobes solidly onto the concave stoneware basin
    this.cookieBody.rotation.set(this.basePitch, this.baseYaw, this.baseRoll);
    this.cookieBody.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.cookieBody);
    this.cookieBaseY = 0.50 - box.min.y;
    this.cookiePivot.position.set(0, this.cookieBaseY, 0);

    // 2) Materialize the grounded physical stage (dark matte stoneware dish, aged walnut table,
    //    out-of-focus background stoneware teacup, dark tea liquid, dark rosewood chopsticks!)
    const stonewareMaps = bakeDarkStonewareMaps(512);
    const tableMaps = bakeAgedWalnutLacquerMaps(512);

    this.dishShadowUniform = { value: 1.0 };
    const dishMat = new THREE.MeshPhysicalMaterial({
      map: stonewareMaps.albedoMap,
      normalMap: stonewareMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: stonewareMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.06,
      clearcoat: 0.16,
      clearcoatRoughness: 0.48,
      envMapIntensity: 0.78,
    });
    // Inject true Cycles-baked soft shadow + warm golden cookie bounce directly onto the stoneware dish!
    dishMat.onBeforeCompile = (shader) => {
      shader.uniforms.uDishShadow = { value: dishShadow };
      shader.uniforms.uDishShadowFade = this.dishShadowUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uDishShadow;
          uniform float uDishShadowFade;`
        )
        .replace(
          '#include <ao_fragment>',
          `#include <ao_fragment>
          vec3 bakedDish = pow(texture2D(uDishShadow, vMapUv).rgb, vec3(2.2));
          // Grounded Cycles contact shadow right under both cookie lobes (deepens contact occlusion!)
          vec3 dishMod = mix(vec3(1.0), clamp(pow(bakedDish, vec3(1.45)) * 1.18, vec3(0.03), vec3(1.16)), uDishShadowFade);
          reflectedLight.indirectDiffuse *= dishMod;
          reflectedLight.directDiffuse *= mix(vec3(1.0), dishMod, 0.85);
          `
        );
    };

    const cupMat = new THREE.MeshPhysicalMaterial({
      map: stonewareMaps.albedoMap,
      normalMap: stonewareMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: stonewareMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.06,
      clearcoat: 0.25,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.95,
    });

    this.tableMaterial = new THREE.MeshPhysicalMaterial({
      map: tableMaps.albedoMap,
      normalMap: tableMaps.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: tableMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
      clearcoat: 0.58,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.88,
    });

    const teaMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e0d04,
      roughness: 0.14,
      metalness: 0.0,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.9,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x2a180f,
      normalMap: tableMaps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.44,
      metalness: 0.0,
      envMapIntensity: 0.82,
    });

    stageGLB.scene.traverse((child) => {
      if (!child.isMesh) return;
      const n = (child.name || '').toLowerCase();
      child.receiveShadow = true;
      if (n.includes('dish')) {
        child.material = dishMat;
        child.castShadow = true;
      } else if (n.includes('table')) {
        child.material = this.tableMaterial;
      } else if (n.includes('tea')) {
        child.material = teaMat;
      } else if (n.includes('chopstick_')) {
        child.material = woodMat;
        child.castShadow = true;
      } else {
        child.material = cupMat;
        child.castShadow = true;
      }
    });

    this.scene.add(stageGLB.scene);

    // Apply current settings now that materials exist
    if (Object.keys(this.settings).length) {
      this.applySettings(this.settings);
    }
    this.steady.reset();
  }

  applySettings(s) {
    this.settings = { ...s };

    this.renderer.toneMappingExposure = s.exposure;

    // Color temperature (0 = neutral daylight white, 0.62 = realistic 3300K warm table lamp, 1.2 = deep candle)
    const w = s.warmth;
    this.keyLight.color.setRGB(1.0, 0.96 - w * 0.14, 0.92 - w * 0.36);
    this.rimLight.color.setRGB(1.0, 0.92 - w * 0.18, 0.82 - w * 0.44);
    this.keyLight.intensity = 2.4 * s.keyLight;
    this.rimLight.intensity = 1.9 * s.rimLight;

    // Post-process uniforms
    this.sheetMat.uniforms.uVeilGain.value = s.halation;
    this.sheetMat.uniforms.uColourDepth.value = s.colourDepth;
    this.sheetMat.uniforms.uGrain.value = s.filmGrain;

    // Wafer & table materials
    if (this.waferMaterial) {
      this.waferMaterial.normalScale.set(s.bumpDepth, s.bumpDepth);
      this.waferMaterial.roughness = s.waferRoughness;
      const u = this.waferMaterial.userData.uniforms;
      u.uBakedAOStrength.value = s.bakedAO;
      u.uBakedGIStrength.value = s.bakedGI;
      u.uSSSStrength.value = s.waferSSS;
    }
    if (this.tableMaterial) {
      this.tableMaterial.clearcoat = Math.min(1.0, s.tableGloss * 0.72);
      this.tableMaterial.clearcoatRoughness = Math.max(0.08, 0.44 - s.tableGloss * 0.24);
    }

    this.audio.configure(s);
    this.steady.reset();
  }

  loadFortune(fortune, luckyNumbers) {
    this.paperSlip.setFortune(fortune, luckyNumbers);
  }

  toggleFlipPaper() {
    if (this.state !== 'open') return false;
    const flipped = this.paperSlip.toggleFlip();
    this.audio.playPaperFlip();
    this.onFlipChanged?.(flipped);
    return flipped;
  }

  spawnCrumbs(count, { burst = true } = {}) {
    let spawned = 0;
    const origin = new THREE.Vector3();
    this.cookiePivot.getWorldPosition(origin);

    for (let i = 0; i < this.maxCrumbs && spawned < count; i++) {
      const c = this.crumbs[i];
      if (burst || !c.active) {
        c.active = true;
        c.settled = false;

        const t = (Math.random() * 2 - 1) * 0.85;
        const sx = seamU(t) * 2.5;
        c.pos.set(
          origin.x + sx + (Math.random() - 0.5) * 0.65,
          origin.y + (Math.random() - 0.2) * 1.8,
          origin.z + (Math.random() - 0.5) * 1.4
        );

        const speed = burst ? 4.2 + Math.random() * 8.5 : 1.4 + Math.random() * 2.8;
        const ang = Math.random() * Math.PI * 2;
        c.vel.set(
          Math.cos(ang) * speed * (burst ? 1.1 : 0.55),
          burst ? 3.5 + Math.random() * 7.2 : 0.8 + Math.random() * 2.0,
          Math.sin(ang) * speed * 0.85
        );
        c.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        c.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
        c.scale = burst
          ? Math.random() < 0.3
            ? 0.21 + Math.random() * 0.19
            : 0.08 + Math.random() * 0.11
          : 0.06 + Math.random() * 0.08;
        spawned++;
      }
    }
  }

  clearCrumbs() {
    for (let i = 0; i < this.maxCrumbs; i++) {
      this.crumbs[i].active = false;
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.crumbMesh.instanceMatrix.needsUpdate = true;
  }

  triggerCrack() {
    if (this.state !== 'whole' || !this.assetsLoaded) return;
    this.state = 'open';
    this.tension = 1;
    this.tapStress = 1;
    this.revealTime = 0;
    this.onTensionChange?.(1, true);

    this.audio.playCrackSnap();
    setTimeout(() => {
      if (this.state === 'open') this.audio.playPaperReveal();
    }, 170);

    // Realistic crisp break impulse (cm/s) settling both jagged halves onto the stoneware dish
    this.leftPos.set(-0.28, 0.15, 0);
    this.rightPos.set(0.28, 0.15, 0);
    this.leftRot.set(0, 0, 0.14);
    this.rightRot.set(0, 0, -0.14);

    this.leftVel.set(-6.8 - Math.random() * 1.2, 4.4, -0.8);
    this.rightVel.set(6.8 + Math.random() * 1.2, 4.8, -0.6);

    this.leftAngVel.set(0.45, -1.3, 1.85);
    this.rightAngVel.set(0.4, 1.25, -1.8);

    const n = Math.min(this.maxCrumbs, Math.round(this.settings.crumbCount || 52));
    this.spawnCrumbs(n, { burst: true });
    this.onCracked?.();
  }

  resetCookie(fortune, luckyNumbers) {
    this.state = 'whole';
    this.tension = 0;
    this.tapStress = 0;
    this.lastMilestone = 0;
    this.revealTime = 0;

    this.leftPos.set(0, 0, 0);
    this.rightPos.set(0, 0, 0);
    this.leftRot.set(0, 0, 0);
    this.rightRot.set(0, 0, 0);
    if (this.leftHalf) {
      this.leftHalf.position.set(0, 0, 0);
      this.leftHalf.rotation.set(0, 0, 0);
      this.rightHalf.position.set(0, 0, 0);
      this.rightHalf.rotation.set(0, 0, 0);
    }

    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.targetInspectYaw = 0;
    this.targetInspectPitch = 0;

    if (this.dishShadowUniform) this.dishShadowUniform.value = 1.0;
    if (this.waferMaterial?.userData?.uniforms) {
      this.waferMaterial.userData.uniforms.uCrackStress.value = 0;
      this.waferMaterial.userData.uniforms.uOpenFade.value = 1.0;
    }

    this.clearCrumbs();
    this.loadFortune(fortune, luckyNumbers);
    this.onTensionChange?.(0, false);
    this.audio.playFreshCookie();
    this.steady.reset();
  }

  bindEvents() {
    const el = this.canvas;

    const getPinchDist = () => {
      const pts = [...this.activePointers.values()];
      if (pts.length < 2) return 0;
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const onPointerDown = (e) => {
      if (e.target !== el) return;
      this.audio.unlock();
      el.setPointerCapture(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startState: this.state });
      el.classList.add('dragging');

      if (this.activePointers.size === 1) {
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.dragMoved = 0;
        this.dragMode = null;
        this.pullStartTension = this.tension;
      } else if (this.activePointers.size === 2 && this.state === 'whole') {
        this.dragMode = 'pinch';
        this.pinchStartDist = getPinchDist();
        this.pullStartTension = this.tension;
      }
    };

    const onPointerMove = (e) => {
      this.pointerTiltX = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointerTiltY = (e.clientY / window.innerHeight) * 2 - 1;

      const prev = this.activePointers.get(e.pointerId);
      if (!prev) return;
      const stepX = e.clientX - prev.x;
      const stepY = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;

      const totalDx = e.clientX - this.dragStartX;
      const totalDy = e.clientY - this.dragStartY;
      this.dragMoved = Math.max(this.dragMoved, Math.hypot(totalDx, totalDy));

      if (this.state !== 'whole') return;

      if (this.activePointers.size >= 2) {
        const dist = getPinchDist();
        const delta = Math.max(0, dist - this.pinchStartDist);
        const resistance = (this.settings.crackTension || 1.0) * 135;
        this.applyTension(Math.min(1.05, this.pullStartTension + delta / resistance));
        return;
      }

      if (!this.dragMode && this.dragMoved > 10) {
        this.dragMode = Math.abs(totalDx) >= Math.abs(totalDy) * 0.72 ? 'pull' : 'orbit';
      }

      if (this.dragMode === 'pull') {
        const pullPx = Math.abs(totalDx);
        const thresholdPx = Math.min(window.innerWidth * 0.36, 175) * (this.settings.crackTension || 1.0);
        this.applyTension(Math.min(1.05, Math.max(this.tapStress, this.pullStartTension + pullPx / thresholdPx)));
        this.targetInspectYaw += stepX * 0.002;
      } else if (this.dragMode === 'orbit') {
        this.targetInspectYaw += stepX * 0.0085;
        this.targetInspectPitch = Math.max(-0.55, Math.min(0.55, this.targetInspectPitch + stepY * 0.0075));
      }
    };

    const onPointerUp = (e) => {
      // Critical: ignore pointerups from UI buttons (Flip, Copy, Another, Settings, 108)
      const ptr = this.activePointers.get(e.pointerId);
      if (!ptr) return;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        el.classList.remove('dragging');
        if (this.dragMoved < 11) {
          if (ptr.startState === 'whole' && this.state === 'whole') {
            const step = 0.36 / Math.max(0.6, this.settings.crackTension || 1.0);
            this.tapStress = Math.min(1.05, this.tapStress + step);
            this.applyTension(this.tapStress, { isTap: true });
          } else if (ptr.startState === 'open' && this.state === 'open' && this.revealTime > 0.75) {
            // Only flip when deliberately tapping the already-revealed English paper slip!
            this.toggleFlipPaper();
          }
        }
        this.dragMode = null;
      }
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', () => this.resize());
  }

  applyTension(nextT, { isTap = false } = {}) {
    this.tension = Math.max(0, Math.min(1.05, nextT));
    const milestones = [0.26, 0.56, 0.82];
    let hit = 0;
    for (let i = 0; i < milestones.length; i++) {
      if (this.tension >= milestones[i]) hit = i + 1;
    }
    if (hit > this.lastMilestone || (isTap && this.tension < 1.0)) {
      this.lastMilestone = Math.max(this.lastMilestone, hit);
      this.audio.playCreak(this.tension);
      this.spawnCrumbs(isTap ? 4 : 2, { burst: false });
    }
    this.onTensionChange?.(Math.min(1, this.tension), false);
    if (this.tension >= 0.99) this.triggerCrack();
  }

  updateCrumbs(dt) {
    let any = false;
    for (let i = 0; i < this.maxCrumbs; i++) {
      const c = this.crumbs[i];
      if (!c.active) continue;
      any = true;
      if (!c.settled) {
        c.vel.y -= 34.0 * dt; // cm/s^2 scaled for gratifying tactile drop
        c.pos.addScaledVector(c.vel, dt);
        c.rot.x += c.angVel.x * dt;
        c.rot.y += c.angVel.y * dt;
        c.rot.z += c.angVel.z * dt;

        const radial = Math.hypot(c.pos.x, c.pos.z);
        const floorY = radial < 7.1 ? 0.55 + Math.pow(radial / 7.4, 2.2) * 0.95 : 0.04;

        if (c.pos.y < floorY + c.scale * 0.45) {
          c.pos.y = floorY + c.scale * 0.45;
          if (Math.abs(c.vel.y) > 1.8) {
            c.vel.y = -c.vel.y * 0.28;
            c.vel.x *= 0.58;
            c.vel.z *= 0.58;
            c.angVel.multiplyScalar(0.5);
          } else {
            c.vel.set(0, 0, 0);
            c.angVel.set(0, 0, 0);
            c.settled = true;
          }
        }
      }
      this.dummy.position.copy(c.pos);
      this.dummy.rotation.copy(c.rot);
      this.dummy.scale.setScalar(c.scale);
      this.dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.crumbMesh.instanceMatrix.needsUpdate = true;
  }

  animate() {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;
    this.sheetMat.uniforms.uTime.value = elapsed;

    if (!this.assetsLoaded) return;

    // Very subtle natural warm table lamp breathing
    const lampBreath = 1.0 + Math.sin(elapsed * 2.1) * 0.012;
    this.keyLight.intensity = 2.4 * (this.settings.keyLight ?? 1.0) * lampBreath;

    let movingNow = false;

    if (this.state === 'whole') {
      const pulling = this.dragMode === 'pull' || this.dragMode === 'pinch';
      if (!pulling) {
        this.tapStress = Math.max(0, this.tapStress - dt * 0.06);
        const prevT = this.tension;
        this.tension += (this.tapStress - this.tension) * Math.min(1, dt * 8.0);
        if (Math.abs(this.tension - prevT) > 0.001) movingNow = true;
        if (this.tension < 0.12) this.lastMilestone = 0;
        this.onTensionChange?.(this.tension, false);
      } else {
        movingNow = true;
      }

      // Gently spring back inspect yaw/pitch toward natural resting pose when released
      if (this.dragMode !== 'orbit') {
        this.targetInspectYaw *= Math.pow(0.45, dt);
        this.targetInspectPitch *= Math.pow(0.45, dt);
      }
      const dYaw = this.targetInspectYaw - this.inspectYaw;
      const dPitch = this.targetInspectPitch - this.inspectPitch;
      if (Math.abs(dYaw) + Math.abs(dPitch) > 0.002) movingNow = true;
      this.inspectYaw += dYaw * Math.min(1, dt * 7);
      this.inspectPitch += dPitch * Math.min(1, dt * 7);

      // Subtle pre-crack elastic micro-shiver & lift off the dish as user pulls
      const tremble = this.tension > 0.32 ? (this.tension - 0.32) * 0.11 : 0;
      const jx = (Math.random() - 0.5) * tremble;
      const jy = (Math.random() - 0.5) * tremble;
      if (tremble > 0) movingNow = true;

      this.cookiePivot.position.set(jx, this.cookieBaseY + this.tension * 0.85 + jy, 0);
      this.cookieBody.rotation.set(
        this.basePitch + this.inspectPitch + this.pointerTiltY * 0.035,
        this.baseYaw + this.inspectYaw + this.pointerTiltX * 0.055,
        this.baseRoll
      );

      // Elastic outward flex of the left and right halves right before fracture
      const bend = Math.pow(this.tension, 1.35);
      this.leftHalf.position.set(-bend * 0.28, bend * 0.06, 0);
      this.rightHalf.position.set(bend * 0.28, bend * 0.06, 0);
      this.leftHalf.rotation.set(0, bend * 0.08, bend * 0.15);
      this.rightHalf.rotation.set(0, -bend * 0.08, -bend * 0.15);

      this.waferMaterial.userData.uniforms.uCrackStress.value = this.tension;
      this.waferMaterial.userData.uniforms.uOpenFade.value = 1.0 - this.tension * 0.25;
      if (this.dishShadowUniform) {
        this.dishShadowUniform.value = 1.0 - this.tension * 0.4;
      }

      // Authentic tiny white paper corner tucked inside the closed cookie's dark folded pocket!
      this.cookieBody.updateMatrixWorld(true);
      const cookieQuat = new THREE.Quaternion();
      this.cookieBody.getWorldQuaternion(cookieQuat);
      this.paperSlip.updateTuckedInside(this.cookiePivot.position, cookieQuat, this.tension, elapsed);

      // Auto-focus right onto the front surface of the fortune cookie!
      const cookieDist = this.camera.position.distanceTo(this.cookiePivot.position);
      this.targetFocusDist = cookieDist - 1.3;
    } else if (this.state === 'open') {
      const prevReveal = this.revealTime;
      this.revealTime = Math.min(1, this.revealTime + dt * 0.96);
      if (this.revealTime < 0.999 || prevReveal < 0.999) movingNow = true;

      // Gently settle cookie body orientation & dish shadow fade
      this.cookieBody.rotation.x += (THREE.MathUtils.degToRad(26) - this.cookieBody.rotation.x) * Math.min(1, dt * 4);
      this.cookieBody.rotation.y += (THREE.MathUtils.degToRad(8) - this.cookieBody.rotation.y) * Math.min(1, dt * 4);
      this.cookiePivot.position.y += (this.cookieBaseY - 0.15 - this.cookiePivot.position.y) * Math.min(1, dt * 4);

      if (this.dishShadowUniform) {
        this.dishShadowUniform.value = Math.max(0.18, this.dishShadowUniform.value - dt * 1.4);
      }
      this.waferMaterial.userData.uniforms.uOpenFade.value = Math.max(
        0.0,
        this.waferMaterial.userData.uniforms.uOpenFade.value - dt * 1.8
      );

      // Physics settle for Left and Right fractured halves resting artfully on the dark stoneware dish
      const settleFloor = -0.65;
      for (const side of ['left', 'right']) {
        const pos = side === 'left' ? this.leftPos : this.rightPos;
        const vel = side === 'left' ? this.leftVel : this.rightVel;
        const rot = side === 'left' ? this.leftRot : this.rightRot;
        const ang = side === 'left' ? this.leftAngVel : this.rightAngVel;
        const mesh = side === 'left' ? this.leftHalf : this.rightHalf;

        vel.y -= 28.0 * dt;
        vel.x *= Math.pow(0.22, dt);
        vel.z *= Math.pow(0.28, dt);
        pos.addScaledVector(vel, dt);

        if (pos.y < settleFloor) {
          pos.y = settleFloor;
          if (Math.abs(vel.y) > 1.2) {
            vel.y = -vel.y * 0.24;
          } else {
            vel.y = 0;
          }
          ang.multiplyScalar(Math.pow(0.08, dt));
        }

        const limitX = 3.85;
        if (side === 'left' && pos.x < -limitX) {
          pos.x = -limitX;
          vel.x *= -0.15;
        }
        if (side === 'right' && pos.x > limitX) {
          pos.x = limitX;
          vel.x *= -0.15;
        }

        rot.x += ang.x * dt;
        rot.y += ang.y * dt;
        rot.z += ang.z * dt;

        mesh.position.copy(pos);
        mesh.rotation.copy(rot);
        if (vel.lengthSq() > 0.05 || ang.lengthSq() > 0.05) movingNow = true;
      }

      // Unfold the authentic 6.5 cm narrow fortune paper strip right into macro camera focus!
      const slipDist = this.paperSlip.updateMacroReveal(
        this.revealTime,
        elapsed,
        this.camera,
        this.pointerTiltX,
        this.pointerTiltY,
        dt
      );

      // Rack-focus smoothly forward from the cookie onto the held paper strip!
      this.targetFocusDist = slipDist;
    }

    this.updateCrumbs(dt);

    // Smooth optical rack-focus lens pull
    const desiredFocus = this.settings.autoFocus === false ? (this.settings.focusDist ?? 21.8) : this.targetFocusDist;
    this.currentFocusDist += (desiredFocus - this.currentFocusDist) * Math.min(1, dt * 6.5);

    // === A-WAGEN RENDERING PIPELINE ===
    // 1) Render linear HDR scene with Halton subpixel jitter
    const useTAA = this.settings.taaEnabled !== false;
    if (useTAA) this.steady.shift(this.camera, 1.0);
    this.renderer.setRenderTarget(this.film);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    // 2) Temporal anti-aliasing accumulation
    let steadyTex = this.film.texture;
    if (useTAA) {
      this.steady.mix(this.renderer, this.camera, movingNow);
      steadyTex = this.steady.texture;
    }

    // 3) True Optical Thin-Lens Macro Bokeh Depth of Field (in linear HDR before tone mapping!)
    this.dof.render(this.renderer, steadyTex, this.film.depthTexture, this.camera, {
      focusDist: this.currentFocusDist,
      focusRange: this.state === 'open' ? 1.4 : 2.6,
      aperture: this.settings.aperture ?? 1.05,
      maxRadiusPx: this.settings.maxBlurPx ?? 15.0,
    });

    // 4) A-Wagen 5-step dual-pyramid warm slide-film halation
    this.glow.mix(this.renderer, this.dof.texture);

    // 5) Final composite -> colour depth -> AgX tone mapping -> subtle 35mm grain -> screen
    this.sheetMat.uniforms.tFilm.value = this.dof.texture;
    this.sheetMat.uniforms.tVeil.value = this.glow.texture;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.sheetScene, this.flatCam);
  }
}
