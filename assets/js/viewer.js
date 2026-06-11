/* ════════════════════════════════════════════════════════
   რაჭა ცენტრი · 3D viewer
   Three.js (ES modules / CDN). Loads the uploaded .3ds model,
   normalises it, and offers four display modes:
     outline · zoning · materials · realistic
   Exposes zone pins, click selection, and a guided camera tour.
   ════════════════════════════════════════════════════════ */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EdgesGeometry } from 'three';
import { ZONES, getTransform, saveTransform, clearTransforms } from './data.js';

export function createViewer(canvasEl, { onSelect, onReady, onEditChange } = {}) {
  /* ── renderer / scene / camera ──────────────────────── */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  canvasEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  /* ── lights ─────────────────────────────────────────── */
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9fae9a, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffeede, 2.1);
  sun.position.set(40, 60, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { near: 1, far: 260, left: -90, right: 90, top: 90, bottom: -90 });
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.4);
  fill.position.set(-30, 25, -25);
  scene.add(fill);

  /* ── controls ───────────────────────────────────────── */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 12;
  controls.maxDistance = 320;
  controls.maxPolarAngle = Math.PI * 0.495;   // stay above ground
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.55;

  /* ── world groups ───────────────────────────────────── */
  const modelGroup = new THREE.Group();
  scene.add(modelGroup);
  const envGroup = new THREE.Group();      // ground + landscaping (realistic only)
  scene.add(envGroup);
  const zoneGroup = new THREE.Group();     // translucent zoning boxes
  scene.add(zoneGroup);
  const edgeGroup = new THREE.Group();     // outline edges
  scene.add(edgeGroup);

  let bbox = new THREE.Box3();
  let size = new THREE.Vector3(40, 16, 24);
  let center = new THREE.Vector3();
  let modelMeshes = [];
  let originalMats = new Map();
  let homeView = { pos: new THREE.Vector3(60, 40, 60), target: new THREE.Vector3(0, 4, 0) };
  let mode = 'realistic';
  let pinsVisible = true;

  /* ── materials per mode ─────────────────────────────── */
  const matOutline = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const matClay = new THREE.MeshStandardMaterial({ color: 0xdcd6cb, roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide });

  function frameModel() {
    bbox.setFromObject(modelGroup);
    bbox.getSize(size);
    bbox.getCenter(center);
    const span = Math.max(size.x, size.z) || 1;   // horizontal footprint
    const dist = span * 0.9;
    homeView = {
      pos: new THREE.Vector3(center.x + dist * 0.5, bbox.min.y + span * 1.7, center.z + dist * 0.62),
      target: new THREE.Vector3(center.x, center.y, center.z),
    };
    controls.minDistance = span * 0.35;
    controls.maxDistance = span * 5;
    sun.shadow.camera.far = span * 10;
    sun.position.set(center.x + span, bbox.min.y + span * 1.6, center.z + span * 0.6);
    resetView(true);
  }

  /* ── build landscaping for realistic mode ───────────── */
  function buildEnvironment() {
    const span = Math.max(size.x, size.z) || 1;
    const halfMax = span * 0.5;
    const groundY = bbox.min.y - 0.02;

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(span * 2.4, 64),
      new THREE.MeshStandardMaterial({ color: 0xcdccb9, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = groundY - 0.02;
    ground.receiveShadow = true;
    envGroup.add(ground);

    // soft paved plaza (subtle, just larger than footprint)
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(span * 0.78, 56),
      new THREE.MeshStandardMaterial({ color: 0xbfa183, roughness: 0.95 })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = groundY - 0.01;
    plaza.receiveShadow = true;
    envGroup.add(plaza);

    // perimeter trees — small, beyond the footprint so they frame, not cover
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a9a52, roughness: 0.85 });
    const treeH = span * 0.2;
    const ring = halfMax * 1.45 + treeH;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = ring + (i % 3) * treeH * 0.4;
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(treeH * 0.05, treeH * 0.07, treeH * 0.5, 6), trunkMat);
      trunk.position.y = treeH * 0.25;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(treeH * 0.3, 8, 7), leafMat);
      crown.position.y = treeH * 0.62;
      crown.scale.y = 1.3;
      [trunk, crown].forEach(m => { m.castShadow = true; });
      t.add(trunk, crown);
      t.position.set(center.x + Math.cos(a) * r, groundY, center.z + Math.sin(a) * r);
      t.scale.setScalar(0.75 + (i % 4) * 0.14);
      envGroup.add(t);
    }
    envGroup.visible = false;
  }

  /* ── zoning cubes (colour-coded, movable, resizable) ──── */
  const zoneBoxes = new Map();
  const BASE_OPACITY = 0.62;

  function defaultTransform(z) {
    const span = Math.max(size.x, size.z) || 1;
    const p = pinWorld(z.def);
    const h = span * 0.12;
    return {
      pos: [p.x, bbox.max.y + h * 0.2, p.z],
      // unit cube is 1×1×1 → scale encodes real size; width grows with area
      scale: [
        span * Math.min(0.34, 0.12 + z.area / 1500),
        h,
        span * 0.17,
      ],
      rot: 0,
    };
  }

  function buildZones() {
    ZONES.forEach(z => {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(z.planColor),       // exact PDF colour
        transparent: true, opacity: BASE_OPACITY,
        roughness: 0.5, emissive: new THREE.Color(z.planColor), emissiveIntensity: 0.14,
        depthWrite: false,
      });
      const box = new THREE.Mesh(geo, mat);
      // crisp coloured outline so pastel PDF fills still read on the white model
      const edge = new THREE.LineSegments(
        new EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: new THREE.Color(z.color) })
      );
      box.add(edge);

      const def = defaultTransform(z);
      box.userData = { zoneId: z.id, def };
      applyTransform(box, getTransform(z.id) || def);
      zoneGroup.add(box);
      zoneBoxes.set(z.id, box);
    });
    zoneGroup.visible = false;
  }

  function applyTransform(box, t) {
    box.position.fromArray(t.pos);
    box.scale.fromArray(t.scale);
    box.rotation.y = t.rot || 0;
  }
  function readTransform(box) {
    return { pos: box.position.toArray(), scale: box.scale.toArray(), rot: box.rotation.y };
  }

  function highlightZoneBox(id) {
    zoneBoxes.forEach((b, key) => {
      const sel = key === id;
      b.material.opacity = sel ? 0.9 : (id ? 0.34 : BASE_OPACITY);
      b.material.emissiveIntensity = sel ? 0.35 : 0.14;
    });
  }

  /* convert a {a,b,h} fraction into a world position inside the bbox */
  function pinWorld(pin) {
    return new THREE.Vector3(
      THREE.MathUtils.lerp(bbox.min.x, bbox.max.x, pin.a),
      THREE.MathUtils.lerp(bbox.min.y, bbox.max.y, pin.h),
      THREE.MathUtils.lerp(bbox.min.z, bbox.max.z, pin.b),
    );
  }

  /* ── apply a display mode ───────────────────────────── */
  function applyMode(next) {
    mode = next;
    const realistic = next === 'realistic';
    const materials = next === 'materials';
    const outline = next === 'outline';
    const zoning = next === 'zoning';

    scene.environment = (realistic || materials) ? envTex : null;
    scene.background = null;
    renderer.setClearColor(0x000000, 0);

    envGroup.visible = realistic;
    zoneGroup.visible = zoning;
    edgeGroup.visible = outline;
    sun.intensity = realistic ? 2.3 : materials ? 1.4 : 0.9;
    hemi.intensity = realistic ? 0.5 : 0.75;

    // the source .3ds carries dark / inverted materials, so we drive the look
    // ourselves: clay for materials & realistic, flat white for outline & zoning
    modelMeshes.forEach(m => {
      if (realistic || materials) m.material = matClay;
      else m.material = matOutline;                 // outline + zoning: white base
      m.castShadow = realistic;
      m.receiveShadow = realistic;
    });
  }

  /* ── load the model (.3ds) with graceful fallback ───── */
  function loadModel(url) {
    const loader = new TDSLoader();
    loader.load(
      url,
      obj => { ingest(obj); },
      undefined,
      err => { console.warn('3DS load failed, using massing fallback', err); buildFallback(); }
    );
  }

  const TARGET = 40;   // normalised footprint size in world units

  function ingest(obj) {
    // make sure every geometry has a bounding box before we measure
    obj.traverse(n => { if (n.isMesh && n.geometry) n.geometry.computeBoundingBox(); });
    obj.updateMatrixWorld(true);

    // measure raw extents
    let raw = new THREE.Box3().setFromObject(obj);
    let s = new THREE.Vector3(); raw.getSize(s);

    // many .3ds exports are Z-up; if the model is markedly flat, lay it down
    // so its largest faces sit horizontally (reads as a site plan / footprint)
    const ext = [s.x, s.y, s.z];
    const minAxis = ext.indexOf(Math.min(...ext));
    const maxExt = Math.max(...ext) || 1;
    if (ext[minAxis] < 0.35 * maxExt) {
      if (minAxis === 2) obj.rotation.x = -Math.PI / 2;       // Z thin → lay flat
      else if (minAxis === 0) obj.rotation.z = Math.PI / 2;   // X thin → stand up
      obj.updateMatrixWorld(true);
      raw = new THREE.Box3().setFromObject(obj);
      raw.getSize(s);
    }

    // normalise to a predictable size, then sit on the ground at origin
    const maxDim = Math.max(s.x, s.y, s.z) || 1;
    obj.scale.setScalar(TARGET / maxDim);
    obj.updateMatrixWorld(true);
    const post = new THREE.Box3().setFromObject(obj);
    const c = new THREE.Vector3(); post.getCenter(c);
    obj.position.x -= c.x;
    obj.position.z -= c.z;
    obj.position.y -= post.min.y;     // sit on ground (y = 0)

    obj.traverse(n => {
      if (n.isMesh) {
        modelMeshes.push(n);
        const base = n.material && !Array.isArray(n.material)
          ? n.material
          : new THREE.MeshStandardMaterial({ color: 0xcfcabe, roughness: 0.7 });
        if (base.isMeshPhongMaterial || base.isMeshLambertMaterial) {
          // TDSLoader yields Phong — convert to Standard for PBR look
          const std = new THREE.MeshStandardMaterial({
            color: base.color ? base.color.clone() : new THREE.Color(0xcfcabe),
            map: base.map || null, roughness: 0.65, metalness: 0.05,
          });
          n.material = std;
        }
        originalMats.set(n.uuid, n.material);
        // outline edges
        try {
          const eg = new THREE.LineSegments(
            new EdgesGeometry(n.geometry, 28),
            new THREE.LineBasicMaterial({ color: 0x2a2a30 })
          );
          n.updateWorldMatrix(true, false);
          eg.applyMatrix4(n.matrixWorld);
          edgeGroup.add(eg);
        } catch (e) { /* skip */ }
      }
    });
    modelGroup.add(obj);
    finishSetup();
  }

  function buildFallback() {
    // simple two-storey massing so the site stays functional
    const mat = new THREE.MeshStandardMaterial({ color: 0xcfcabe, roughness: 0.7 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(60, 8, 24), mat);
    base.position.y = 4;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(54, 7, 20), mat);
    upper.position.y = 11.5;
    [base, upper].forEach(m => {
      modelGroup.add(m); modelMeshes.push(m); originalMats.set(m.uuid, mat);
      const eg = new THREE.LineSegments(new EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x2a2a30 }));
      eg.position.copy(m.position); edgeGroup.add(eg);
    });
    finishSetup();
  }

  function finishSetup() {
    frameModel();
    buildEnvironment();
    buildZones();
    applyMode(mode);
    onReady && onReady();
  }

  /* ── camera tweening ────────────────────────────────── */
  let tween = null;
  function flyTo(pos, target, dur = 1100) {
    const startPos = camera.position.clone();
    const startTar = controls.target.clone();
    const t0 = performance.now();
    const wasAuto = controls.autoRotate;
    controls.autoRotate = false;
    tween = (now) => {
      let k = Math.min((now - t0) / dur, 1);
      k = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // easeInOutCubic
      camera.position.lerpVectors(startPos, pos, k);
      controls.target.lerpVectors(startTar, target, k);
      if (k >= 1) { tween = null; if (wasAuto && !tourActive) controls.autoRotate = true; }
    };
  }

  function resetView(instant = false) {
    if (instant) {
      camera.position.copy(homeView.pos);
      controls.target.copy(homeView.target);
      controls.update();
    } else {
      flyTo(homeView.pos.clone(), homeView.target.clone());
    }
  }

  /* world position of a zone = its cube centre (so pins track edits) */
  function zoneWorld(id) {
    const b = zoneBoxes.get(id);
    if (b) return b.position.clone();
    const z = ZONES.find(s => s.id === id);
    return z ? pinWorld(z.def) : center.clone();
  }

  function focusZone(zone) {
    const tgt = zoneWorld(zone.id);
    const dist = Math.max(size.x, size.z) * 0.55;
    const ang = (zone.n / ZONES.length) * Math.PI * 2;
    const pos = new THREE.Vector3(
      tgt.x + Math.cos(ang) * dist,
      tgt.y + size.y * 0.5 + Math.max(size.x, size.z) * 0.15,
      tgt.z + Math.sin(ang) * dist + dist * 0.5
    );
    flyTo(pos, tgt);
  }

  /* ── guided tour ────────────────────────────────────── */
  let tourActive = false, tourIdx = 0, tourTimer = null;
  let tourHooks = {};
  function startTour(hooks = {}) {
    tourHooks = hooks;
    tourActive = true; tourIdx = -1;
    controls.autoRotate = false;
    nextTourStop();
  }
  function nextTourStop() {
    tourIdx++;
    if (tourIdx === 0) {                 // opening overview
      resetView();
      tourHooks.onStop && tourHooks.onStop({ name: 'ზოგადი ხედი · შენობა და ტერიტორია', i: 0, total: ZONES.length + 1, zone: null });
    } else if (tourIdx <= ZONES.length) {
      const z = ZONES[tourIdx - 1];
      focusZone(z);
      tourHooks.onStop && tourHooks.onStop({ name: z.name, i: tourIdx, total: ZONES.length + 1, zone: z });
    } else {                              // finale
      stopTour();
      return;
    }
    clearTimeout(tourTimer);
    tourTimer = setTimeout(nextTourStop, 4200);
  }
  function stopTour() {
    tourActive = false; clearTimeout(tourTimer);
    controls.autoRotate = true;
    resetView();
    tourHooks.onEnd && tourHooks.onEnd();
  }

  /* ── edit mode: move / scale / rotate cubes ─────────── */
  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(0.8);
  gizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
  gizmo.addEventListener('objectChange', () => {
    const b = gizmo.object;
    if (b && b.userData.zoneId) saveTransform(b.userData.zoneId, readTransform(b));
  });
  // r160: TransformControls is an Object3D and is added to the scene directly
  scene.add(gizmo);
  gizmo.enabled = false; gizmo.visible = false;
  let editMode = false;

  function setEditMode(on) {
    editMode = on;
    gizmo.enabled = on;
    gizmo.visible = on && !!gizmo.object;
    if (!on) gizmo.detach();
    onEditChange && onEditChange(on);
  }
  function setGizmoMode(m) { gizmo.setMode(m); }      // 'translate' | 'rotate' | 'scale'
  function attachZone(id) {
    const b = zoneBoxes.get(id);
    if (b) { gizmo.attach(b); gizmo.visible = editMode; }
  }
  function resetTransforms() {
    clearTransforms();
    zoneBoxes.forEach(b => applyTransform(b, getTransform(b.userData.zoneId) || b.userData.def));
    gizmo.detach();
  }
  // current on-screen layout (committed + local edits) as a plain object
  function exportLayout() {
    const out = {};
    zoneBoxes.forEach((b, id) => {
      out[id] = {
        pos: b.position.toArray().map(n => +n.toFixed(3)),
        scale: b.scale.toArray().map(n => +n.toFixed(3)),
        rot: +b.rotation.y.toFixed(4),
      };
    });
    return out;
  }

  /* ── raycasting (zone cubes) ────────────────────────── */
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', e => {
    if (mode !== 'zoning' || gizmo.dragging) return;
    const r = renderer.domElement.getBoundingClientRect();
    ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ptr.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(zoneGroup.children, true)[0];
    if (!hit) return;
    let o = hit.object;
    while (o && !o.userData.zoneId) o = o.parent;     // edges are children
    if (!o) return;
    if (editMode) attachZone(o.userData.zoneId);
    onSelect && onSelect(o.userData.zoneId, true);
  });

  /* ── resize & loop ──────────────────────────────────── */
  function resize() {
    const w = canvasEl.clientWidth, h = canvasEl.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvasEl);
  resize();

  let pinUpdater = null;
  renderer.setAnimationLoop((now) => {
    if (tween) tween(now);
    controls.update();
    renderer.render(scene, camera);
    pinUpdater && pinUpdater();
  });

  /* ── public api ─────────────────────────────────────── */
  return {
    loadModel, applyMode, resetView, focusZone,
    startTour, stopTour, highlightZoneBox,
    setEditMode, setGizmoMode, attachZone, resetTransforms, exportLayout,
    get tourActive() { return tourActive; },
    isEditMode() { return editMode; },
    setAutoRotate(v) { controls.autoRotate = v; },
    getAutoRotate() { return controls.autoRotate; },
    setPinsVisible(v) { pinsVisible = v; },
    getPinsVisible() { return pinsVisible; },
    getMode() { return mode; },
    pinScreenPos(id) {
      const b = zoneBoxes.get(id);
      const p = b ? b.position.clone() : center.clone();
      if (b) p.y += b.scale.y * 0.5;                 // sit on top of the cube
      const v = p.project(camera);
      return { x: (v.x * 0.5 + 0.5) * canvasEl.clientWidth, y: (-v.y * 0.5 + 0.5) * canvasEl.clientHeight, behind: v.z > 1 };
    },
    onFrame(fn) { pinUpdater = fn; },
    debugInfo() {
      return {
        size: { x: +size.x.toFixed(1), y: +size.y.toFixed(1), z: +size.z.toFixed(1) },
        center: { x: +center.x.toFixed(1), y: +center.y.toFixed(1), z: +center.z.toFixed(1) },
        meshes: modelMeshes.length,
        camPos: camera.position.toArray().map(n => +n.toFixed(1)),
        camTarget: controls.target.toArray().map(n => +n.toFixed(1)),
        gizmo: { enabled: gizmo.enabled, visible: gizmo.visible, hasObject: !!gizmo.object, mode: gizmo.getMode?.(), children: gizmo.children.length },
      };
    },
    cubePos(id) { const b = zoneBoxes.get(id); return b ? b.position.toArray().map(n => +n.toFixed(2)) : null; },
    dispose() { ro.disconnect(); renderer.setAnimationLoop(null); renderer.dispose(); },
  };
}
