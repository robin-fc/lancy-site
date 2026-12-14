import * as THREE from "../vendor/three.module.min.js";
import { GLTFLoader } from "../vendor/GLTFLoader.js";

const MODEL_URLS = {
  room: "models/room_diorama_model.glb?v=2",
  dining: "models/dining_room__kichen_baked.glb?v=2",
  art: "models/art_gallery.glb?v=2",
  round: "models/gallery_round_flatfloor_baked.glb?v=2",
  earth: "models/planet_earth.glb?v=2",
  head: "models/lancy-head.glb?v=3",
  greeting: "models/greeting_waving_110_frames_loop.glb",
  walk: "models/male_slow_walk_40_frames_loop.glb",
  jog: "models/male_jogging_30_frames_loop.glb"
};

// Only the default room and its props are included in the entry progress.
const MODEL_WEIGHTS = {
  [MODEL_URLS.room]: 3429812,
  [MODEL_URLS.earth]: 4763176,
  [MODEL_URLS.head]: 176916,
  [MODEL_URLS.greeting]: 435796,
  [MODEL_URLS.walk]: 348828,
  [MODEL_URLS.jog]: 331568
};

const SCENE_CONFIG = {
  room: { label: "DIORAMA", playerX: -7.15, playerZ: 3.36 },
  dining: { label: "KITCHEN", playerX: 0, playerZ: 0 },
  art: { label: "GALLERY", playerX: -5, playerZ: 2 },
  round: { label: "CIRCULAR", playerX: 0, playerZ: 0 }
};

const CAMERA_MIN_DISTANCE = 2.55;
const CAMERA_MAX_DISTANCE = 4.15;
const ACTION_INTERACTION_DISTANCE = 34;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// art_gallery.glb combines several walls and both levels in single meshes.
// Keep their triangles, but use simple boxes for the many small furnishings.
function buildArtCollision(room) {
  const obstacles = [];
  const floors = [];
  const size = new THREE.Vector3();
  room.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const bounds = new THREE.Box3().setFromObject(mesh);
    bounds.getSize(size);
    if (Math.max(size.x, size.z) < 2) {
      obstacles.push({ bounds });
      return;
    }
    const { index, attributes } = mesh.geometry;
    const vertex = (i) => new THREE.Vector3()
      .fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
      .applyMatrix4(mesh.matrixWorld);
    const count = index ? index.count : attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const triangle = new THREE.Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
      const { a, b, c } = triangle;
      obstacles.push({ bounds: new THREE.Box3().setFromPoints([a, b, c]), triangle });
      if (Math.abs(triangle.getNormal(size).y) > 0.9) floors.push(triangle);
    }
  });
  return { obstacles, floors };
}

function artFloorAt(floors, position) {
  const ray = new THREE.Ray(position.clone(), new THREE.Vector3(0, -1, 0));
  ray.origin.y += 0.12;
  const hit = new THREE.Vector3();
  let height = -Infinity;
  for (const { a, b, c } of floors) {
    if (ray.intersectTriangle(a, b, c, false, hit)) height = Math.max(height, hit.y);
  }
  return height;
}

function moveInArtGallery(position, next, collision) {
  const body = new THREE.Box3();
  // Resolve axes independently so diagonal movement slides along walls.
  for (const axis of ["x", "z"]) {
    if (position[axis] === next[axis]) continue;
    const candidate = position.clone();
    candidate[axis] = next[axis];
    const floor = artFloorAt(collision.floors, candidate);
    if (floor < position.y - 0.12) continue;
    const { x, z } = candidate;
    body.min.set(x - 0.32, floor + 0.12, z - 0.32);
    body.max.set(x + 0.32, floor + 1.25, z + 0.32);
    const blocked = collision.obstacles.some(({ bounds, triangle }) =>
      body.intersectsBox(bounds) && (!triangle || body.intersectsTriangle(triangle))
    );
    if (!blocked) position.set(x, floor, z);
  }
}

function constrainArtCamera(camera, target, { obstacles, globe }) {
  const offset = camera.position.clone().sub(target);
  let distance = offset.length();
  const ray = new THREE.Ray(target, offset.normalize());
  const hit = new THREE.Vector3();
  if (ray.intersectSphere(globe, hit)) {
    distance = Math.min(distance, Math.max(0.05, target.distanceTo(hit) - 0.16));
  }
  for (const { bounds, triangle } of obstacles) {
    if (!ray.intersectBox(bounds, hit)) continue;
    if (triangle && !ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, hit)) continue;
    distance = Math.min(distance, Math.max(0.05, target.distanceTo(hit) - 0.16));
  }
  ray.at(distance, camera.position);
}

function replacePlayerHead(model, portrait) {
  // All three clips use the same lpMaleG mesh in a centimetre-scale T-pose.
  const body = model.getObjectByProperty("isSkinnedMesh", true);
  const joint = body?.skeleton.bones.findIndex((bone) => bone.name.endsWith("Head_06"));
  if (!body || joint < 0 || !body.geometry.index) return;

  const { index, attributes: { position } } = body.geometry;
  const retained = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (Math.max(position.getY(a), position.getY(b), position.getY(c)) <= 160.3) {
      retained.push(a, b, c);
    }
  }
  body.geometry.setIndex(retained);

  // Convert the portrait from bind-pose coordinates into head joint space.
  const head = portrait.clone();
  head.applyMatrix4(body.bindMatrix);
  head.applyMatrix4(body.skeleton.boneInverses[joint]);
  body.skeleton.bones[joint].add(head);
}

function normalizeModel(model, targetHeight) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const height = Math.max(0.001, size.y);
  const scale = targetHeight / height;
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  const center = scaledBox.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= scaledBox.min.y;
  model.updateMatrixWorld(true);
  return model;
}

function hasMaterialNamed(object, name) {
  if (!object?.material) return false;
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  return materials.some((material) => material?.name === name);
}

function getVisibleMeshBounds(object) {
  const bounds = new THREE.Box3();
  const meshBounds = new THREE.Box3();

  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if (!child.isMesh || !child.visible || !child.geometry) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    if (!child.geometry.boundingBox) return;
    meshBounds.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld);
    bounds.union(meshBounds);
  });

  return bounds;
}

function getMaterialBounds(object, materialName) {
  const bounds = new THREE.Box3();

  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if (!child.isMesh || !child.visible || !child.geometry || !hasMaterialNamed(child, materialName)) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    if (!child.geometry.boundingBox) return;
    bounds.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld));
  });

  return bounds;
}

function makeLabelTexture(project) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 640;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const draw = (image) => {
    const gradient = context.createLinearGradient(0, 0, 1024, 640);
    gradient.addColorStop(0, "#061722");
    gradient.addColorStop(1, "#02070b");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1024, 640);

    if (image) {
      const imageRatio = image.width / image.height;
      const targetRatio = 1024 / 640;
      let sx = 0;
      let sy = 0;
      let sw = image.width;
      let sh = image.height;
      if (imageRatio > targetRatio) {
        sw = image.height * targetRatio;
        sx = (image.width - sw) * 0.5;
      } else {
        sh = image.width / targetRatio;
        sy = (image.height - sh) * 0.5;
      }
      context.globalAlpha = 0.46;
      context.drawImage(image, sx, sy, sw, sh, 0, 0, 1024, 640);
      context.globalAlpha = 1;
      context.fillStyle = "rgba(1, 7, 11, 0.56)";
      context.fillRect(0, 0, 1024, 640);
    }

    context.strokeStyle = "rgba(217, 233, 248, 0.75)";
    context.lineWidth = 3;
    context.strokeRect(28, 28, 968, 584);
    context.strokeStyle = "rgba(88, 222, 234, 0.36)";
    context.lineWidth = 1;
    context.strokeRect(44, 44, 936, 552);

    context.fillStyle = "#91a8bb";
    context.font = "500 24px Bahnschrift, sans-serif";
    context.letterSpacing = "8px";
    context.fillText(`LAB ${project.lab} / ${project.short}`, 72, 106);

    context.fillStyle = "#f2f8ff";
    context.font = "300 58px Microsoft YaHei UI, sans-serif";
    context.fillText(project.title, 72, 334);

    context.fillStyle = "#75e7ef";
    context.font = "400 20px Bahnschrift, sans-serif";
    context.fillText(project.kicker, 74, 382);

    context.fillStyle = "rgba(215, 229, 241, 0.72)";
    context.font = "400 22px Microsoft YaHei UI, sans-serif";
    context.fillText("靠近并点击进入作品", 74, 540);

    context.fillStyle = "#f0a35f";
    context.fillRect(72, 570, 128, 3);
    texture.needsUpdate = true;
  };

  draw(null);
  const image = new Image();
  image.onload = () => draw(image);
  image.src = project.image;
  return texture;
}

function makeActionLabel(text, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  context.fillStyle = "rgba(2, 8, 12, 0.76)";
  context.strokeStyle = color;
  context.lineWidth = 2;
  const x = 24;
  const y = 32;
  const width = 464;
  const height = 84;
  const radius = 24;
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
  context.fill();
  context.stroke();

  context.fillStyle = color;
  context.font = "600 34px Microsoft YaHei UI, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 256, 74);

  texture.needsUpdate = true;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  }));
  label.scale.set(1.18, 0.37, 1);
  label.renderOrder = 100;
  return label;
}

export class GalleryExperience {
  constructor(options) {
    this.renderer = options.renderer;
    this.canvas = this.renderer.domElement;
    this.projects = options.projects;
    this.onFocusProject = options.onFocusProject;
    this.onExit = options.onExit;
    this.mobileStick = options.mobileStick;
    this.mobileKnob = options.mobileKnob;
    this.mobileRunButton = options.mobileRunButton;
    this.active = false;
    this.inView = true;
    this.frame = 0;
    this.loaded = false;
    this.loadingPromise = null;
    this.keys = new Set();
    this.joystick = new THREE.Vector2();
    this.mobileRunning = false;
    this.dragging = false;
    this.dragDistance = 0;
    this.hoveredProject = null;
    this.hoveredAction = null;
    this.frameMeshes = [];
    this.frameGroups = [];
    this.actionMeshes = [];
    this.ringMode = false;
    this.currentSceneIndex = 0;
    this.sceneNames = ["room", "dining", "art", "round"];
    this.rooms = {};
    this.loader = new GLTFLoader();
    this.sceneName = document.querySelector("#gallery-scene-name");
    this.switchButton = document.querySelector("#gallery-switch");
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.clock = new THREE.Clock();
    this.cameraYaw = 0;
    this.cameraPitch = 0;
    this.cameraDistance = 2;
    this.cameraDistanceLimits = {
      min: CAMERA_MIN_DISTANCE,
      max: CAMERA_MAX_DISTANCE
    };
    this.raycaster = new THREE.Raycaster();
    this.centerPointer = new THREE.Vector2(0, 0);
    this.pointer = new THREE.Vector2();
    this.animate = this.animate.bind(this);
    this.resize = this.resize.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.initializeScene();
    this.bindControls();
  }

  initializeScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06090d);
    this.scene.fog = new THREE.FogExp2(0x080b0f, 0.022);
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.05, 180);

    const hemisphere = new THREE.HemisphereLight(0xdce8f4, 0x171b20, 1.15);
    this.scene.add(hemisphere);
    const key = new THREE.DirectionalLight(0xf5f0e8, 1.35);
    key.position.set(4, 9, 7);
    this.scene.add(key);
    const coolFill = new THREE.PointLight(0x77d9e8, 4.8, 18, 2);
    coolFill.position.set(-5, 3.2, 1);
    this.scene.add(coolFill);
    const warmFill = new THREE.PointLight(0xffb06c, 3.6, 16, 2);
    warmFill.position.set(5, 2.8, -3);
    this.scene.add(warmFill);
  }

  bindControls() {
    window.addEventListener("resize", this.resize, { passive: true });
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("pointermove", this.handlePointerMove);
    window.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("wheel", (event) => {
      if (!this.active) return;
      event.preventDefault();
      this.adjustCameraDistance(event.deltaY * 0.0024);
    }, { passive: false });
    this.bindMobileControls();
  }

  bindMobileControls() {
    if (!this.mobileStick || !this.mobileKnob) return;
    let pointerId = null;
    const updateStick = (event) => {
      const rect = this.mobileStick.getBoundingClientRect();
      const x = event.clientX - (rect.left + rect.width * 0.5);
      const y = event.clientY - (rect.top + rect.height * 0.5);
      const max = rect.width * 0.34;
      const length = Math.hypot(x, y) || 1;
      const scale = Math.min(1, max / length);
      const px = x * scale;
      const py = y * scale;
      this.mobileKnob.style.transform = `translate(${px}px, ${py}px)`;
      this.joystick.set(px / max, -py / max);
    };
    this.mobileStick.addEventListener("pointerdown", (event) => {
      if (!this.active) return;
      if (this.greetingActive) this.switchFromGreeting();
      pointerId = event.pointerId;
      this.mobileStick.setPointerCapture(pointerId);
      updateStick(event);
    });
    this.mobileStick.addEventListener("pointermove", (event) => {
      if (event.pointerId === pointerId) updateStick(event);
    });
    const release = (event) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      this.joystick.set(0, 0);
      this.mobileKnob.style.transform = "translate(0, 0)";
    };
    this.mobileStick.addEventListener("pointerup", release);
    this.mobileStick.addEventListener("pointercancel", release);
    this.mobileRunButton?.addEventListener("click", () => {
      this.mobileRunning = !this.mobileRunning;
      this.mobileRunButton.setAttribute("aria-pressed", String(this.mobileRunning));
    });
  }

  handleKeyDown(event) {
    if (!this.active) return;
    if (event.code === "Enter" && event.target instanceof HTMLButtonElement) return;
    if (this.greetingActive) this.switchFromGreeting();
    if (["KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "ShiftRight"].includes(event.code)) {
      this.keys.add(event.code);
      event.preventDefault();
    }
    if (["Equal", "NumpadAdd"].includes(event.code)) {
      event.preventDefault();
      this.adjustCameraDistance(-0.22);
    }
    if (["Minus", "NumpadSubtract"].includes(event.code)) {
      event.preventDefault();
      this.adjustCameraDistance(0.22);
    }
    if ((event.code === "KeyE" || event.code === "Enter") && this.hoveredAction === "nextDesktopProject") {
      event.preventDefault();
      this.showNextDesktopProject();
    } else if ((event.code === "KeyE" || event.code === "Enter") && this.hoveredAction === "openDesktopProject") {
      event.preventDefault();
      this.openProject(this.getActiveDesktopProject());
    } else if ((event.code === "KeyE" || event.code === "Enter") && this.hoveredProject) {
      event.preventDefault();
      this.openProject(this.hoveredProject);
    }
    if (event.code === "Escape") this.onExit?.();
  }

  handleKeyUp(event) {
    this.keys.delete(event.code);
  }

  handlePointerDown(event) {
    if (!this.active || event.pointerType === "touch" || event.button !== 0) return;
    if (this.greetingActive) this.switchFromGreeting();
    this.dragging = true;
    this.dragDistance = 0;
    this.lastPointer = { x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture?.(event.pointerId);
  }

  handlePointerMove(event) {
    if (!this.active || !this.dragging || !this.lastPointer) return;
    const dx = event.clientX - this.lastPointer.x;
    const dy = event.clientY - this.lastPointer.y;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    this.cameraYaw -= dx * 0.0042;
    this.cameraPitch = clamp(this.cameraPitch + dy * 0.003, 0.08, 0.78);
    this.lastPointer = { x: event.clientX, y: event.clientY };
  }

  handlePointerUp(event) {
    if (!this.active || !this.dragging) return;
    this.dragging = false;
    if (this.dragDistance < 8) {
      const clickedAction = this.getPointerAction(event);
      const action = clickedAction || this.hoveredAction;
      if (action === "nextDesktopProject") {
        this.showNextDesktopProject();
      } else if (action === "openDesktopProject") {
        this.openProject(this.getActiveDesktopProject());
      } else if (this.hoveredProject) {
        this.openProject(this.hoveredProject);
      }
    }
    this.canvas.releasePointerCapture?.(event.pointerId);
  }

  getPointerAction(event) {
    if (!this.actionMeshes.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects(this.actionMeshes, false);
    return intersections.length && intersections[0].distance < ACTION_INTERACTION_DISTANCE
      ? intersections[0].object.userData.action
      : null;
  }

  adjustCameraDistance(delta) {
    this.cameraDistance = clamp(
      this.cameraDistance + delta,
      this.cameraDistanceLimits.min,
      this.cameraDistanceLimits.max
    );
  }

  async load(onProgress) {
    if (this.loaded) {
      onProgress?.(1);
      return this;
    }
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      onProgress?.(0.02);
      const progressByUrl = {};
      const totalBytes = Object.values(MODEL_WEIGHTS).reduce((sum, value) => sum + value, 0);

      const report = () => {
        const loadedBytes = Object.entries(MODEL_WEIGHTS).reduce((sum, [url, weight]) => {
          return sum + weight * (progressByUrl[url] || 0);
        }, 0);
        onProgress?.(clamp(loadedBytes / totalBytes, 0.02, 0.99));
      };

      const loadOne = (url) => new Promise((resolve, reject) => {
        this.loader.load(url, (gltf) => {
          progressByUrl[url] = 1;
          report();
          resolve(gltf);
        }, (event) => {
          progressByUrl[url] = event.total ? event.loaded / event.total : Math.min(0.9, event.loaded / MODEL_WEIGHTS[url]);
          report();
        }, reject);
      });

      const [room, earth, greeting, walk, jog, portrait] = await Promise.all([
        loadOne(MODEL_URLS.room),
        loadOne(MODEL_URLS.earth),
        loadOne(MODEL_URLS.greeting),
        loadOne(MODEL_URLS.walk),
        loadOne(MODEL_URLS.jog),
        loadOne(MODEL_URLS.head).catch((error) => {
          console.warn("Using the original gallery avatar", error);
          return null;
        })
      ]);

      this.setupRoom(room.scene);
      this.rooms.room = room.scene;
      this.setRoom(room.scene);
      this.setupEarth(earth);
      this.setupPlayer(walk, jog, greeting);
      if (portrait) {
        for (const model of [this.greetingModel, this.slowModel, this.jogModel]) {
          replacePlayerHead(model, portrait.scene);
        }
      }
      this.createProjectFrames();
      this.loaded = true;
      onProgress?.(1);
      return this;
    })();

    try {
      return await this.loadingPromise;
    } catch (error) {
      this.loadingPromise = null;
      throw error;
    }
  }

  setupRoom(room, { alternate = false } = {}) {
    if (alternate) {
      room.traverse((child) => {
        if (hasMaterialNamed(child, "Skybox")) child.visible = false;
      });
    }

    room.updateMatrixWorld(true);
    let box = getVisibleMeshBounds(room);
    if (alternate) {
      room.scale.multiplyScalar(3);
    } else {
      const size = box.getSize(new THREE.Vector3());
      const horizontalSize = Math.max(size.x, size.z, 1);
      room.scale.multiplyScalar(24 / horizontalSize);
    }
    room.scale.multiplyScalar(scaleMultiplier);
    room.updateMatrixWorld(true);
    box = getVisibleMeshBounds(room);
    const floorAnchorBounds = alternate ? getMaterialBounds(room, "Floor_baked") : box;
    const anchorBounds = floorAnchorBounds.isEmpty() ? box : floorAnchorBounds;
    const center = anchorBounds.getCenter(new THREE.Vector3());
    room.position.x -= center.x;
    room.position.z -= center.z;
    room.position.y -= alternate ? anchorBounds.max.y : anchorBounds.min.y;
    room.updateMatrixWorld(true);

    room.traverse((child) => {
      if (!child.isMesh) return;
      child.receiveShadow = false;
      child.castShadow = false;
      if (child.material) {
        child.material.side = THREE.DoubleSide;
        child.material.needsUpdate = true;
      }
    });

    room.userData.roomBounds = getVisibleMeshBounds(room);
    const floor = alternate ? getMaterialBounds(room, "Floor_baked") : null;
    room.userData.floorLevel = room.userData.roomBounds.min.y;
    if (!alternate) {
      room.userData.floorLevel += clamp(room.userData.roomBounds.getSize(new THREE.Vector3()).y * 0.17, 0.72, 0.9);
    } else if (!floor.isEmpty()) {
      room.userData.floorLevel = floor.max.y;
    }
    this.scene.add(room);
  }

  setRoom(room) {
    this.room = room;
    if (room === this.rooms.art) {
      this.artCollision ??= buildArtCollision(room);
      this.collision = {
        floors: this.artCollision.floors,
        obstacles: [...this.artCollision.obstacles],
        // The floating globe clears the avatar but can obscure the camera.
        globe: new THREE.Sphere(new THREE.Vector3(-2, 3, -6.5), 1.35)
      };
      room.userData.floorLevel = artFloorAt(this.collision.floors, new THREE.Vector3(
        SCENE_CONFIG.art.playerX, room.userData.roomBounds.max.y, SCENE_CONFIG.art.playerZ
      ));
    } else {
      this.collision = null;
    }
    this.roomBounds = room.userData.roomBounds;
    this.floorLevel = room.userData.floorLevel;
    const roomSize = this.roomBounds.getSize(new THREE.Vector3());
    this.walkBounds = {
      minX: this.roomBounds.min.x + Math.min(1.4, roomSize.x * 0.08),
      maxX: this.roomBounds.max.x - Math.min(1.4, roomSize.x * 0.08),
      minZ: this.roomBounds.min.z + Math.min(1.4, roomSize.z * 0.08),
      maxZ: this.roomBounds.max.z - Math.min(1.4, roomSize.z * 0.08)
    };
  }

  setupEarth(gltf) {
    const earth = normalizeModel(gltf.scene, 2.45);
    const floor = this.floorLevel;
    earth.scale.multiplyScalar(2);
    earth.position.set(0, 0, 0);
    earth.updateMatrixWorld(true);
    const earthBounds = new THREE.Box3().setFromObject(earth);
    const earthCenter = earthBounds.getCenter(new THREE.Vector3());
    earth.position.set(-earthCenter.x, floor + 0.42 - earthBounds.min.y, -earthCenter.z);
    earth.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material.metalness = Math.min(0.42, child.material.metalness || 0);
        // 提升模型亮度：设置基础自发光
        child.material.emissive = new THREE.Color(0x3c3c3c);
        child.material.emissiveIntensity = 1.5;
        child.material.needsUpdate = true;

        // 隐藏模型自带的扁平底座/圆盘
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        const size = child.geometry.boundingBox.getSize(new THREE.Vector3());
        const heightRatio = size.y / Math.max(size.x, size.z, 0.001);
        if (heightRatio < 0.15 && size.y < 0.1) {
          child.visible = false;
        }
      }
    });
    // 为地球增加专用补光，集中在模型位置
    const earthFillLight = new THREE.PointLight(0xddeeff, 12, 10, 2);
    earthFillLight.position.set(2, 3, 2);
    earth.add(earthFillLight);
    this.scene.add(earth);
    this.earth = earth;
    this.earthOrigin = earth.position.clone();
    this.earthOrigin.y -= floor;
    this.earthMixer = new THREE.AnimationMixer(earth);
    if (gltf.animations[0]) this.earthMixer.clipAction(gltf.animations[0]).play();
  }

  applyEarthPlacement(roomConfig = this.currentRoomConfig) {
    if (!this.earth || !this.earthBaseTransform) return;
    if (roomConfig?.earthPosition) {
      this.earth.position.copy(roomConfig.earthPosition);
      this.earth.position.y = this.floorLevel + (roomConfig.earthFloorOffset ?? 0.42);
      this.earth.scale.copy(this.earthBaseTransform.scale).multiplyScalar(roomConfig.earthScale || 1);
      return;
    }
    this.earth.position.copy(this.earthBaseTransform.position);
    this.earth.scale.copy(this.earthBaseTransform.scale);
  }

  setupPlayer(walkGltf, jogGltf, greetingGltf) {
    this.player = new THREE.Group();
    this.greetingModel = normalizeModel(greetingGltf.scene, 1.76);
    this.slowModel = normalizeModel(walkGltf.scene, 1.76);
    this.jogModel = normalizeModel(jogGltf.scene, 1.76);
    this.player.add(this.greetingModel, this.slowModel, this.jogModel);
    this.player.scale.set(0.7, 0.7, 0.7);
    this.greetingModel.visible = true;
    this.slowModel.visible = false;
    this.jogModel.visible = false;
    // Start at center of the default room (room_diorama)
    this.player.position.set(0, this.floorLevel + 0.4, 0);
    this.scene.add(this.player);

    this.greetingMixer = new THREE.AnimationMixer(this.greetingModel);
    this.walkMixer = new THREE.AnimationMixer(this.slowModel);
    this.jogMixer = new THREE.AnimationMixer(this.jogModel);
    this.greetingAction = this.greetingMixer.clipAction(greetingGltf.animations[0]);
    this.walkAction = this.walkMixer.clipAction(walkGltf.animations[0]);
    this.jogAction = this.jogMixer.clipAction(jogGltf.animations[0]);
    this.greetingAction.play();
    this.walkAction.play();
    this.jogAction.play();
    this.walkAction.paused = true;
    this.jogAction.paused = true;
    this.currentMotion = "idle";
    this.greetingActive = true;
    this._showGreetingDialog();
    this.updateCameraPosition(1);
  }

  createProjectFrames() {
    const bounds = this.roomBounds;
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const floor = this.floorLevel;

    if (this.ringMode) {
      this.createProjectFramesRing(bounds, floor);
      return;
    }

    // The two inner wall faces in art_gallery.glb are at z=0.95 and z=7.04.
    const frameWidth = clamp(size.x * 0.12, 1.4, 1.8);
    const frameHeight = frameWidth * 0.625;
    const spacing = frameWidth + 0.18;
    const totalWidth = (this.projects.length - 1) * spacing;
    const startX = center.x - totalWidth;
    const wallZ = (bounds.min.z + bounds.max.z) / 2 + size.z * 0.35;
    const frontZ = this.collision ? 1.16 : wallZ - 6.6;
    const backZ = this.collision ? 6.85 : wallZ - 0.8;
    const frameY = floor + 1.55;
    const layout = this.currentRoomConfig?.projectFrameLayout || {};
    const defaultZOffset = layout.zOffset ?? -6.6;
    const lastTwoZOffset = layout.lastTwoZOffset + layout.zOffset/2 ?? -0.8;
    const lastTwoRotationY = layout.lastTwoRotationY ?? Math.PI;
    const xOffset = frameWidth * (layout.xOffsetFrameWidthFactor ?? 0);
    const firstFourXOffset = frameWidth * (layout.firstFourXOffsetFrameWidthFactor ?? 0);
    const lastTwoAxis = layout.lastTwoAxis || "x";
    const lastTwoZSpacing = spacing * (layout.lastTwoZSpacingFactor ?? 1);

    const N = this.projects.length;
    this.projects.forEach((project, index) => {
      const group = new THREE.Group();
      const isLastTwo = index >= N - 2;
      const extraGap = index > 0 && index < N - 2 ? spacing * 0.1 * index : 0;
      let frameX = startX + extraGap + (isLastTwo ? index - N + 2 : index) * spacing  + (index === N - 1 ? spacing * 0.5 : 0) + xOffset;
      let frameZ = wallZ + (isLastTwo ? lastTwoZOffset : defaultZOffset);
      if (!isLastTwo) frameX += firstFourXOffset;

      if (isLastTwo && lastTwoAxis === "z") {
        const lastTwoIndex = index - (N - 2);
        frameX = startX + xOffset;
        frameZ = wallZ + lastTwoZOffset + (lastTwoIndex - 0.5) * lastTwoZSpacing;
      }

      group.position.set(
        frameX,
        frameY,
        isLastTwo ? backZ : frontZ
      );
      group.rotation.y = isLastTwo ? lastTwoRotationY : 0;

      const backing = new THREE.Mesh(
        new THREE.BoxGeometry(frameWidth + 0.18, frameHeight + 0.18, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xb9c6d3, metalness: 0.8, roughness: 0.24 })
      );
      backing.position.z = -0.045;
      group.add(backing);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(frameWidth, frameHeight),
        new THREE.MeshBasicMaterial({ map: makeLabelTexture(project), color: 0xffffff, toneMapped: false })
      );
      screen.position.z = 0.012;
      screen.userData.project = project;
      screen.userData.baseScale = 1;
      group.add(screen);
      this.scene.add(group);
      if (this.collision) this.collision.obstacles.push({ bounds: new THREE.Box3().setFromObject(group) });
      this.frameMeshes.push(screen);
      this.frameGroups.push(group);
    });
  }

  async switchScene() {
    if (!this.active || this.switchButton.disabled) return;
    const nextIndex = (this.currentSceneIndex + 1) % this.sceneNames.length;
    const nextSceneName = this.sceneNames[nextIndex];
    let nextRoom = this.rooms[nextSceneName];
    if (!nextRoom) {
      this.switchButton.disabled = true;
      this.sceneName.textContent = "载入场景…";
      try {
        const gltf = await this.loader.loadAsync(MODEL_URLS[nextSceneName]);
        if (!this.active) {
          this.sceneName.textContent = SCENE_CONFIG[this.sceneNames[this.currentSceneIndex]].label;
          return;
        }
        nextRoom = gltf.scene;
        this.setupRoom(nextRoom, { alternate: nextSceneName === "round" });
        this.rooms[nextSceneName] = nextRoom;
      } catch (error) {
        console.warn("Unable to load the next gallery scene.", error);
        this.sceneName.textContent = this.active ? "载入失败，点击重试" : SCENE_CONFIG[this.sceneNames[this.currentSceneIndex]].label;
        return;
      } finally {
        this.switchButton.disabled = false;
      }
    }

    this.frameMeshes = [];
    this.frameGroups.forEach((group) => {
      this.scene.remove(group);
      group.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        object.material.map?.dispose();
        object.material.dispose();
      });
    });
    this.frameGroups = [];
    this.currentSceneIndex = nextIndex;
    Object.entries(this.rooms).forEach(([name, room]) => {
      room.visible = (name === nextSceneName);
    });

    this.setRoom(nextRoom);
    this.earth.position.copy(this.earthOrigin);
    if (this.collision) {
      // The origin straddles the ramp. Place the globe in the open lower hall.
      this.earth.position.x += this.collision.globe.center.x;
      this.earth.position.z += this.collision.globe.center.z;
    } else {
      this.earth.position.y += this.floorLevel;
    }

    this.renderer.toneMappingExposure = 0.92;
    this.createProjectFrames();

    const { playerX, playerZ, label } = SCENE_CONFIG[nextSceneName];
    this.player.position.set(
      clamp(playerX, this.walkBounds.minX, this.walkBounds.maxX),
      this.floorLevel + (this.collision ? 0 : 0.4),
      clamp(playerZ, this.walkBounds.minZ, this.walkBounds.maxZ)
    );
    this.sceneName.textContent = label;

    this.updateCameraPosition(1);
  }

  createProjectFramesRing(bounds, floor) {
    // Use the circular floor rather than the full model bounds. The imported
    // asset contains decorative geometry outside the room, which otherwise
    // pushes the project frames beyond the wall.
    const floorBounds = getMaterialBounds(this.room, "Floor_baked");
    const layoutBounds = floorBounds.isEmpty() ? bounds : floorBounds;
    const size = layoutBounds.getSize(new THREE.Vector3());
    const center = layoutBounds.getCenter(new THREE.Vector3());
    const roomRadius = Math.min(size.x, size.z) * 0.5;
    // The alternate room is shown at 3x its source scale. Keep the posters
    // proportionate to that space so they remain legible from the entrance.
    const frameWidth = clamp(roomRadius * 0.18, 3.2, 4.6);
    const frameHeight = frameWidth * 0.625;
    // Pull the posters far enough inside the wall to avoid being hidden by the
    // baked wall/frame geometry while still reading as a wall-side display.
    const radius = Math.max(frameWidth, roomRadius * 0.5);
    const arcCenter = Math.PI;
    const arcSpan = Math.PI * 0.62;
    const facingTarget = this.player?.position || center;

    this.projects.forEach((project, index) => {
      const group = new THREE.Group();
      const progress = this.projects.length > 1 ? index / (this.projects.length - 1) : 0.5;
      const angle = arcCenter - arcSpan * 0.5 + progress * arcSpan;
      const posX = center.x + Math.sin(angle) * radius;
      const posZ = center.z + Math.cos(angle) * radius;
      group.position.set(posX, floor + 1.55, posZ);
      group.lookAt(facingTarget.x, group.position.y, facingTarget.z);

      const backing = new THREE.Mesh(
        new THREE.BoxGeometry(frameWidth + 0.18, frameHeight + 0.18, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xb9c6d3, metalness: 0.8, roughness: 0.24 })
      );
      backing.position.z = -0.045;
      group.add(backing);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(frameWidth, frameHeight),
        new THREE.MeshBasicMaterial({
          map: makeLabelTexture(project),
          color: 0xffffff,
          side: THREE.DoubleSide,
          toneMapped: false
        })
      );
      screen.position.z = 0.012;
      screen.userData.project = project;
      screen.userData.baseScale = 1;
      group.add(screen);
      this.scene.add(group);
      this.frameMeshes.push(screen);
      this.frameGroups.push(group);
    });
  }

  activate() {
    if (!this.loaded) return;
    this.active = true;
    if (!this.switchButton.disabled) this.sceneName.textContent = SCENE_CONFIG[this.sceneNames[this.currentSceneIndex]].label;
    if (this.reducedMotion && this.greetingActive) this.switchFromGreeting();
    this.resize();
    this.renderer.setClearColor(0x06090d, 1);
    this.renderer.toneMappingExposure = 0.92;
    this.canvas.style.cursor = "grab";
    this.syncFrames();
  }

  deactivate() {
    this.active = false;
    this.syncFrames();
    this.keys.clear();
    this.joystick.set(0, 0);
    this.hoveredProject = null;
    this.hoveredAction = null;
    this.canvas.style.cursor = "default";
    this.onFocusProject?.(null);
  }

  setInView(inView) {
    this.inView = inView;
    this.syncFrames();
  }

  syncFrames() {
    if (this.active && this.inView) {
      if (!this.frame) {
        this.clock.start();
        this.frame = window.requestAnimationFrame(this.animate);
      }
    } else {
      window.cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  openProject(project) {
    if (!project?.url) return;
    window.open(project.url, "_blank", "noopener,noreferrer");
  }

  _showGreetingDialog() {
    const el = document.getElementById("gallery-greeting");
    if (!el) return;
    this._greetingTimer && clearTimeout(this._greetingTimer);
    el.classList.add("is-visible");
    this._greetingTimer = setTimeout(() => this._hideGreetingDialog(), 10000);
  }

  _hideGreetingDialog() {
    const el = document.getElementById("gallery-greeting");
    if (!el) return;
    this._greetingTimer && clearTimeout(this._greetingTimer);
    el.classList.remove("is-visible");
  }

  switchFromGreeting() {
    if (!this.greetingActive) return;
    this.greetingActive = false;
    this.greetingAction.paused = true;
    this.greetingModel.visible = false;
    this.slowModel.visible = true;
    this.walkAction.paused = true;
    this.walkMixer.update(0);
    this._hideGreetingDialog();
  }

  setMotion(moving, running) {
    const next = moving ? (running ? "jog" : "walk") : "idle";
    if (next === this.currentMotion) return;
    this.currentMotion = next;
    if (next === "jog") {
      this.slowModel.visible = false;
      this.jogModel.visible = true;
      this.jogAction.paused = false;
    } else {
      this.slowModel.visible = true;
      this.jogModel.visible = false;
      this.walkAction.paused = next === "idle";
      if (next === "idle") {
        this.walkAction.reset().play();
        this.walkAction.paused = true;
      }
    }
  }

  updateMovement(delta) {
    if (!this.player) return;
    const input = new THREE.Vector2(
      (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0) + this.joystick.x,
      (this.keys.has("KeyW") ? 1 : 0) - (this.keys.has("KeyS") ? 1 : 0) + this.joystick.y
    );
    if (input.lengthSq() > 1) input.normalize();
    const moving = input.lengthSq() > 0.012;
    const running = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.mobileRunning;

    this.setMotion(moving, running);

    if (moving) {
      const forward = new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
      const right = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
      const direction = forward.multiplyScalar(input.y).add(right.multiplyScalar(input.x)).normalize();
      const speed = running ? 4.15 : 2.15;
      const next = this.player.position.clone().addScaledVector(direction, speed * delta);
      next.x = clamp(next.x, this.walkBounds.minX, this.walkBounds.maxX);
      next.z = clamp(next.z, this.walkBounds.minZ, this.walkBounds.maxZ);

      if (this.collision) moveInArtGallery(this.player.position, next, this.collision);
      else this.player.position.copy(next);
      const targetYaw = Math.atan2(direction.x, direction.z);
      let angleDifference = targetYaw - this.player.rotation.y;
      angleDifference = Math.atan2(Math.sin(angleDifference), Math.cos(angleDifference));
      this.player.rotation.y += angleDifference * Math.min(1, delta * 10);
    }

    if (!this.walkAction.paused) this.walkMixer.update(delta);
    if (this.jogModel.visible) this.jogMixer.update(delta);
  }

  updateCameraPosition(delta) {
    if (!this.player) return;
    const target = this.player.position.clone().add(new THREE.Vector3(0, 1.62, 0));
    const horizontalDistance = Math.cos(this.cameraPitch) * this.cameraDistance;
    const desired = target.clone().add(new THREE.Vector3(
      Math.sin(this.cameraYaw) * horizontalDistance,
      Math.sin(this.cameraPitch) * this.cameraDistance + 0.35,
      Math.cos(this.cameraYaw) * horizontalDistance
    ));
    const damping = 1 - Math.exp(-Math.max(0.001, delta) * 8);
    this.camera.position.lerp(desired, damping);
    if (this.collision) constrainArtCamera(this.camera, target, this.collision);
    this.camera.lookAt(target);
  }

  updateProjectFocus() {
    this.raycaster.setFromCamera(this.centerPointer, this.camera);
    const actionIntersections = this.raycaster.intersectObjects(this.actionMeshes, false);
    const nextAction = actionIntersections.length && actionIntersections[0].distance < ACTION_INTERACTION_DISTANCE
      ? actionIntersections[0].object.userData.action
      : null;
    const intersections = this.raycaster.intersectObjects(this.frameMeshes, false);
    const next = !nextAction && intersections.length && intersections[0].distance < 9
      ? intersections[0].object.userData.project
      : null;
    const focusProject = next || (nextAction === "openDesktopProject" ? this.getActiveDesktopProject() : null);
    if (next === this.hoveredProject && nextAction === this.hoveredAction) return;
    this.hoveredProject = next;
    this.hoveredAction = nextAction;
    this.frameMeshes.forEach((mesh) => {
      const focused = mesh.userData.project === next;
      mesh.scale.setScalar(focused ? 1.035 : 1);
      mesh.material.color.set(focused ? 0xffffff : 0xdce5ee);
    });
    this.actionMeshes.forEach((mesh) => {
      const focused = mesh.userData.action === nextAction;
      mesh.scale.setScalar(focused ? 1.22 : 1);
      if (mesh.material?.color) mesh.material.color.set(focused ? 0xffffff : 0x75e7ef);
    });
    this.canvas.style.cursor = next || nextAction ? "pointer" : (this.dragging ? "grabbing" : "grab");
    this.onFocusProject?.(focusProject);
  }

  resize() {
    if (!this.camera) return;
    const width = this.canvas.parentElement.clientWidth;
    const height = this.canvas.parentElement.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.active) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 700 ? 1.25 : 1.65));
      this.renderer.setSize(width, height, false);
    }
  }

  animate() {
    this.frame = window.requestAnimationFrame(this.animate);
    const delta = Math.min(0.05, this.clock.getDelta());
    if (this.greetingActive) this.greetingMixer.update(delta);
    this.updateMovement(delta);
    this.updateCameraPosition(delta);
    if (!this.reducedMotion) {
      this.earthMixer?.update(delta);
      if (this.earth && !this.earthMixer?._actions?.length) this.earth.rotation.y += delta * 0.08;
    }
    this.updateProjectFocus();
    this.updateCoords();
    this.updateGreetingDialogPosition();
    this.renderer.render(this.scene, this.camera);
  }

  updateCoords() {
    const el = document.getElementById("gallery-coords");
    if (!el || !this.player) return;
    const formatVec = (label, vector) => {
      return `${label} x ${vector.x.toFixed(2)} y ${vector.y.toFixed(2)} z ${vector.z.toFixed(2)}`;
    };
    const playerScale = this.player.scale.x.toFixed(2);
    el.textContent = [
      `scene ${this.roomSceneIndex + 1} / ${this.roomScenes.length}`,
      formatVec("player", this.player.position),
      formatVec("camera", this.camera.position),
      `yaw ${this.cameraYaw.toFixed(2)} pitch ${this.cameraPitch.toFixed(2)}`,
      `zoom ${this.cameraDistance.toFixed(2)} min ${this.cameraDistanceLimits.min.toFixed(2)} max ${this.cameraDistanceLimits.max.toFixed(2)}`,
      `playerScale ${playerScale}`
    ].join("\n");
  }

  updateGreetingDialogPosition() {
    const el = document.getElementById("gallery-greeting");
    if (!el || !this.greetingActive || !this.player) return;
    const worldPos = new THREE.Vector3();
    this.player.getWorldPosition(worldPos);
    worldPos.y += 1.0;
    const projected = worldPos.clone().project(this.camera);
    const w = this.canvas.offsetWidth;
    const h = this.canvas.offsetHeight;
    const sx = (projected.x * 0.5 + 0.5) * w;
    const sy = (-projected.y * 0.5 + 0.5) * h;
    if (projected.z > 1 || sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) {
      el.classList.remove("is-visible");
      return;
    }
    el.style.left = `${sx + 24}px`;
    el.style.top = `${sy - 24}px`;
    el.style.right = "auto";
    el.style.transform = "translateY(-50%)";
    if (!el.classList.contains("is-visible")) el.classList.add("is-visible");
  }
}
