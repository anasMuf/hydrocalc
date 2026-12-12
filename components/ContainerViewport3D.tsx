'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ContainerDimensions,
  ContainerShape,
  volumeRatioToHeightRatio,
} from '@/lib/hydrocalc';

interface ContainerViewport3DProps {
  shape: ContainerShape;
  dimensionsCm: ContainerDimensions;
  fillPercent: number; // 0..100
  isRunning: boolean;
  resetSignal: number;
}

interface NormalizedSize {
  maxHeight: number;
  baseRadius: number;
  topRadius: number;
  boxLength: number;
  boxWidth: number;
}

function computeNormalizedSize(
  shape: ContainerShape,
  dims: ContainerDimensions,
): NormalizedSize {
  const clampDim = (v: number, min = 2) =>
    Number.isFinite(v) && v > min ? v : min;

  const h = clampDim(dims.height, 4);
  const l = clampDim(dims.length, 4);
  const w = clampDim(dims.width, 4);
  const d = clampDim(dims.diameter, 4);
  const td = clampDim(dims.topDiameter, 4);
  const bd = clampDim(dims.bottomDiameter, 3);

  let rawMax = h;
  if (shape === 'bathtub') rawMax = Math.max(h, l, w);
  else if (shape === 'tank' || shape === 'drum') rawMax = Math.max(h, d);
  else rawMax = Math.max(h, td, bd);

  const scale = 2.05 / rawMax;
  const clampScale = (val: number, min = 0.28, max = 2.2) =>
    Math.max(min, Math.min(max, val));

  return {
    maxHeight: clampScale(h * scale, 0.55, 2.05),
    baseRadius: clampScale((shape === 'cup' || shape === 'bucket' ? bd : d) * 0.5 * scale, 0.25, 1.05),
    topRadius: clampScale((shape === 'cup' || shape === 'bucket' ? td : d) * 0.5 * scale, 0.28, 1.1),
    boxLength: clampScale(l * scale, 0.7, 2.15),
    boxWidth: clampScale(w * scale, 0.55, 1.8),
  };
}

function getSpoutAnchor(
  shape: ContainerShape,
  normSize: NormalizedSize,
): { x: number; y: number; z: number } {
  const h = normSize.maxHeight;
  if (shape === 'bathtub') {
    const L = normSize.boxLength;
    const tipOffset = Math.min(0.26, L * 0.28);
    return { x: -L * 0.5 + tipOffset, y: h + 0.135, z: 0 };
  }
  if (shape === 'tank') {
    const r = normSize.topRadius;
    return { x: -r * 0.42, y: h * 0.89, z: 0 };
  }
  if (shape === 'drum') {
    const r = normSize.topRadius;
    return { x: -r * 0.36, y: h + 0.08, z: 0 };
  }
  if (shape === 'bucket') {
    const r = normSize.topRadius;
    return { x: 0, y: h + 0.24, z: -r * 0.16 };
  }
  return { x: 0, y: h + 0.24, z: 0 };
}

function createCupLabelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    // Subtle measurement dots
    const dotColors = ['#0284c7', '#38bdf8', '#f59e0b', '#18181b'];
    dotColors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(64 + i * 24, 58, 7, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText('HydroCalc', 56, 132);

    ctx.fillStyle = '#52525b';
    ctx.font = '500 24px monospace';
    ctx.fillText('3D VOLUME & FLOW', 56, 178);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 124);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          m.dispose();
        });
      } else if (mat) {
        const std = mat as THREE.MeshStandardMaterial;
        std.map?.dispose();
        mat.dispose();
      }
    }
  });
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _targetCamPos = new THREE.Vector3(2.85, 2.05, 3.35);
const _targetCtrl = new THREE.Vector3(0, 0.85, 0);

export default function ContainerViewport3D({
  shape,
  dimensionsCm,
  fillPercent,
  isRunning,
  resetSignal,
}: ContainerViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Latest props in refs so React UI updates never recreate WebGL context
  const stateRef = useRef({
    shape,
    dimensionsCm,
    fillPercent,
    isRunning,
  });

  useEffect(() => {
    stateRef.current = { shape, dimensionsCm, fillPercent, isRunning };
  }, [shape, dimensionsCm, fillPercent, isRunning]);

  const sceneControllerRef = useRef<{
    rebuildContainer: () => void;
    updateWaterOnly: () => void;
    triggerCameraReset: () => void;
    requestRender: () => void;
  } | null>(null);

  useEffect(() => {
    const containerEl = mountRef.current;
    if (!containerEl) return;

    // 1. Software-WebGL detection from GPU renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglUnavailable(true));
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initialW = containerEl.clientWidth || 440;
    const initialH = containerEl.clientHeight || 440;
    renderer.setSize(initialW, initialH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    containerEl.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored,
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd9f0f7);
    scene.fog = new THREE.Fog(0xd9f0f7, 10, 26);

    const camera = new THREE.PerspectiveCamera(38, initialW / initialH, 0.1, 50);
    camera.position.copy(_targetCamPos);

    // Mandatory studio environment reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(4.5, 7.5, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    const d = 2.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.9);
    rimLight.position.set(-4.0, 4.2, -4.5);
    scene.add(rimLight);

    // Contact shadow & grounded platform
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    const groundDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.62, 0.04, 64),
      new THREE.MeshStandardMaterial({
        color: 0xcbe7f0,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    groundDisc.position.y = -0.02;
    groundDisc.receiveShadow = !isSoftwareGl;
    scene.add(groundDisc);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(_targetCtrl);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.4;
    controls.maxDistance = 7.2;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    // Dynamic groups
    const containerGroup = new THREE.Group();
    scene.add(containerGroup);

    const waterGroup = new THREE.Group();
    scene.add(waterGroup);

    // Pouring stream, droplets, nozzle & ripple group (visible when filling)
    const streamGroup = new THREE.Group();
    scene.add(streamGroup);

    const fillerNozzleGroup = new THREE.Group();
    streamGroup.add(fillerNozzleGroup);

    const streamMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.06,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
      clearcoat: 1.0,
    });
    const streamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.023, 0.016, 1, 16),
      streamMat,
    );
    streamMesh.renderOrder = 4;
    streamGroup.add(streamMesh);

    const dropletMeshes: THREE.Mesh[] = [];
    const dropletGeo = new THREE.SphereGeometry(0.022, 10, 10);
    for (let i = 0; i < 4; i++) {
      const drop = new THREE.Mesh(dropletGeo, streamMat);
      drop.renderOrder = 4;
      streamGroup.add(drop);
      dropletMeshes.push(drop);
    }

    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rippleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.11, 32),
      rippleMat,
    );
    rippleRing.rotation.x = -Math.PI / 2;
    rippleRing.renderOrder = 3;
    streamGroup.add(rippleRing);

    const rippleMat2 = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rippleRing2 = new THREE.Mesh(
      new THREE.RingGeometry(0.04, 0.09, 32),
      rippleMat2,
    );
    rippleRing2.rotation.x = -Math.PI / 2;
    rippleRing2.renderOrder = 3;
    streamGroup.add(rippleRing2);

    streamGroup.visible = false;
    let activeStreamTopY = 1.2;
    let activeStreamBottomY = 0.05;
    let activeSpoutX = 0;
    let activeSpoutZ = 0;

    // Shared water materials
    const waterBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      roughness: 0.12,
      metalness: 0.02,
      transparent: true,
      opacity: 0.82,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });

    const waterSurfaceMat = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.05,
      metalness: 0.05,
      transparent: true,
      opacity: 0.92,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
    });

    let normSize = computeNormalizedSize(
      stateRef.current.shape,
      stateRef.current.dimensionsCm,
    );
    let displayedHeightRatio = volumeRatioToHeightRatio(
      stateRef.current.shape,
      stateRef.current.dimensionsCm,
      stateRef.current.fillPercent / 100,
    );
    let targetHeightRatio = displayedHeightRatio;
    let cameraResetting = false;

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const rebuildContainer = () => {
      disposeObject3D(containerGroup);
      containerGroup.clear();

      const { shape: curShape, dimensionsCm: curDims } = stateRef.current;
      normSize = computeNormalizedSize(curShape, curDims);

      const h = normSize.maxHeight;
      const rBot = normSize.baseRadius;
      const rTop = normSize.topRadius;

      // Update OrbitControls target center vertically to match container midpoint
      _targetCtrl.set(0, h * 0.48, 0);
      if (!cameraResetting) {
        controls.target.copy(_targetCtrl);
      }

      if (curShape === 'cup') {
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.08,
          metalness: 0.0,
          transmission: isSoftwareGl ? 0 : 0.88,
          thickness: 0.35,
          ior: 1.5,
          transparent: true,
          opacity: isSoftwareGl ? 0.36 : 0.45,
          clearcoat: 1.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });

        // 1. Tapered outer glass shell via LatheGeometry
        const wallPoints = [
          new THREE.Vector2(0.01, 0.03),
          new THREE.Vector2(rBot, 0.03),
          new THREE.Vector2(rTop, h),
        ];
        const cupWall = new THREE.Mesh(
          new THREE.LatheGeometry(wallPoints, 56),
          glassMat,
        );
        cupWall.renderOrder = 3;
        cupWall.castShadow = !isSoftwareGl;
        containerGroup.add(cupWall);

        // 2. Solid thick glass bottom base
        const baseGlass = new THREE.Mesh(
          new THREE.CylinderGeometry(rBot, rBot * 0.96, 0.055, 48),
          new THREE.MeshPhysicalMaterial({
            color: 0xe2e8f0,
            roughness: 0.14,
            metalness: 0.05,
            transparent: true,
            opacity: 0.78,
            clearcoat: 1.0,
          }),
        );
        baseGlass.position.y = 0.0275;
        baseGlass.castShadow = !isSoftwareGl;
        containerGroup.add(baseGlass);

        // 3. Drinking rim torus + crisp ink outline accent
        const rimTorus = new THREE.Mesh(
          new THREE.TorusGeometry(rTop, 0.02, 16, 64),
          new THREE.MeshStandardMaterial({
            color: 0xf8fafc,
            roughness: 0.18,
            metalness: 0.05,
          }),
        );
        rimTorus.rotation.x = Math.PI / 2;
        rimTorus.position.y = h;
        containerGroup.add(rimTorus);

        const rimInk = new THREE.Mesh(
          new THREE.TorusGeometry(rTop + 0.008, 0.008, 10, 64),
          new THREE.MeshBasicMaterial({ color: 0x18181b }),
        );
        rimInk.rotation.x = Math.PI / 2;
        rimInk.position.y = h;
        containerGroup.add(rimInk);

        // 4. Curved HydroCalc front decal label
        const labelTex = createCupLabelTexture(maxAnisotropy);
        const labelY = h * 0.48;
        const labelR = THREE.MathUtils.lerp(rBot, rTop, 0.48) + 0.012;
        const labelGeo = new THREE.CylinderGeometry(
          labelR * 1.02,
          labelR * 0.96,
          h * 0.34,
          32,
          1,
          true,
          -0.55,
          1.1,
        );
        const labelMat = new THREE.MeshStandardMaterial({
          map: labelTex,
          roughness: 0.45,
          metalness: 0.0,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.position.y = labelY;
        labelMesh.renderOrder = 4;
        containerGroup.add(labelMesh);
      } else if (curShape === 'tank') {
        const tankRadius = rTop;
        // 1. Ribbed semi-translucent polyethylene tank wall
        const pts: THREE.Vector2[] = [
          new THREE.Vector2(0, 0.03),
          new THREE.Vector2(tankRadius * 0.98, 0.03),
          new THREE.Vector2(tankRadius, 0.1),
          new THREE.Vector2(tankRadius, h * 0.28),
          new THREE.Vector2(tankRadius * 1.03, h * 0.31),
          new THREE.Vector2(tankRadius, h * 0.34),
          new THREE.Vector2(tankRadius, h * 0.56),
          new THREE.Vector2(tankRadius * 1.03, h * 0.59),
          new THREE.Vector2(tankRadius, h * 0.62),
          new THREE.Vector2(tankRadius, h * 0.84),
          new THREE.Vector2(tankRadius * 0.84, h * 0.95),
          new THREE.Vector2(tankRadius * 0.42, h * 0.99),
          new THREE.Vector2(tankRadius * 0.42, h * 1.04),
        ];
        const shellMat = new THREE.MeshPhysicalMaterial({
          color: 0x0284c7,
          roughness: 0.25,
          metalness: 0.05,
          transparent: true,
          opacity: 0.34,
          clearcoat: 0.65,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const tankWall = new THREE.Mesh(
          new THREE.LatheGeometry(pts, 48),
          shellMat,
        );
        tankWall.renderOrder = 3;
        tankWall.castShadow = !isSoftwareGl;
        containerGroup.add(tankWall);

        // 2. Solid base ring
        const baseRing = new THREE.Mesh(
          new THREE.CylinderGeometry(tankRadius * 1.01, tankRadius * 1.03, 0.06, 48),
          new THREE.MeshStandardMaterial({
            color: 0x0369a1,
            roughness: 0.5,
            metalness: 0.1,
          }),
        );
        baseRing.position.y = 0.03;
        baseRing.castShadow = !isSoftwareGl;
        containerGroup.add(baseRing);

        // 3. Screw lid on top
        const lidMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.42,
          metalness: 0.15,
        });
        const lid = new THREE.Mesh(
          new THREE.CylinderGeometry(tankRadius * 0.45, tankRadius * 0.45, 0.08, 32),
          lidMat,
        );
        lid.position.y = h * 1.05;
        containerGroup.add(lid);

        // Lid grip bars
        const grip = new THREE.Mesh(
          new THREE.BoxGeometry(tankRadius * 0.72, 0.035, 0.06),
          lidMat,
        );
        grip.position.y = h * 1.095;
        containerGroup.add(grip);

        // 4. Brass outlet valve at bottom front-right
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xd97706,
          roughness: 0.32,
          metalness: 0.78,
        });
        const outletPipe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.18, 16),
          brassMat,
        );
        outletPipe.rotation.z = Math.PI / 2;
        outletPipe.position.set(tankRadius + 0.07, 0.14, 0);
        containerGroup.add(outletPipe);

        const flange = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.075, 0.03, 16),
          lidMat,
        );
        flange.rotation.z = Math.PI / 2;
        flange.position.set(tankRadius, 0.14, 0);
        containerGroup.add(flange);

        // 5. External sight-level graduation bar
        const gaugeBar = new THREE.Mesh(
          new THREE.BoxGeometry(0.035, h * 0.82, 0.035),
          new THREE.MeshStandardMaterial({
            color: 0xf8fafc,
            roughness: 0.3,
            metalness: 0.1,
          }),
        );
        gaugeBar.position.set(tankRadius * 0.99, h * 0.45, 0);
        containerGroup.add(gaugeBar);

        // 6. Top PVC Inlet Pipe entering upper-left tank shoulder to exact spout anchor
        const spout = getSpoutAnchor('tank', normSize);
        const pvcMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          roughness: 0.35,
          metalness: 0.08,
        });
        const inletCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-tankRadius * 1.16, h * 0.96, 0),
          new THREE.Vector3(spout.x, h * 0.96, 0),
          new THREE.Vector3(spout.x, spout.y, 0),
        ]);
        const inletPipe = new THREE.Mesh(
          new THREE.TubeGeometry(inletCurve, 20, 0.034, 14, false),
          pvcMat,
        );
        containerGroup.add(inletPipe);

        const inletCollar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.056, 0.056, 0.04, 16),
          brassMat,
        );
        inletCollar.rotation.z = Math.PI / 2;
        inletCollar.position.set(-tankRadius * 0.78, h * 0.96, 0);
        containerGroup.add(inletCollar);
      } else if (curShape === 'bathtub') {
        const L = normSize.boxLength;
        const W = normSize.boxWidth;
        const wallT = 0.055;

        const ceramicMat = new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.18,
          metalness: 0.04,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
        });
        const frontGlassMat = new THREE.MeshPhysicalMaterial({
          color: 0xe0f2fe,
          roughness: 0.06,
          metalness: 0.0,
          transparent: true,
          opacity: 0.3,
          clearcoat: 1.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });

        // 1. Bottom slab
        const bottom = new THREE.Mesh(
          new THREE.BoxGeometry(L, wallT, W),
          ceramicMat,
        );
        bottom.position.y = wallT * 0.5;
        bottom.castShadow = !isSoftwareGl;
        bottom.receiveShadow = !isSoftwareGl;
        containerGroup.add(bottom);

        // 2. Back, Left, Right ceramic walls
        const backWall = new THREE.Mesh(
          new THREE.BoxGeometry(L, h, wallT),
          ceramicMat,
        );
        backWall.position.set(0, h * 0.5, -W * 0.5 + wallT * 0.5);
        backWall.castShadow = !isSoftwareGl;
        containerGroup.add(backWall);

        const leftWall = new THREE.Mesh(
          new THREE.BoxGeometry(wallT, h, W - wallT),
          ceramicMat,
        );
        leftWall.position.set(-L * 0.5 + wallT * 0.5, h * 0.5, wallT * 0.5);
        leftWall.castShadow = !isSoftwareGl;
        containerGroup.add(leftWall);

        const rightWall = new THREE.Mesh(
          new THREE.BoxGeometry(wallT, h, W - wallT),
          ceramicMat,
        );
        rightWall.position.set(L * 0.5 - wallT * 0.5, h * 0.5, wallT * 0.5);
        rightWall.castShadow = !isSoftwareGl;
        containerGroup.add(rightWall);

        // 3. Front cutaway glass wall so water level inside is clearly seen
        const frontGlass = new THREE.Mesh(
          new THREE.BoxGeometry(L - wallT * 2, h - wallT, 0.025),
          frontGlassMat,
        );
        frontGlass.position.set(0, h * 0.5 + wallT * 0.5, W * 0.5 - 0.02);
        frontGlass.renderOrder = 3;
        containerGroup.add(frontGlass);

        // 4. Top perimeter rim frame (dark slate accent)
        const rimMat = new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.35,
          metalness: 0.2,
        });
        const topRimFront = new THREE.Mesh(
          new THREE.BoxGeometry(L + 0.04, 0.035, 0.065),
          rimMat,
        );
        topRimFront.position.set(0, h + 0.015, W * 0.5 - 0.015);
        containerGroup.add(topRimFront);

        const topRimBack = new THREE.Mesh(
          new THREE.BoxGeometry(L + 0.04, 0.035, 0.075),
          rimMat,
        );
        topRimBack.position.set(0, h + 0.015, -W * 0.5 + 0.02);
        containerGroup.add(topRimBack);

        // 5. Chrome faucet spout & twin valve knobs on left wall (aligned with getSpoutAnchor)
        const chromeMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          roughness: 0.15,
          metalness: 0.92,
        });
        const spout = getSpoutAnchor('bathtub', normSize);
        const faucetBaseX = -L * 0.5 + 0.04;
        const faucetCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(faucetBaseX, h + 0.02, 0),
          new THREE.Vector3(faucetBaseX + 0.01, h + 0.24, 0),
          new THREE.Vector3(spout.x - 0.02, h + 0.24, 0),
          new THREE.Vector3(spout.x, spout.y, 0),
        ]);
        const faucet = new THREE.Mesh(
          new THREE.TubeGeometry(faucetCurve, 22, 0.026, 12, false),
          chromeMat,
        );
        containerGroup.add(faucet);

        // Aerator tip ring right at spout mouth
        const aerator = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.028, 0.024, 16),
          chromeMat,
        );
        aerator.position.set(spout.x, spout.y, spout.z);
        containerGroup.add(aerator);

        // Twin faucet handles on left rim
        [-0.12, 0.12].forEach((zOff) => {
          const knobStem = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.026, 0.055, 16),
            chromeMat,
          );
          knobStem.position.set(faucetBaseX, h + 0.04, zOff);
          containerGroup.add(knobStem);
          const knobCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.038, 0.038, 0.018, 16),
            chromeMat,
          );
          knobCap.position.set(faucetBaseX, h + 0.07, zOff);
          containerGroup.add(knobCap);
        });

        const drain = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.012, 24),
          chromeMat,
        );
        drain.position.set(-L * 0.3, wallT + 0.004, 0);
        containerGroup.add(drain);
      } else if (curShape === 'drum') {
        const drumR = rTop;
        // 1. Ribbed cylinder wall via LatheGeometry
        const pts: THREE.Vector2[] = [
          new THREE.Vector2(0, 0.02),
          new THREE.Vector2(drumR, 0.02),
          new THREE.Vector2(drumR, h * 0.31),
          new THREE.Vector2(drumR * 1.045, h * 0.335),
          new THREE.Vector2(drumR, h * 0.36),
          new THREE.Vector2(drumR, h * 0.64),
          new THREE.Vector2(drumR * 1.045, h * 0.665),
          new THREE.Vector2(drumR, h * 0.69),
          new THREE.Vector2(drumR, h),
        ];
        const drumMat = new THREE.MeshPhysicalMaterial({
          color: 0x2563eb,
          roughness: 0.28,
          metalness: 0.2,
          transparent: true,
          opacity: 0.38,
          clearcoat: 0.5,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const drumWall = new THREE.Mesh(
          new THREE.LatheGeometry(pts, 48),
          drumMat,
        );
        drumWall.renderOrder = 3;
        drumWall.castShadow = !isSoftwareGl;
        containerGroup.add(drumWall);

        // 2. Top & Bottom metal chime rings
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.35,
          metalness: 0.65,
        });
        const botRing = new THREE.Mesh(
          new THREE.TorusGeometry(drumR, 0.025, 12, 48),
          ringMat,
        );
        botRing.rotation.x = Math.PI / 2;
        botRing.position.y = 0.025;
        containerGroup.add(botRing);

        const topRing = new THREE.Mesh(
          new THREE.TorusGeometry(drumR, 0.028, 12, 48),
          ringMat,
        );
        topRing.rotation.x = Math.PI / 2;
        topRing.position.y = h;
        containerGroup.add(topRing);

        // 3. Bottom base disc
        const bottomDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(drumR, drumR, 0.03, 48),
          new THREE.MeshStandardMaterial({
            color: 0x1d4ed8,
            roughness: 0.45,
            metalness: 0.25,
          }),
        );
        bottomDisc.position.y = 0.015;
        containerGroup.add(bottomDisc);

        // 4. Bung cap rim tab on top edge
        const bung = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16),
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            roughness: 0.4,
            metalness: 0.2,
          }),
        );
        bung.position.set(drumR * 0.55, h + 0.015, 0);
        containerGroup.add(bung);
      } else {
        // bucket
        const bucketMat = new THREE.MeshPhysicalMaterial({
          color: 0xf1f5f9,
          roughness: 0.25,
          metalness: 0.02,
          transparent: true,
          opacity: 0.42,
          clearcoat: 0.6,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const pts = [
          new THREE.Vector2(0.01, 0.02),
          new THREE.Vector2(rBot, 0.02),
          new THREE.Vector2(rTop, h),
          new THREE.Vector2(rTop * 1.06, h),
        ];
        const bucketWall = new THREE.Mesh(
          new THREE.LatheGeometry(pts, 48),
          bucketMat,
        );
        bucketWall.renderOrder = 3;
        bucketWall.castShadow = !isSoftwareGl;
        containerGroup.add(bucketWall);

        // Base disc
        const baseDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(rBot, rBot * 0.98, 0.035, 48),
          new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            roughness: 0.45,
            metalness: 0.05,
          }),
        );
        baseDisc.position.y = 0.0175;
        containerGroup.add(baseDisc);

        // Accent top rim collar
        const rimCollar = new THREE.Mesh(
          new THREE.TorusGeometry(rTop * 1.03, 0.032, 14, 48),
          new THREE.MeshStandardMaterial({
            color: 0xef4444,
            roughness: 0.35,
            metalness: 0.05,
          }),
        );
        rimCollar.rotation.x = Math.PI / 2;
        rimCollar.position.y = h;
        containerGroup.add(rimCollar);

        // Wire bail handle + center grip
        const handleCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-rTop * 1.04, h * 0.96, 0),
          new THREE.Vector3(-rTop * 0.95, h * 1.24, rTop * 0.32),
          new THREE.Vector3(0, h * 1.36, rTop * 0.45),
          new THREE.Vector3(rTop * 0.95, h * 1.24, rTop * 0.32),
          new THREE.Vector3(rTop * 1.04, h * 0.96, 0),
        ]);
        const handleMesh = new THREE.Mesh(
          new THREE.TubeGeometry(handleCurve, 28, 0.016, 10, false),
          new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            roughness: 0.25,
            metalness: 0.85,
          }),
        );
        containerGroup.add(handleMesh);

        const grip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.26, 16),
          new THREE.MeshStandardMaterial({
            color: 0x18181b,
            roughness: 0.65,
            metalness: 0.05,
          }),
        );
        grip.rotation.z = Math.PI / 2;
        grip.position.set(0, h * 1.36, rTop * 0.45);
        containerGroup.add(grip);
      }

      // Build matching dynamic filler spout/hose for cup, drum, bucket inside streamGroup
      disposeObject3D(fillerNozzleGroup);
      fillerNozzleGroup.clear();
      const spout = getSpoutAnchor(curShape, normSize);
      const chromeNozzleMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.18,
        metalness: 0.88,
      });

      if (curShape === 'cup') {
        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-rTop * 1.25, spout.y + 0.14, 0),
          new THREE.Vector3(-0.04, spout.y + 0.14, 0),
          new THREE.Vector3(spout.x, spout.y + 0.08, spout.z),
          new THREE.Vector3(spout.x, spout.y, spout.z),
        ]);
        fillerNozzleGroup.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(armCurve, 20, 0.024, 12, false),
            chromeNozzleMat,
          ),
        );
      } else if (curShape === 'drum') {
        const hoseMat = new THREE.MeshStandardMaterial({
          color: 0x16a34a,
          roughness: 0.45,
          metalness: 0.05,
        });
        const hoseCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-rTop * 1.18, h * 0.65, 0),
          new THREE.Vector3(-rTop * 1.1, h + 0.11, 0),
          new THREE.Vector3(-rTop * 0.72, h + 0.15, 0),
          new THREE.Vector3(spout.x, spout.y + 0.03, spout.z),
          new THREE.Vector3(spout.x, spout.y, spout.z),
        ]);
        fillerNozzleGroup.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(hoseCurve, 24, 0.026, 12, false),
            hoseMat,
          ),
        );
        const brassTip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.028, 0.024, 0.045, 14),
          new THREE.MeshStandardMaterial({
            color: 0xd97706,
            roughness: 0.3,
            metalness: 0.8,
          }),
        );
        brassTip.position.set(spout.x, spout.y + 0.01, spout.z);
        fillerNozzleGroup.add(brassTip);
      } else if (curShape === 'bucket') {
        const tapCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, spout.y + 0.16, -rTop * 1.15),
          new THREE.Vector3(0, spout.y + 0.14, spout.z - 0.03),
          new THREE.Vector3(spout.x, spout.y + 0.06, spout.z),
          new THREE.Vector3(spout.x, spout.y, spout.z),
        ]);
        fillerNozzleGroup.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(tapCurve, 20, 0.026, 12, false),
            chromeNozzleMat,
          ),
        );
      }
    };

    const rebuildWaterMesh = (heightRatio: number) => {
      disposeObject3D(waterGroup);
      waterGroup.clear();

      const { shape: curShape } = stateRef.current;
      const baseOffset = curShape === 'bathtub' ? 0.056 : 0.04;
      const maxTopY =
        curShape === 'tank'
          ? normSize.maxHeight * 0.875
          : normSize.maxHeight - 0.015;
      const usableH = Math.max(0.1, maxTopY - baseOffset);
      const clamped = Math.max(0, Math.min(1, heightRatio));
      const waterH = usableH * clamped;
      const surfaceY = clamped <= 0.004 ? baseOffset : baseOffset + waterH;

      if (clamped > 0.004) {
        if (curShape === 'bathtub') {
          const innerL = Math.max(0.2, normSize.boxLength - 0.125);
          const innerW = Math.max(0.2, normSize.boxWidth - 0.125);
          const waterBox = new THREE.Mesh(
            new THREE.BoxGeometry(innerL, waterH, innerW),
            waterBodyMat,
          );
          waterBox.position.y = baseOffset + waterH * 0.5;
          waterBox.renderOrder = 1;
          waterGroup.add(waterBox);

          const waterCap = new THREE.Mesh(
            new THREE.PlaneGeometry(innerL, innerW),
            waterSurfaceMat,
          );
          waterCap.rotation.x = -Math.PI / 2;
          waterCap.position.y = surfaceY + 0.002;
          waterCap.renderOrder = 2;
          waterGroup.add(waterCap);
        } else {
          const inset = 0.962;
          const rBot = normSize.baseRadius * inset;
          const rTopFull = normSize.topRadius * inset;
          const rAtSurface = THREE.MathUtils.lerp(rBot, rTopFull, clamped);

          const waterCyl = new THREE.Mesh(
            new THREE.CylinderGeometry(rAtSurface, rBot, waterH, 48, 1, false),
            waterBodyMat,
          );
          waterCyl.position.y = baseOffset + waterH * 0.5;
          waterCyl.renderOrder = 1;
          waterGroup.add(waterCyl);

          const meniscus = new THREE.Mesh(
            new THREE.CircleGeometry(rAtSurface, 48),
            waterSurfaceMat,
          );
          meniscus.rotation.x = -Math.PI / 2;
          meniscus.position.y = surfaceY + 0.002;
          meniscus.renderOrder = 2;
          waterGroup.add(meniscus);
        }
      }

      // Position pouring stream, droplets & ripples strictly from container spout anchor
      const showStream =
        stateRef.current.isRunning && stateRef.current.fillPercent < 99.95;
      streamGroup.visible = showStream;
      if (showStream) {
        const spout = getSpoutAnchor(curShape, normSize);
        activeSpoutX = spout.x;
        activeSpoutZ = spout.z;
        activeStreamTopY = spout.y;
        activeStreamBottomY = surfaceY;

        const streamH = Math.max(0.02, spout.y - surfaceY);
        streamMesh.visible = spout.y > surfaceY + 0.015;
        streamMesh.scale.set(1, streamH, 1);
        streamMesh.position.set(spout.x, surfaceY + streamH * 0.5, spout.z);
        rippleRing.position.set(spout.x, surfaceY + 0.008, spout.z);
        rippleRing2.position.set(spout.x, surfaceY + 0.009, spout.z);
      }
    };

    // Initial build
    rebuildContainer();
    rebuildWaterMesh(displayedHeightRatio);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Rendering scheduler (on-demand vs active loop)
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const needsContinuousAnimation = () => {
      const ratioDiff = Math.abs(displayedHeightRatio - targetHeightRatio);
      return (
        stateRef.current.isRunning ||
        ratioDiff > 0.0015 ||
        cameraResetting
      );
    };

    const stepAndRender = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      // Smoothly damp water height
      const diff = Math.abs(displayedHeightRatio - targetHeightRatio);
      if (diff > 0.0008) {
        displayedHeightRatio = THREE.MathUtils.damp(
          displayedHeightRatio,
          targetHeightRatio,
          10,
          dt,
        );
        rebuildWaterMesh(displayedHeightRatio);
      } else if (diff > 0) {
        displayedHeightRatio = targetHeightRatio;
        rebuildWaterMesh(displayedHeightRatio);
      }

      // Stream flow shimmer, falling droplets & twin ripples when filling
      if (streamGroup.visible) {
        const wobble = 1 + Math.sin(now * 0.018) * 0.14;
        streamMesh.scale.x = wobble;
        streamMesh.scale.z = 2 - wobble;

        const span = Math.max(0.05, activeStreamTopY - activeStreamBottomY);
        dropletMeshes.forEach((drop, idx) => {
          const t = ((now * 0.0018 + idx * 0.25) % 1);
          drop.visible = span > 0.06;
          drop.position.set(
            activeSpoutX + Math.sin(t * Math.PI * 2 + idx) * 0.008,
            activeStreamTopY - t * span,
            activeSpoutZ,
          );
        });

        const pulse1 = (now * 0.002) % 1;
        const s1 = 0.65 + pulse1 * 2.1;
        rippleRing.scale.set(s1, s1, 1);
        rippleMat.opacity = (1 - pulse1) * 0.72;

        const pulse2 = (now * 0.002 + 0.5) % 1;
        const s2 = 0.65 + pulse2 * 2.1;
        rippleRing2.scale.set(s2, s2, 1);
        rippleMat2.opacity = (1 - pulse2) * 0.62;
      }

      // Smooth camera reset damping
      if (cameraResetting) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _targetCamPos.x,
          7,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _targetCamPos.y,
          7,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _targetCamPos.z,
          7,
          dt,
        );
        controls.target.lerp(_targetCtrl, 1 - Math.exp(-7 * dt));
        if (camera.position.distanceTo(_targetCamPos) < 0.015) {
          camera.position.copy(_targetCamPos);
          controls.target.copy(_targetCtrl);
          cameraResetting = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        stepAndRender();
        const done = () => {
          renderBusy = false;
          if (renderDirty || needsContinuousAnimation()) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('start', () => {
      cameraResetting = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    let resizeRafId = 0;
    let lastObservedW = initialW;
    let lastObservedH = initialH;

    const handleResize = () => {
      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (!containerEl) return;
        const w = containerEl.clientWidth;
        const h = containerEl.clientHeight;
        if (w <= 0 || h <= 0) return;
        if (w === lastObservedW && h === lastObservedH) return;
        lastObservedW = w;
        lastObservedH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(containerEl);

    sceneControllerRef.current = {
      rebuildContainer: () => {
        rebuildContainer();
        targetHeightRatio = volumeRatioToHeightRatio(
          stateRef.current.shape,
          stateRef.current.dimensionsCm,
          stateRef.current.fillPercent / 100,
        );
        rebuildWaterMesh(displayedHeightRatio);
        requestRender();
      },
      updateWaterOnly: () => {
        targetHeightRatio = volumeRatioToHeightRatio(
          stateRef.current.shape,
          stateRef.current.dimensionsCm,
          stateRef.current.fillPercent / 100,
        );
        rebuildWaterMesh(displayedHeightRatio);
        requestRender();
      },
      triggerCameraReset: () => {
        cameraResetting = true;
        requestRender();
      },
      requestRender,
    };

    // Initial render
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost,
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored,
      );
      disposeObject3D(scene);
      envTarget.dispose();
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === containerEl) {
        containerEl.removeChild(renderer.domElement);
      }
      sceneControllerRef.current = null;
    };
  }, []);

  // Rebuild 3D geometry when shape or dimensions change
  useEffect(() => {
    sceneControllerRef.current?.rebuildContainer();
  }, [
    shape,
    dimensionsCm.length,
    dimensionsCm.width,
    dimensionsCm.height,
    dimensionsCm.diameter,
    dimensionsCm.topDiameter,
    dimensionsCm.bottomDiameter,
  ]);

  // Update water height target or running state
  useEffect(() => {
    sceneControllerRef.current?.updateWaterOnly();
  }, [fillPercent, isRunning]);

  // Trigger camera reset
  useEffect(() => {
    if (resetSignal > 0) {
      sceneControllerRef.current?.triggerCameraReset();
    }
  }, [resetSignal]);

  if (webglUnavailable || contextLost) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
        <div className="relative flex h-56 w-44 flex-col justify-end overflow-hidden rounded-b-3xl rounded-t-xl border-4 border-[#18181B] bg-white/80">
          <div
            className="w-full bg-sky-400/80 transition-all duration-300"
            style={{ height: `${Math.max(0, Math.min(100, fillPercent))}%` }}
          />
        </div>
        <p className="mt-4 text-xs font-medium text-slate-600">
          Pratinjau 2D aktif (WebGL tidak tersedia)
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="h-full w-full cursor-grab active:cursor-grabbing select-none"
      aria-label="Pratinjau 3D wadah air yang dapat diputar 360 derajat"
    />
  );
}
