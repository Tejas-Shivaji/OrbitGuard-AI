import * as THREE from 'three';
import type { SatelliteRecord } from '../data/orbitalData';

export interface SpacecraftHandle {
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  busMaterial: THREE.MeshStandardMaterial;
  panelMaterial: THREE.MeshStandardMaterial;
  haloRing: THREE.Mesh | null;
  focusRing: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  setVisualState: (state: 'default' | 'focused' | 'pairMember', isVisible: boolean) => void;
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0C2C4A';
  ctx.fillRect(0, 0, 128, 64);

  // Cell grid
  ctx.strokeStyle = 'rgba(123, 208, 255, 0.55)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= 128; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 64);
    ctx.stroke();
  }
  for (let y = 0; y <= 64; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }

  // Subtle bus bars
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 8; x < 128; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 64);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface SpacecraftSharedAssets {
  solarTex: THREE.CanvasTexture;
  dispose: () => void;
}

export function createSpacecraftSharedAssets(): SpacecraftSharedAssets {
  const solarTex = createSolarCellTexture();
  return {
    solarTex,
    dispose: () => {
      solarTex.dispose();
    },
  };
}

/**
 * Builds a composite multi-part procedural 3D spacecraft model (`THREE.Group`)
 * with distinct operational satellite vs debris silhouettes and PBR materials.
 */
export function buildSpacecraftModel(
  sat: SatelliteRecord,
  shared: SpacecraftSharedAssets,
): SpacecraftHandle {
  const group = new THREE.Group();
  group.name = `sat-${sat.name}`;

  const scale = sat.regime === 'GEO' ? 1.25 : 1.0;
  const baseColor = sat.isDebris ? 0xc29078 : 0x7bd0ff;

  const busMaterial = new THREE.MeshStandardMaterial({
    color: sat.isDebris ? 0x6b7280 : 0xd0a254,
    metalness: 0.85,
    roughness: sat.isDebris ? 0.58 : 0.28,
    emissive: new THREE.Color(baseColor),
    emissiveIntensity: 0.25,
  });

  const panelMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: shared.solarTex,
    metalness: 0.4,
    roughness: 0.35,
    emissive: new THREE.Color(0x1f6fa8),
    emissiveIntensity: 0.45,
  });

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0xb0bccb,
    metalness: 0.9,
    roughness: 0.22,
  });

  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(scale);
  group.add(modelRoot);

  if (sat.isDebris) {
    // 1. Primary irregular fragmented hull
    const hullGeo = new THREE.DodecahedronGeometry(0.036, 0);
    const hull = new THREE.Mesh(hullGeo, busMaterial);
    hull.scale.set(1.3, 0.72, 0.95);
    modelRoot.add(hull);

    // 2. Jagged torn structural shard
    const shardGeo = new THREE.ConeGeometry(0.02, 0.065, 4);
    const shard = new THREE.Mesh(shardGeo, trimMaterial);
    shard.position.set(0.03, 0.014, 0.01);
    shard.rotation.set(0.4, 0.2, -1.1);
    modelRoot.add(shard);

    // 3. Bent solar stub
    const stubGeo = new THREE.BoxGeometry(0.045, 0.004, 0.022);
    const stub = new THREE.Mesh(stubGeo, panelMaterial);
    stub.position.set(-0.042, -0.005, 0);
    stub.rotation.set(0.28, 0.1, 0.35);
    modelRoot.add(stub);

    // 4. Secondary rivet plate
    const plateGeo = new THREE.BoxGeometry(0.028, 0.01, 0.034);
    const plate = new THREE.Mesh(plateGeo, trimMaterial);
    plate.position.set(0.0, -0.022, 0.012);
    modelRoot.add(plate);
  } else {
    // 1. Hexagonal main spacecraft bus
    const busGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.044, 6);
    const bus = new THREE.Mesh(busGeo, busMaterial);
    modelRoot.add(bus);

    // 2. Top & bottom structural end caps
    const capGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.006, 6);
    const topCap = new THREE.Mesh(capGeo, trimMaterial);
    topCap.position.y = 0.022;
    modelRoot.add(topCap);
    const botCap = new THREE.Mesh(capGeo, trimMaterial);
    botCap.position.y = -0.022;
    modelRoot.add(botCap);

    // 3. Dual deployable solar panel wings + support yokes
    const yokeGeo = new THREE.BoxGeometry(0.024, 0.005, 0.005);
    const panelGeo = new THREE.BoxGeometry(0.072, 0.004, 0.028);

    const yokeL = new THREE.Mesh(yokeGeo, trimMaterial);
    yokeL.position.x = -0.036;
    modelRoot.add(yokeL);

    const panelL = new THREE.Mesh(panelGeo, panelMaterial);
    panelL.position.x = -0.08;
    modelRoot.add(panelL);

    const yokeR = new THREE.Mesh(yokeGeo, trimMaterial);
    yokeR.position.x = 0.036;
    modelRoot.add(yokeR);

    const panelR = new THREE.Mesh(panelGeo, panelMaterial);
    panelR.position.x = 0.08;
    modelRoot.add(panelR);

    // 4. High-gain parabolic dish / optical aperture baffle (LatheGeometry)
    const dishPoints = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.01, 0.002),
      new THREE.Vector2(0.019, 0.009),
      new THREE.Vector2(0.021, 0.013),
    ];
    const dishGeo = new THREE.LatheGeometry(dishPoints, 16);
    const dish = new THREE.Mesh(dishGeo, trimMaterial);
    dish.position.y = 0.024;
    dish.rotation.x = Math.PI * 0.14;
    modelRoot.add(dish);

    // 5. Telemetry omni-mast
    const mastGeo = new THREE.CylinderGeometry(0.002, 0.002, 0.032, 6);
    const mast = new THREE.Mesh(mastGeo, trimMaterial);
    mast.position.set(0.012, -0.038, 0);
    modelRoot.add(mast);
  }

  // Crisp glowing beacon sphere so satellites stay legible from full-globe distances
  const beaconGeo = new THREE.SphereGeometry(0.036 * scale, 12, 12);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x7bd0ff,
  });
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
  group.add(beaconMesh);

  // Indian Asset identification ring (#34D399)
  let haloRing: THREE.Mesh | null = null;
  if (sat.indian) {
    const ringGeo = new THREE.RingGeometry(0.072 * scale, 0.084 * scale, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    haloRing = new THREE.Mesh(ringGeo, ringMat);
    group.add(haloRing);
  }

  // Active Focus / Pair Member amber target reticle ring (#FFC174)
  const focusGeo = new THREE.RingGeometry(0.098 * scale, 0.112 * scale, 32);
  const focusMat = new THREE.MeshBasicMaterial({
    color: 0xffc174,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const focusRing = new THREE.Mesh(focusGeo, focusMat);
  focusRing.visible = false;
  group.add(focusRing);

  // Invisible simplified raycast hit proxy for effortless clicking in 3D
  const hitGeo = new THREE.SphereGeometry(0.14 * scale, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxy = new THREE.Mesh(hitGeo, hitMat);
  hitProxy.userData = { satelliteName: sat.name };
  group.add(hitProxy);

  const setVisualState = (state: 'default' | 'focused' | 'pairMember', isVisible: boolean) => {
    group.visible = isVisible;
    const isHighlighted = state === 'focused' || state === 'pairMember';
    const bMat = beaconMesh.material as THREE.MeshBasicMaterial;
    if (isHighlighted) {
      bMat.color.setHex(0xffc174);
      busMaterial.emissive.setHex(0xffc174);
      busMaterial.emissiveIntensity = 0.72;
      panelMaterial.emissive.setHex(0xf59e0b);
      panelMaterial.emissiveIntensity = 0.55;
      beaconMesh.scale.setScalar(1.32);
      focusRing.visible = true;
    } else {
      bMat.color.setHex(sat.isDebris ? 0xf87171 : 0x7bd0ff);
      busMaterial.emissive.setHex(sat.isDebris ? 0xd97706 : 0x7bd0ff);
      busMaterial.emissiveIntensity = 0.25;
      panelMaterial.emissive.setHex(0x1f6fa8);
      panelMaterial.emissiveIntensity = 0.42;
      beaconMesh.scale.setScalar(0.9);
      focusRing.visible = false;
    }
  };

  return {
    group,
    hitProxy,
    busMaterial,
    panelMaterial,
    haloRing,
    focusRing,
    beaconMesh,
    setVisualState,
  };
}
