import * as THREE from "../vendor/three.module.min.js";

const SHANGHAI = { lat: 31.2304, lon: 121.4737 };
const FRONT_VECTOR = new THREE.Vector3(0, 0, 1);
const HOME_ROTATION = -0.36;

function easeInOutCubic(value) {
  return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function sphericalPosition(lat, lon, radius = 1.52) {
  const phi = THREE.MathUtils.degToRad(lat);
  const theta = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(
    radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.sin(phi),
    radius * Math.cos(phi) * Math.cos(theta)
  );
}

function seededRandom(seed) {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export class DigitalPlanet {
  constructor(host, projects, onMarkerPosition, onPortalPosition) {
    this.host = host;
    this.projects = projects;
    this.onMarkerPosition = onMarkerPosition;
    this.onPortalPosition = onPortalPosition;
    this.markerPositions = new Map();
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.mobileLayout = window.matchMedia("(max-width: 900px)");
    this.selectedProject = null;
    this.cameraProgress = 0;
    this.targetCameraProgress = 0;
    this.targetRotation = HOME_ROTATION;
    this.targetRotationX = 0;
    this.cameraZoom = 1;
    this.targetCameraZoom = 1;
    this.pointerPaused = false;
    this.draggingPlanet = false;
    this.elapsed = 0;
    this.active = true;
    this.inView = true;
    this.frame = 0;
    this.portalMode = false;
    this.portalProgress = 0;
    this.portalCallback = null;
    this.basePlanetScale = 1;
    this.lastTime = null;
    this.viewportWidth = window.innerWidth;
    this.viewportHeight = window.innerHeight;
    this.markerWorld = new THREE.Vector3();
    this.markerProjected = new THREE.Vector3();
    this.markerViewDirection = new THREE.Vector3();
    this.animate = this.animate.bind(this);
    this.resize = this.resize.bind(this);
    this.handlePlanetPointerDown = this.handlePlanetPointerDown.bind(this);
    this.handlePlanetPointerMove = this.handlePlanetPointerMove.bind(this);
    this.handlePlanetPointerUp = this.handlePlanetPointerUp.bind(this);
    this.handlePlanetWheel = this.handlePlanetWheel.bind(this);
    this.handlePlanetKeyDown = this.handlePlanetKeyDown.bind(this);
  }

  initialize() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(39, window.innerWidth / window.innerHeight, 0.1, 60);
    this.renderer = new THREE.WebGLRenderer({
      antialias: window.devicePixelRatio <= 1.5,
      alpha: true,
      powerPreference: "low-power"
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cursor = "grab";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.addEventListener("pointerdown", this.handlePlanetPointerDown);
    window.addEventListener("pointermove", this.handlePlanetPointerMove);
    window.addEventListener("pointerup", this.handlePlanetPointerUp);
    window.addEventListener("pointercancel", this.handlePlanetPointerUp);
    this.renderer.domElement.addEventListener("wheel", this.handlePlanetWheel, { passive: false });
    window.addEventListener("keydown", this.handlePlanetKeyDown);

    this.scene.add(new THREE.HemisphereLight(0x8bb8c2, 0x020608, 0.95));
    const keyLight = new THREE.DirectionalLight(0x9dd9e3, 2.5);
    keyLight.position.set(-3, 4, 5);
    this.scene.add(keyLight);
    const warmLight = new THREE.PointLight(0xffad65, 1.6, 8);
    warmLight.position.set(-1.8, -1.4, 3.6);
    this.scene.add(warmLight);

    this.createStars();
    this.createPlanet();
    this.resize();
    new ResizeObserver(this.resize).observe(this.host);
    this.updateCamera(0);
    this.updateMarkers();
    this.renderer.render(this.scene, this.camera);
    this.requestFrame();
  }

  createStars() {
    const positions = [];
    const colors = [];
    const color = new THREE.Color();
    for (let index = 0; index < 430; index += 1) {
      const radius = 8 + seededRandom(index) * 15;
      const theta = seededRandom(index + 1400) * Math.PI * 2;
      const phi = Math.acos(2 * seededRandom(index + 2900) - 1);
      positions.push(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      );
      color.set(index % 11 === 0 ? 0xffb06b : 0x8deff4);
      colors.push(color.r, color.g, color.b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.starField = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 0.018,
      transparent: true,
      opacity: 0.58,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    this.scene.add(this.starField);
  }

  createPlanet() {
    this.planetGroup = new THREE.Group();
    this.planetGroup.rotation.y = HOME_ROTATION;
    this.scene.add(this.planetGroup);
    this.projects.forEach((project) => {
      this.markerPositions.set(project.id, sphericalPosition(project.lat, project.lon));
    });

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.46, 48, 32),
      new THREE.MeshPhongMaterial({
        color: 0x0d2831,
        emissive: 0x030a10,
        shininess: 26
      })
    );
    this.planetGroup.add(core);

    this.planetGroup.add(new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.475, 3),
      new THREE.MeshBasicMaterial({
        color: 0x4fced7,
        wireframe: true,
        transparent: true,
        opacity: 0.09,
        depthWrite: false
      })
    ));

    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.56, 40, 24),
      new THREE.ShaderMaterial({
        uniforms: { glowColor: { value: new THREE.Color(0x54e8f2) } },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vPosition;
          void main() {
            vNormal = normalize(normalMatrix * normal);
            vPosition = (modelViewMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * vec4(vPosition, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 glowColor;
          varying vec3 vNormal;
          varying vec3 vPosition;
          void main() {
            float facing = abs(dot(normalize(vNormal), normalize(-vPosition)));
            float rim = exp2(-7.0 * facing) * smoothstep(0.0, 0.13, facing);
            gl_FragColor = vec4(glowColor, rim * 0.36);
          }
        `,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false
      })
    );
    this.planetGroup.add(atmosphere);
    this.createGridLines();
    this.createSurfacePoints();
    this.createArcs();
    this.createShanghaiPortal();

    const orbit = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 96 }, (_, index) => {
          const angle = index / 96 * Math.PI * 2;
          return new THREE.Vector3(Math.cos(angle) * 1.88, Math.sin(angle) * 1.88, 0);
        })
      ),
      new THREE.LineBasicMaterial({ color: 0x7ed0da, transparent: true, opacity: 0.25, depthWrite: false })
    );
    orbit.rotation.x = Math.PI / 2.7;
    orbit.rotation.y = Math.PI / 5;
    this.orbit = orbit;
    this.scene.add(orbit);
  }

  createGridLines() {
    const material = new THREE.LineBasicMaterial({
      color: 0x56dce5,
      transparent: true,
      opacity: 0.1,
      depthWrite: false
    });
    const segments = [];
    const addLine = (positionAt) => {
      let previous = positionAt(0);
      for (let index = 1; index <= 64; index += 1) {
        const next = positionAt(index / 64);
        segments.push(previous, next);
        previous = next;
      }
    };
    for (const latitude of [-60, -30, 0, 30, 60]) {
      addLine((fraction) => sphericalPosition(latitude, fraction * 360, 1.48));
    }
    for (let longitude = 0; longitude < 360; longitude += 30) {
      addLine((fraction) => sphericalPosition(fraction * 180 - 90, longitude, 1.48));
    }
    this.planetGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segments), material));
  }

  createSurfacePoints() {
    const positions = [];
    const colors = [];
    const color = new THREE.Color();
    const count = this.mobileLayout.matches ? 1800 : 2900;
    for (let index = 0; index < count; index += 1) {
      const y = 1 - (index / (count - 1)) * 2;
      const ringRadius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = Math.PI * (3 - Math.sqrt(5)) * index;
      const lon = Math.atan2(Math.cos(theta) * ringRadius, Math.sin(theta) * ringRadius);
      const lat = Math.asin(y);
      const mask = Math.sin(lon * 3.1 + Math.sin(lat * 5.2)) + Math.sin(lat * 7.3 - lon * 1.7) + Math.cos(lon * 8.4) * 0.45;
      if (mask < -0.25 && index % 4 !== 0) continue;
      const radius = 1.505 + seededRandom(index + 6200) * 0.018;
      positions.push(
        Math.sin(theta) * ringRadius * radius,
        y * radius,
        Math.cos(theta) * ringRadius * radius
      );
      color.set(mask > 1.52 ? 0xfdb278 : 0x86dce4);
      const intensity = 0.55 + seededRandom(index + 8700) * 0.45;
      colors.push(color.r * intensity, color.g * intensity, color.b * intensity);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.pointCloud = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: window.innerWidth < 700 ? 0.016 : 0.013,
      transparent: true,
      opacity: 0.86,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    this.planetGroup.add(this.pointCloud);
  }

  createArcs() {
    const pairs = [[0, 1], [1, 2], [0, 4], [4, 3], [3, 5], [5, 2], [0, 3]];
    const material = new THREE.LineBasicMaterial({
      color: 0x4ee8f1,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const segments = [];
    pairs.forEach(([fromIndex, toIndex]) => {
      if (!this.projects[fromIndex] || !this.projects[toIndex]) return;
      const start = this.markerPositions.get(this.projects[fromIndex].id);
      const end = this.markerPositions.get(this.projects[toIndex].id);
      const middle = start.clone().add(end).normalize().multiplyScalar(1.91);
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
      const points = curve.getPoints(24);
      for (let index = 1; index < points.length; index += 1) {
        segments.push(points[index - 1], points[index]);
      }
    });
    this.planetGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segments), material));
  }

  createShanghaiPortal() {
    const surfaceNormal = sphericalPosition(SHANGHAI.lat, SHANGHAI.lon, 1).normalize();
    const surfacePoint = surfaceNormal.clone().multiplyScalar(1.515);
    const height = 0.3;
    this.portalAnchor = surfaceNormal.clone().multiplyScalar(2.08);
    this.portalGroup = new THREE.Group();
    this.portalGroup.position.copy(surfacePoint.clone().addScaledVector(surfaceNormal, height * 0.5));
    this.portalGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), surfaceNormal);

    // Keep the portal beam close to a column. A wide cone reads as a searchlight
    // once it is projected against the globe, while the reference uses a narrow
    // shaft that only opens up slightly where it meets the surface.
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.03, height, 32, 1, true),
      new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          silverA: { value: new THREE.Color(0xffffff) },
          silverB: { value: new THREE.Color(0x8e9fb5) }
        },
        vertexShader: `
          varying float vHeight;
          varying vec3 vWorldPosition;
          void main() {
            vHeight = clamp(0.5 - position.y / ${height.toFixed(2)}, 0.0, 1.0);
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorldPosition = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: `
          uniform float time;
          uniform vec3 silverA;
          uniform vec3 silverB;
          varying float vHeight;
          varying vec3 vWorldPosition;
          void main() {
            float shimmer = 0.9 + sin(time * 2.4 + vWorldPosition.y * 12.0) * 0.1;
            float endFade = smoothstep(0.0, 0.16, vHeight);
            vec3 color = mix(silverB, silverA, vHeight * 0.82) * shimmer;
            float alpha = mix(0.08, 0.38, vHeight) * endFade;
            gl_FragColor = vec4(color, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      })
    );
    this.portalCone = cone;
    this.portalGroup.add(cone);

    const beamGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.052, height * 1.01, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x7bddea,
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      })
    );
    this.portalGroup.add(beamGlow);

    const beamCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.009, height * 1.04, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf8fbff,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.portalGroup.add(beamCore);

    const spot = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf7fbff,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      })
    );
    spot.position.copy(surfacePoint.clone().addScaledVector(surfaceNormal, 0.014));
    spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), surfaceNormal);
    this.planetGroup.add(spot);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xe8effa,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    this.portalRings = [];
    [0.052, 0.066].forEach((radius, index) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.84, radius, 48), ringMaterial.clone());
      ring.material.color.setHex(index === 0 ? 0x8df5ff : 0xffb45f);
      ring.material.opacity = index === 0 ? 0.82 : 0.34;
      ring.position.copy(surfacePoint.clone().addScaledVector(surfaceNormal, 0.012 + index * 0.008));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), surfaceNormal);
      ring.userData.phase = index * Math.PI;
      this.portalRings.push(ring);
      this.planetGroup.add(ring);
    });
    this.planetGroup.add(this.portalGroup);
  }

  select(project) {
    this.selectedProject = project;
    this.targetCameraProgress = 1;
    const difference = -THREE.MathUtils.degToRad(project.lon) - this.planetGroup.rotation.y;
    this.targetRotation = this.planetGroup.rotation.y + Math.atan2(Math.sin(difference), Math.cos(difference));
    this.targetRotationX = THREE.MathUtils.degToRad(project.lat);
    this.requestFrame();
  }

  clearSelection() {
    this.selectedProject = null;
    this.targetCameraProgress = 0;
    this.requestFrame();
  }

  setPointerPaused(paused) {
    this.pointerPaused = paused;
  }

  handlePlanetWheel(event) {
    if (!this.active || this.portalMode || event.ctrlKey) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.viewportHeight : 1;
    this.adjustZoom(THREE.MathUtils.clamp(event.deltaY * units * 0.0007, -0.13, 0.13));
  }

  adjustZoom(change) {
    this.targetCameraZoom = THREE.MathUtils.clamp(this.targetCameraZoom + change, 0.78, 1.28);
    this.requestFrame();
  }

  resetView() {
    const difference = HOME_ROTATION - this.planetGroup.rotation.y;
    this.targetRotation = this.planetGroup.rotation.y + Math.atan2(Math.sin(difference), Math.cos(difference));
    this.targetRotationX = 0;
    this.targetCameraZoom = 1;
    this.requestFrame();
  }

  handlePlanetKeyDown(event) {
    if (!this.active || this.portalMode || event.ctrlKey || event.metaKey || event.altKey) return;
    let zoomDelta = 0;
    if (["Equal", "NumpadAdd"].includes(event.code)) zoomDelta = -0.08;
    if (["Minus", "NumpadSubtract"].includes(event.code)) zoomDelta = 0.08;
    if (!zoomDelta) return;
    event.preventDefault();
    this.adjustZoom(zoomDelta);
  }

  handlePlanetPointerDown(event) {
    if (!this.active || this.portalMode || this.selectedProject || event.button !== 0 || !event.isPrimary) return;
    this.draggingPlanet = true;
    this.lastPlanetPointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
    this.renderer.domElement.style.cursor = "grabbing";
    this.renderer.domElement.setPointerCapture?.(event.pointerId);
  }

  handlePlanetPointerMove(event) {
    if (!this.draggingPlanet || event.pointerId !== this.lastPlanetPointer.id) return;
    const dx = event.clientX - this.lastPlanetPointer.x;
    const dy = event.clientY - this.lastPlanetPointer.y;
    this.targetRotation += dx * 0.0062;
    this.targetRotationX = THREE.MathUtils.clamp(this.targetRotationX + dy * 0.0048, -0.9, 0.9);
    this.lastPlanetPointer.x = event.clientX;
    this.lastPlanetPointer.y = event.clientY;
    this.requestFrame();
  }

  handlePlanetPointerUp(event) {
    if (!this.draggingPlanet || event.pointerId !== this.lastPlanetPointer.id) return;
    this.draggingPlanet = false;
    this.lastPlanetPointer = null;
    this.renderer.domElement.style.cursor = "grab";
    if (this.renderer.domElement.hasPointerCapture(event.pointerId)) {
      this.renderer.domElement.releasePointerCapture(event.pointerId);
    }
  }

  setActive(active) {
    this.active = active;
    this.renderer.domElement.style.cursor = active ? "grab" : "default";
    if (active) this.resize();
    this.syncFrames();
  }

  setInView(inView) {
    this.inView = inView;
    this.syncFrames();
  }

  syncFrames() {
    if (this.active && this.inView) {
      this.requestFrame();
    } else {
      window.cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.lastTime = null;
    }
  }

  requestFrame() {
    if (this.active && this.inView && !this.frame) {
      this.frame = window.requestAnimationFrame(this.animate);
    }
  }

  enterPortal(onComplete) {
    if (this.portalMode) return;
    if (this.reducedMotion) {
      onComplete();
      return;
    }
    this.selectedProject = null;
    this.portalMode = true;
    this.portalProgress = 0;
    this.portalStart = this.elapsed;
    this.portalStartQuaternion = this.planetGroup.quaternion.clone();
    const localNormal = sphericalPosition(SHANGHAI.lat, SHANGHAI.lon, 1).normalize();
    this.portalTargetQuaternion = new THREE.Quaternion().setFromUnitVectors(localNormal, FRONT_VECTOR);
    this.portalCallback = onComplete;
    this.requestFrame();
  }

  resetPortal() {
    this.portalMode = false;
    this.portalProgress = 0;
    this.portalCallback = null;
    this.cameraProgress = 0;
    this.targetCameraProgress = 0;
    this.planetGroup.scale.setScalar(this.basePlanetScale);
    this.resetView();
    this.planetGroup.rotation.set(0, this.targetRotation, 0);
    this.renderer.toneMappingExposure = 1.15;
    this.setActive(true);
  }

  updateCamera(delta) {
    const zoomDamping = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 10);
    this.cameraZoom += (this.targetCameraZoom - this.cameraZoom) * zoomDamping;
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    const mobile = this.mobileLayout.matches;
    if (this.portalMode) {
      const progress = easeInOutCubic(this.portalProgress);
      const startRadius = 5.55 * this.cameraZoom;
      const radius = THREE.MathUtils.lerp(startRadius, mobile ? 2.65 : 2.4, progress);
      const orbitAngle = Math.sin(progress * Math.PI) * THREE.MathUtils.degToRad(mobile ? 7 : 18);
      this.camera.view.offsetX = (mobile ? 0 : width * 0.17) * (1 - progress);
      this.camera.view.offsetY = (mobile ? height * 0.175 : 0) * (1 - progress);
      this.camera.updateProjectionMatrix();
      this.camera.position.set(Math.sin(orbitAngle) * radius, THREE.MathUtils.lerp(0.05, 0.15, progress), Math.cos(orbitAngle) * radius);
      this.camera.lookAt(0, 0, 0);
      return;
    }
    const damping = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 2.8);
    this.cameraProgress += (this.targetCameraProgress - this.cameraProgress) * damping;
    const progress = 1 - Math.pow(1 - Math.min(1, Math.max(0, this.cameraProgress)), 3);
    const radius = 5.55 * this.cameraZoom * (1 + progress * 0.1);
    this.camera.position.set(0, 0.05, radius);
    this.camera.lookAt(0, 0, 0);
  }

  updateMarkers() {
    this.planetGroup.updateMatrixWorld(true);
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    this.projects.forEach((project) => {
      const world = this.markerWorld.copy(this.markerPositions.get(project.id)).applyMatrix4(this.planetGroup.matrixWorld);
      const visibility = this.markerViewDirection.copy(this.camera.position).sub(world).normalize()
        .dot(this.markerProjected.copy(world).normalize());
      const projected = this.markerProjected.copy(world).project(this.camera);
      this.onMarkerPosition(project.id, {
        x: (projected.x * 0.5 + 0.5) * width,
        y: (-projected.y * 0.5 + 0.5) * height,
        visibility,
        inView: visibility > -0.02 && projected.z < 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1
      });
    });
    if (this.portalAnchor && this.onPortalPosition) {
      const world = this.markerWorld.copy(this.portalAnchor).applyMatrix4(this.planetGroup.matrixWorld);
      const visibility = this.markerViewDirection.copy(this.camera.position).sub(world).normalize()
        .dot(this.markerProjected.copy(world).normalize());
      const projected = this.markerProjected.copy(world).project(this.camera);
      this.onPortalPosition({
        x: (projected.x * 0.5 + 0.5) * width,
        y: (-projected.y * 0.5 + 0.5) * height,
        visibility,
        inView: visibility > -0.02 && projected.z < 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && !this.portalMode
      });
    }
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;
    const mobile = this.mobileLayout.matches;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.setViewOffset(width, height, mobile ? 0 : width * 0.17, mobile ? height * 0.175 : 0, width, height);
    this.basePlanetScale = mobile ? Math.min(0.56, width * 1.08 / height) : Math.min(1, width / height);
    if (!this.portalMode) this.planetGroup.scale.setScalar(this.basePlanetScale);
    this.orbit.scale.setScalar(this.basePlanetScale);
    if (this.active) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.25 : 1.5));
      this.renderer.setSize(width, height, false);
      this.requestFrame();
    }
  }

  animate(time) {
    this.frame = 0;
    const interval = time - (this.lastTime ?? time - 16.7);
    if (!this.draggingPlanet && !this.selectedProject && !this.portalMode && !this.reducedMotion &&
        this.lastTime !== null && interval < 30) {
      this.requestFrame();
      return;
    }
    const delta = Math.min(0.05, interval / 1000);
    this.lastTime = time;
    this.elapsed += delta;
    if (this.portalMode) {
      this.portalProgress = this.reducedMotion ? 1 : Math.min(1, (this.elapsed - this.portalStart) / 2.15);
      const eased = easeInOutCubic(this.portalProgress);
      this.planetGroup.quaternion.slerpQuaternions(this.portalStartQuaternion, this.portalTargetQuaternion, eased);
      // Keep the approach readable instead of letting the planet blow out into a
      // full-screen white cut. The final exposure also matches the gallery so
      // both scenes share the same dark, cool-toned visual range.
      this.planetGroup.scale.setScalar(this.basePlanetScale * THREE.MathUtils.lerp(1, 2.35, eased));
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.15, 0.92, eased);
      if (this.portalProgress >= 1 && this.portalCallback) {
        const callback = this.portalCallback;
        this.portalCallback = null;
        callback();
      }
    }
    if (!this.portalMode) {
      if (!this.selectedProject && !this.pointerPaused && !this.draggingPlanet && !this.reducedMotion) {
        this.targetRotation += delta * 0.045;
      }
      const damping = this.reducedMotion ? 1 : 1 - Math.exp(-delta * (this.selectedProject ? 5.5 : 12));
      this.planetGroup.rotation.y += (this.targetRotation - this.planetGroup.rotation.y) * damping;
      this.planetGroup.rotation.x += (this.targetRotationX - this.planetGroup.rotation.x) * damping;
    }
    if (!this.reducedMotion) {
      this.portalCone.material.uniforms.time.value = this.elapsed;
      this.portalRings.forEach((ring, index) => {
        const pulse = 0.86 + ((Math.sin(this.elapsed * 2 + ring.userData.phase) + 1) * 0.14);
        ring.scale.setScalar(pulse);
        ring.material.opacity = 0.32 + (1 - index * 0.12) * (Math.sin(this.elapsed * 1.7 + ring.userData.phase) + 1) * 0.18;
      });
    }
    this.updateCamera(delta);
    this.updateMarkers();
    this.renderer.render(this.scene, this.camera);
    if (!this.reducedMotion) this.requestFrame();
  }
}
