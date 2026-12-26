import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Crosshair, Globe, Pause, Play, Radar } from 'lucide-react';
import {
  EARTH_RADIUS_SCENE,
  orbitPoint,
  SCREENING_THRESHOLDS,
  type ConjunctionEvent,
  type SatelliteRecord,
  type ViewMode,
} from '../data/orbitalData';
import { createEarthTextures } from '../three/earthTextures';
import {
  buildSpacecraftModel,
  createSpacecraftSharedAssets,
  type SpacecraftHandle,
} from '../three/spacecraftFactory';

interface OrbitalViewportProps {
  satellites: SatelliteRecord[];
  visibleSatellites: SatelliteRecord[];
  activePair: ConjunctionEvent;
  viewMode: ViewMode;
  focusSat: string;
  indianOnly: boolean;
  isPlaying: boolean;
  simMinutes: number;
  epochLabel: string;
  scanBannerText: string | null;
  isScreening: boolean;
  resetSignal: number;
  onViewModeChange: (mode: ViewMode) => void;
  onFocusSatChange: (satName: string) => void;
  onTogglePlay: () => void;
  onResetCamera: () => void;
  onTickSimMinutes: (deltaMinutes: number) => void;
}

const VIEW_CAMERA_DIST: Record<ViewMode, number> = {
  LEO: 3.85,
  FULL: 6.2,
  GEO: 7.45,
};

const DEFAULT_CAM_DIR = new THREE.Vector3(0.55, 0.42, 0.72).normalize();

// Pre-allocated math helpers for zero GC inside render loop
const _posA = { x: 0, y: 0, z: 0 };
const _posB = { x: 0, y: 0, z: 0 };
const _tmpVec = new THREE.Vector3();
const _midVec = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function buildOrbitLoopGeometry(sat: SatelliteRecord, segments = 180): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 3);
  const pt = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * 180;
    orbitPoint(sat, theta, pt);
    positions[i * 3] = pt.x;
    positions[i * 3 + 1] = pt.y;
    positions[i * 3 + 2] = pt.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geo;
}

export function OrbitalViewport({
  satellites,
  visibleSatellites,
  activePair,
  viewMode,
  focusSat,
  indianOnly,
  isPlaying,
  simMinutes,
  epochLabel,
  scanBannerText,
  isScreening,
  resetSignal,
  onViewModeChange,
  onFocusSatChange,
  onTogglePlay,
  onResetCamera,
  onTickSimMinutes,
}: OrbitalViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const tcaBadgeRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Keep mutable latest props in refs so WebGL scene never tears down on state changes
  const stateRef = useRef({
    satellites,
    visibleSatellites,
    activePair,
    viewMode,
    focusSat,
    indianOnly,
    isPlaying,
    simMinutes,
  });
  stateRef.current = {
    satellites,
    visibleSatellites,
    activePair,
    viewMode,
    focusSat,
    indianOnly,
    isPlaying,
    simMinutes,
  };

  const callbacksRef = useRef({ onFocusSatChange, onTickSimMinutes });
  callbacksRef.current = { onFocusSatChange, onTickSimMinutes };

  // Camera transition target ref (cleared on arrival or user drag)
  const transitionRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    lookTarget: THREE.Vector3;
  }>({
    active: false,
    targetPos: DEFAULT_CAM_DIR.clone().multiplyScalar(VIEW_CAMERA_DIST.LEO),
    lookTarget: new THREE.Vector3(0, 0, 0),
  });

  // Trigger smooth camera zoom transition when viewMode changes
  useEffect(() => {
    const dist = VIEW_CAMERA_DIST[viewMode];
    transitionRef.current.targetPos.copy(DEFAULT_CAM_DIR).multiplyScalar(dist);
    transitionRef.current.lookTarget.set(0, 0, 0);
    transitionRef.current.active = true;
  }, [viewMode]);

  // Trigger smooth camera reset when Reset Orbit View is clicked
  useEffect(() => {
    if (resetSignal === 0) return;
    const dist = VIEW_CAMERA_DIST[stateRef.current.viewMode];
    transitionRef.current.targetPos.copy(DEFAULT_CAM_DIR).multiplyScalar(dist);
    transitionRef.current.lookTarget.set(0, 0, 0);
    transitionRef.current.active = true;
  }, [resetSignal]);

  // Mount Three.js WebGL scene once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    if (!document.createElement('canvas').getContext('webgl2')) {
      mount.textContent = 'Enable WebGL 2 for the globe. Screening results and charts remain available.';
      return;
    }
    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, mount.clientWidth || 720);
    const height = Math.max(320, mount.clientHeight || 560);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a10);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    camera.position.copy(DEFAULT_CAM_DIR).multiplyScalar(VIEW_CAMERA_DIST[stateRef.current.viewMode]);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    // Studio environment map for metallic satellite reflections & crisp ocean glint
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // Lighting rig: warm sunlight key + cool hemisphere ambient + rim fill
    const hemiLight = new THREE.HemisphereLight(0x88c0f0, 0x0b1628, 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    sunLight.position.set(-4.5, 2.6, 4.2);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(4.8, -1.6, -4.5);
    scene.add(rimLight);

    // Deep space starfield
    const starCount = 650;
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = 0.72 + Math.random() * 0.28;
      starColors[i * 3] = tint * 0.92;
      starColors[i * 3 + 1] = tint * 0.96;
      starColors[i * 3 + 2] = tint;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.09,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // Procedural world-atlas Earth group
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const earthTextures = createEarthTextures(maxAniso, isSoftwareGl);

    const earthGroup = new THREE.Group();
    earthGroup.rotation.y = -Math.PI * 0.94; // Orient South Asia / Indian Ocean prominently
    scene.add(earthGroup);

    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE, 64, 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTextures.albedo,
      roughnessMap: earthTextures.roughness,
      bumpMap: earthTextures.bump,
      bumpScale: 0.02,
      emissiveMap: earthTextures.emissive,
      emissive: new THREE.Color(0xffbe6b),
      emissiveIntensity: 0.72,
      metalness: 0.08,
      roughness: 0.92,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    earthGroup.add(earthMesh);

    // Subtle drifting cloud veil
    const cloudGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE * 1.012, 48, 48);
    const cloudMat = new THREE.MeshStandardMaterial({
      map: earthTextures.clouds,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    earthGroup.add(cloudMesh);

    // Inner atmospheric Fresnel limb glow
    const atmGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE * 1.045, 48, 48);
    const atmMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float rim = pow(max(0.0, 1.0 - max(0.0, dot(viewDir, vNormal))), 3.4);
          gl_FragColor = vec4(glowColor, rim * 0.65);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmMesh = new THREE.Mesh(atmGeo, atmMat);
    scene.add(atmMesh);

    // Outer soft blue halo shell (backface Fresnel)
    const outerAtmGeo = new THREE.SphereGeometry(EARTH_RADIUS_SCENE * 1.15, 48, 48);
    const outerAtmMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0x7bd0ff) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float intensity = pow(max(0.0, 0.58 - dot(normalize(vViewPos), vNormal)), 3.2);
          gl_FragColor = vec4(glowColor, intensity * 0.42);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Mesh(outerAtmGeo, outerAtmMat));

    // Faint equatorial GEO reference ring
    const eqRingGeo = new THREE.RingGeometry(2.275, 2.285, 96);
    const eqRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const eqRing = new THREE.Mesh(eqRingGeo, eqRingMat);
    eqRing.rotation.x = Math.PI / 2;
    scene.add(eqRing);

    // Composite spacecraft models & orbit loop lines
    const sharedSatAssets = createSpacecraftSharedAssets();
    const satHandles = new Map<string, SpacecraftHandle>();
    const orbitLines = new Map<string, THREE.Line>();
    const hitProxies: THREE.Mesh[] = [];

    for (const sat of stateRef.current.satellites) {
      const handle = buildSpacecraftModel(sat, sharedSatAssets);
      scene.add(handle.group);
      satHandles.set(sat.name, handle);
      hitProxies.push(handle.hitProxy);

      const lineGeo = buildOrbitLoopGeometry(sat, 128);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x7bd0ff,
        transparent: true,
        opacity: 0.34,
      });
      const orbitLine = new THREE.Line(lineGeo, lineMat);
      scene.add(orbitLine);
      orbitLines.set(sat.name, orbitLine);
    }

    // Closest-approach TCA dashed vector connecting the active pair
    const tcaGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const tcaMat = new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.08,
      gapSize: 0.055,
      transparent: true,
      opacity: 0.95,
    });
    const tcaLine = new THREE.Line(tcaGeo, tcaMat);
    scene.add(tcaLine);

    // OrbitControls setup
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.05;
    controls.maxDistance = 12.0;

    // Immediately yield scripted camera transition when the user interacts
    const handleControlStart = () => {
      transitionRef.current.active = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Click raycasting on spacecraft proxies
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved > 6) return; // ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(
        hitProxies.filter((p) => p.parent?.visible),
        false,
      );
      if (hits.length > 0) {
        const satName = hits[0].object.userData?.satelliteName as string | undefined;
        if (satName) {
          callbacksRef.current.onFocusSatChange(satName);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Responsive resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mount);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let localSimMinutes = stateRef.current.simMinutes;
    let lastSyncedMinutes = stateRef.current.simMinutes;
    let uiEmitAccum = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateSceneAndLabels(dt: number) {
      const st = stateRef.current;

      // Sync external scrubbing changes from DistanceChart
      if (Math.abs(st.simMinutes - lastSyncedMinutes) > 0.25) {
        localSimMinutes = st.simMinutes;
        lastSyncedMinutes = st.simMinutes;
      }

      if (st.isPlaying) {
        const deltaMin = dt * 1.45; // Smooth real-time orbital advance
        localSimMinutes = (localSimMinutes + deltaMin) % 180;
        uiEmitAccum += dt;
        if (uiEmitAccum >= 0.25) {
          callbacksRef.current.onTickSimMinutes(localSimMinutes - lastSyncedMinutes);
          lastSyncedMinutes = localSimMinutes;
          uiEmitAccum = 0;
        }
      }

      // Earth & cloud rotation coupled to simulation time
      earthGroup.rotation.y = -Math.PI * 0.94 + localSimMinutes * 0.00437527;
      cloudMesh.rotation.y = localSimMinutes * 0.005;

      // Smooth exponential damped camera transition
      if (transitionRef.current.active) {
        const k = 6.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, transitionRef.current.targetPos.x, k, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, transitionRef.current.targetPos.y, k, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, transitionRef.current.targetPos.z, k, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, transitionRef.current.lookTarget.x, k, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, transitionRef.current.lookTarget.y, k, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, transitionRef.current.lookTarget.z, k, dt);
        if (camera.position.distanceTo(transitionRef.current.targetPos) < 0.015) {
          transitionRef.current.active = false;
        }
      }
      controls.update();

      const visibleSet = new Set(st.visibleSatellites.map((s) => s.name));
      const rectW = renderer.domElement.clientWidth || 720;
      const rectH = renderer.domElement.clientHeight || 560;

      // GEO equatorial reference visibility
      eqRing.visible = st.viewMode !== 'LEO';

      let satAPosValid = false;
      let satBPosValid = false;

      // Convert simMinutes to orbital phase multiplier so pairs visibly glide around Earth
      const simTime = localSimMinutes * 0.075;

      for (const sat of st.satellites) {
        const handle = satHandles.get(sat.name);
        const orbitLine = orbitLines.get(sat.name);
        if (!handle || !orbitLine) continue;

        const isVis = visibleSet.has(sat.name);
        const isPairMember = sat.name === st.activePair.satA || sat.name === st.activePair.satB;
        const isFocused = st.focusSat === sat.name || (st.focusSat === 'AUTO' && isPairMember);

        handle.setVisualState(
          st.focusSat === sat.name ? 'focused' : isPairMember ? 'pairMember' : 'default',
          isVis,
        );

        const lMat = orbitLine.material as THREE.LineBasicMaterial;
        orbitLine.visible = isVis;
        if (isFocused) {
          lMat.color.setHex(0xffc174);
          lMat.opacity = 0.88;
        } else {
          lMat.color.setHex(0x7bd0ff);
          lMat.opacity = 0.34;
        }

        const theta = localSimMinutes;
        const targetObj = sat.name === st.activePair.satA ? _posA : sat.name === st.activePair.satB ? _posB : _posA;
        orbitPoint(sat, theta, targetObj);
        handle.group.position.set(targetObj.x, targetObj.y, targetObj.z);

        // Billboard halo & focus rings toward the camera
        if (handle.haloRing) {
          handle.haloRing.quaternion.copy(camera.quaternion);
        }
        handle.focusRing.quaternion.copy(camera.quaternion);

        if (sat.name === st.activePair.satA && isVis) {
          satAPosValid = true;
          _camOffset.set(targetObj.x, targetObj.y, targetObj.z);
        }
        if (sat.name === st.activePair.satB && isVis) {
          satBPosValid = true;
          _camTargetPos.set(targetObj.x, targetObj.y, targetObj.z);
        }

        // Update 2D projected label overlay without React state re-renders
        const labelEl = labelRefs.current[sat.name];
        if (labelEl) {
          if (isVis && isFocused) {
            _tmpVec.set(targetObj.x, targetObj.y, targetObj.z).project(camera);
            const inFront = _tmpVec.z >= -1 && _tmpVec.z <= 1;
            const sx = (_tmpVec.x * 0.5 + 0.5) * rectW;
            const sy = (-_tmpVec.y * 0.5 + 0.5) * rectH;
            if (inFront && sx > 16 && sx < rectW - 16 && sy > 16 && sy < rectH - 16) {
              labelEl.style.opacity = '1';
              labelEl.style.transform = `translate3d(${(sx + 14).toFixed(1)}px, ${(sy - 10).toFixed(1)}px, 0)`;
            } else {
              labelEl.style.opacity = '0';
            }
          } else {
            labelEl.style.opacity = '0';
          }
        }
      }

      // Update dashed TCA closest-approach vector & midpoint readout badge
      const tcaEl = tcaBadgeRef.current;
      if (satAPosValid && satBPosValid) {
        tcaLine.visible = true;
        const posAttr = tcaGeo.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, _camOffset.x, _camOffset.y, _camOffset.z);
        posAttr.setXYZ(1, _camTargetPos.x, _camTargetPos.y, _camTargetPos.z);
        posAttr.needsUpdate = true;
        tcaLine.computeLineDistances();

        if (tcaEl) {
          _midVec.addVectors(_camOffset, _camTargetPos).multiplyScalar(0.5).project(camera);
          const inFront = _midVec.z >= -1 && _midVec.z <= 1;
          const mx = (_midVec.x * 0.5 + 0.5) * rectW;
          const my = (-_midVec.y * 0.5 + 0.5) * rectH;
          if (inFront && mx > 24 && mx < rectW - 24 && my > 24 && my < rectH - 24) {
            tcaEl.style.opacity = '1';
            tcaEl.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0) translate(-50%, -50%)`;
          } else {
            tcaEl.style.opacity = '0';
          }
        }
      } else {
        tcaLine.visible = false;
        if (tcaEl) {
          tcaEl.style.opacity = '0';
        }
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      updateSceneAndLabels(dt);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);

      earthTextures.dispose();
      sharedSatAssets.dispose();
      envTexture.dispose();
      starGeo.dispose();
      starMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      atmGeo.dispose();
      atmMat.dispose();
      outerAtmGeo.dispose();
      outerAtmMat.dispose();
      eqRingGeo.dispose();
      eqRingMat.dispose();
      tcaGeo.dispose();
      tcaMat.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });

      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const viewTabs: Array<{ id: ViewMode; label: string }> = [
    { id: 'LEO', label: 'LEO Focus' },
    { id: 'FULL', label: 'Full Context' },
    { id: 'GEO', label: 'GEO Focus' },
  ];

  const focusOptions = indianOnly ? satellites.filter((s) => s.indian) : satellites;

  return (
    <section aria-label="3D Orbital Environment" className="lg:col-span-7 flex flex-col gap-3">
      <div className="relative flex-1 min-h-[560px] rounded-md bg-surface-dim border border-outline-variant overflow-hidden flex flex-col justify-between">
        {/* Isolated WebGL canvas mount */}
        <div
          ref={mountRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Projected 3D Callsign & Selected pair Badges Layer (zero React re-render overhead) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-[5]">
          {satellites.map((sat) => (
            <div
              key={sat.name}
              ref={(el) => {
                labelRefs.current[sat.name] = el;
              }}
              style={{ opacity: 0 }}
              className="absolute top-0 left-0 font-mono text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-on-surface whitespace-nowrap px-1.5 py-0.5 rounded-sm bg-[#0B0F17]/85 border border-outline-variant/80 transition-opacity duration-150"
            >
              {sat.name}
            </div>
          ))}

          <div
            ref={tcaBadgeRef}
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 px-2 py-0.5 rounded-sm bg-[#0B0F17]/95 border border-elevated font-mono text-[10px] leading-[14px] font-semibold text-elevated tabular-nums whitespace-nowrap"
          >
            Min {activePair.minSep.toFixed(1)} km
          </div>
        </div>

        {/* Transient Radar Scan Sweep Line */}
        {isScreening && (
          <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
            <div className="w-full h-16 bg-gradient-to-b from-transparent via-primary/25 to-transparent border-b border-primary/70 animate-scan-sweep" />
          </div>
        )}

        {/* Top HUD Overlay */}
        <div className="relative z-10 p-3 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {/* Orbital Regime Segmented Tabs */}
            <div
              role="tablist"
              aria-label="Orbital regime views"
              className="inline-flex p-1 rounded-sm bg-[#121722]/92 border border-outline-variant gap-1"
            >
              {viewTabs.map((tab) => {
                const active = viewMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onViewModeChange(tab.id)}
                    className={`px-3 py-1.5 rounded-sm font-label text-[13px] leading-[18px] tracking-[0.2px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Focus Satellite Dropdown */}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-[#121722]/92 border border-outline-variant text-on-surface">
              <Crosshair className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />
              <select
                aria-label="Focus Satellite"
                value={focusSat}
                onChange={(e) => onFocusSatChange(e.target.value)}
                className="bg-transparent border-0 p-0 pr-5 font-label text-[13px] leading-[18px] font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="AUTO">Focus: Active Pair</option>
                {focusOptions.map((sat) => (
                  <option key={sat.name} value={sat.name}>
                    {sat.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Orbital Legend */}
          <div className="pointer-events-auto px-3 py-1.5 rounded-sm bg-[#121722]/92 border border-outline-variant flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
              <span className="font-mono text-[11px] leading-[14px] text-on-surface whitespace-nowrap">
                Selected Pair
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-secondary" aria-hidden="true" />
              <span className="font-mono text-[11px] leading-[14px] text-on-surface-variant whitespace-nowrap">
                Active Orbits
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-elevated" aria-hidden="true" />
              <span className="font-mono text-[11px] leading-[14px] text-on-surface-variant whitespace-nowrap">
                Selected pair
              </span>
            </div>
          </div>
        </div>

        {/* Center Scan Banner Toast */}
        {scanBannerText && (
          <div
            role="status"
            className="relative z-10 mx-auto px-4 py-2 rounded-full bg-[#212838]/95 border border-primary flex items-center gap-2 pointer-events-none"
          >
            <Radar className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span className="font-mono text-[13px] leading-[18px] font-medium text-primary tabular-nums whitespace-nowrap">
              {scanBannerText}
            </span>
          </div>
        )}

        {/* Bottom Playback & Epoch Bar */}
        <div className="relative z-10 p-3 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-3 px-3 py-2 rounded-sm bg-[#121722]/92 border border-outline-variant">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause orbital propagation' : 'Resume orbital propagation'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-primary text-on-primary hover:bg-primary-container transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <div className="flex flex-col">
              <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                Replay time (UTC)
              </span>
              <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums whitespace-nowrap">
                {epochLabel}
              </span>
            </div>
            <div className="h-6 w-px bg-outline-variant mx-0.5 hidden sm:block" aria-hidden="true" />
            <div className="hidden sm:flex flex-col">
              <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                Window / Step
              </span>
              <span className="font-mono text-[13px] leading-[18px] font-medium text-secondary tabular-nums whitespace-nowrap">
                180 min • 60s
              </span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-2 rounded-sm bg-[#121722]/92 border border-outline-variant">
            <button
              type="button"
              onClick={onResetCamera}
              className="inline-flex items-center gap-1.5 font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant hover:text-secondary transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-4 h-4" aria-hidden="true" />
              Reset Orbit View
            </button>
            <span className="text-outline-variant" aria-hidden="true">
              •
            </span>
            <span className="font-body text-[12px] leading-[18px] text-on-surface-variant whitespace-nowrap">
              Drag globe to orbit
            </span>
          </div>
        </div>
      </div>

      {/* Compact Live Position Strip below 3D viewport */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <article className="bg-surface-container border border-outline-variant rounded-[8px] p-3 flex flex-col gap-1">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
            Visible Spacecraft
          </span>
          <span className="font-mono text-[20px] leading-[26px] tracking-[-0.2px] font-semibold text-on-surface tabular-nums">
            {visibleSatellites.length} / {satellites.length}
          </span>
        </article>
        <article className="bg-surface-container border border-outline-variant rounded-[8px] p-3 flex flex-col gap-1">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
            Watch Threshold
          </span>
          <span className="font-mono text-[20px] leading-[26px] tracking-[-0.2px] font-semibold text-watch tabular-nums">
            &lt; {SCREENING_THRESHOLDS.watch} km
          </span>
        </article>
        <article className="bg-surface-container border border-outline-variant rounded-[8px] p-3 flex flex-col gap-1">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
            Elevated Threshold
          </span>
          <span className="font-mono text-[20px] leading-[26px] tracking-[-0.2px] font-semibold text-elevated tabular-nums">
            &lt; {SCREENING_THRESHOLDS.elevated} km
          </span>
        </article>
        <article className="bg-surface-container border border-outline-variant rounded-[8px] p-3 flex flex-col gap-1">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
            Critical Threshold
          </span>
          <span className="font-mono text-[20px] leading-[26px] tracking-[-0.2px] font-semibold text-critical tabular-nums">
            &lt; {SCREENING_THRESHOLDS.critical} km
          </span>
        </article>
      </div>
    </section>
  );
}
