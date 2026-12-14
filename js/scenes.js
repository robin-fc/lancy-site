import * as T from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { replacePlayerHead } from "./portrait.js";
import { createStudio } from "./studio.js";

const { lerp, smoothstep } = T.MathUtils;
const vector = (x, y, z) => new T.Vector3(x, y, z);

// Aim a limb in world space, preserving the rig's local axes and skin weights.
function aim(bone, direction) {
  const child = bone.children.find(node => node.name.includes("Finger1_")) || bone.children[0];
  const from = child.getWorldPosition(vector()).sub(bone.getWorldPosition(vector())).normalize();
  const rotation = new T.Quaternion().setFromUnitVectors(from, direction.normalize());
  const parent = bone.parent.getWorldQuaternion(new T.Quaternion());
  bone.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
}

// The waving rig splits vertices at UV seams. Match the bind-pose landmarks
// on both sides so the shirt and neck retain identical skinning at the seam.
function fitNeck(body, collar, chin) {
  const { position, normal, uv } = body.geometry.attributes;
  // Original |x|, y, z (cm) followed by the fitted half-profile.
  const landmarks = [
    // Shirt opening, front to back
    [0, 148.1, 3.5, 0, collar - 2, 3.8],
    [4.8, 149, 2.4, 4.3, collar - 1.3, 2.6],
    [6.3, 151, 1.4, 6.3, collar, .4],
    [6.3, 155, -3.9, 6.7, collar + 1.4, -4],
    [3.9, 156.7, -8, 4.5, collar + 2.1, -8.4],
    [0, 156.8, -8.3, 0, collar + 2.4, -9.5],
    // Neck and underside of the jaw
    [0, 150.7, 2.9, 0, collar + 1, 3.4],
    [0, 153.6, 2.1, 0, chin - 2, 3.6],
    [3.5, 155.8, .5, 4.5, chin - 1.5, 1.8],
    [0, 157.1, 5.3, 0, chin + 2, 5.3],
    [2.1, 157.3, 4.6, 2.5, chin + 2, 4.6],
    [4.4, 159.7, 2.6, 4.4, chin + 4, 2.6],
    [5.5, 159.5, -2.5, 5.4, chin + 4, -2.5],
    [2.9, 160.2, -6.9, 3.6, chin + 5, -6.9],
    [0, 160.2, -7.8, 0, chin + 5, -8],
  ];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (y < 148 || y > 160.3 || Math.abs(x) > 7) continue;
    const point = landmarks.find(([a, b, c]) =>
      Math.abs(Math.abs(x) - a) < .1 && Math.abs(y - b) < .1 && Math.abs(z - c) < .1);
    if (!point) continue;
    const [, , , width, height, depth] = point;
    const side = Math.sign(x) * width;
    position.setXYZ(i, side, height, depth);
    // Smooth only the skin swatches of the rig's palette. The shirt shares
    // the edge positions but keeps its own flat fabric normals.
    if (uv.getX(i) < .1 && uv.getY(i) > .95) {
      uv.setXY(i, .078, .975);
      const radial = vector(side, .6, depth + 2.7).normalize();
      normal.setXYZ(i, radial.x, radial.y, radial.z);
    }
  }
}

async function createAvatar() {
  const loader = new GLTFLoader();
  const [{ scene: model, animations }, portrait] = await Promise.all([
    loader.loadAsync("models/greeting_waving_110_frames_loop.glb"),
    loader.loadAsync("models/lancy-head.glb"),
  ]);
  // Blend the back of the enlarged head into the neck in bind-pose centimetres.
  // Leave the glasses and face untouched. The hairline tapers towards the nape.
  const { geometry } = portrait.scene.getObjectByProperty("isMesh", true);
  const { position, color } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    const y = position.getY(i);
    const back = smoothstep(-z, 2, 8) * (1 - smoothstep(y, 164, 171));
    const hair = 1 - smoothstep(color.getX(i), .1, .5);
    position.setY(i, y - back * (.85 + 1.35 * hair));
    position.setZ(i, z + back * (1.55 - .25 * hair));
  }
  geometry.computeVertexNormals();
  // Bind-pose measurements are in cm. Keep the collar and chin connected
  // as the portrait turns, with a visible neck at 16% of the head height.
  const collar = 151;
  const headHeight = 38;
  const neckLength = headHeight * .16;
  const chin = collar + neckLength;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const scale = headHeight / (max.y - min.y);
  portrait.scene.scale.setScalar(scale);
  portrait.scene.position.set(0, chin - min.y * scale, 1.5);
  replacePlayerHead(model, portrait.scene);
  fitNeck(model.getObjectByProperty("isSkinnedMesh", true), collar, chin);
  model.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.frustumCulled = false;
  });
  const mixer = new T.AnimationMixer(model);
  mixer.clipAction(animations[0]).play();
  mixer.update(.2);
  const joint = name => model.getObjectByName("bip_" + name);
  const head = joint("Head_06");
  const forearms = [joint("L_Forearm_09"), joint("R_Forearm_017")];
  const bones = model.getObjectByProperty("isSkinnedMesh", true).skeleton.bones;
  const initial = bones.map(bone => bone.quaternion.clone());

  function sit() {
    for (const [i, side] of ["L", "R"].entries()) {
      const sign = i === 0 ? 1 : -1;
      const thigh = joint(side + (i ? "_Thigh_027" : "_Thigh_023"));
      const calf = thigh.children[0];
      aim(thigh, vector(sign * .12, -.08, 1));
      aim(calf, vector(sign * .1, -1, -.08));
      aim(calf.children[0], vector(sign * .1, -.65, 1));
      aim(forearms[i].parent, vector(sign * .22, -1, .62));
      aim(forearms[i], vector(-sign * .26, -.015, 1));
      aim(forearms[i].children[0], vector(-sign * .2, -.12, 1));
    }
  }
  sit();
  const seated = bones.map(bone => bone.quaternion.clone());
  // Sample the two endpoints once. Each frame is reversible, even when the
  // user changes direction halfway through standing up.
  function pose(turn, time, gaze, typingPhase = 0) {
    const rise = smoothstep(turn, .12, .64);
    const release = smoothstep(turn, .005, .34);
    const swivel = smoothstep(turn, 0, .32);
    const face = smoothstep(turn, .22, .83);
    bones.forEach((bone, i) => {
      const weight = /Arm|Forearm|Hand/.test(bone.name) ? release : rise;
      bone.quaternion.slerpQuaternions(seated[i], initial[i], weight);
    });
    model.scale.set(lerp(1.44, 1.14, rise), lerp(1.18, 1, rise), lerp(1.3, 1.14, rise));
    // Account for the bent knees as the feet swing underneath the hips.
    model.position.set(0, -.39 * (1 - rise) + .04 * Math.sin(Math.PI * rise), .48 * (1 - face));
    model.rotation.y = Math.PI - 1.36 * swivel - (Math.PI - 1.36) * face;
    head.rotateZ(gaze + .06 * Math.sin(time * 1.5));
    forearms.forEach((arm, i) => arm.rotateZ((1 - release) * .045 * Math.sin(typingPhase + i * Math.PI)));
  }
  return { model, pose, mixer };
}

// Use world-space height so both the skinned body and portrait share one scan plane.
function createScan(model) {
  const height = { value: -1 };
  model.traverse(node => {
    if (!node.isMesh) return;
    node.material.onBeforeCompile = shader => {
      shader.uniforms.scanHeight = height;
      shader.vertexShader = "varying float worldY;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nworldY = (modelMatrix * vec4(transformed, 1.)).y;"
      );
      shader.fragmentShader = "varying float worldY; uniform float scanHeight;\n" + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `if (worldY < scanHeight) {
          float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
          float lines = smoothstep(0.65, 1., sin(worldY * 720.));
          outgoingLight = vec3(.0, .035, .31) + vec3(.02,.85,1.) * (edge + .13 * lines);
          outgoingLight += vec3(.1, 1., 1.) * exp(-110. * (scanHeight - worldY));
        }
        #include <opaque_fragment>`
      );
    };
  });
  return height;
}

function createPlatform() {
  const group = new T.Group();
  const grid = new T.GridHelper(24, 48, 0x219ada, 0x219ada);
  grid.material.transparent = true;
  grid.material.opacity = .28;
  grid.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
      "diffuseColor.a *= 1. - smoothstep(.984, .993, gl_FragCoord.z);\n#include <opaque_fragment>");
  };
  grid.position.y = -.16;
  group.add(grid);
  const points = [];
  for (let i = 0; i < 180; i++) {
    points.push(9 * Math.sin(i * 15.23), 1.5 + 2 * Math.cos(i * 2.7), -4 + 3 * Math.sin(i));
  }
  const dust = new T.BufferGeometry();
  dust.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  group.add(new T.Points(dust, new T.PointsMaterial({ color: 0x32deff, transparent: true, opacity: .45, size: .014 })));
  for (let i = 0; i < 3; i++) {
    const base = new T.Mesh(new T.CylinderGeometry(.49, .49, .05, 80),
      new T.MeshStandardMaterial({ color: 0x004983 }));
    base.position.y = -.03 - i * .058;
    group.add(base);
  }
  const ring = new T.Mesh(new T.TorusGeometry(.44, .009, 10, 80), new T.MeshBasicMaterial({ color: 0x3eeaff }));
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const beam = new T.Mesh(new T.CylinderGeometry(.55, .42, 1, 48, 1, true), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        float rays = .11 + .04 * sin(vUv.x * 62.83);
        gl_FragColor = vec4(.01,.83,1., rays * pow(1. - vUv.y, 2.));
      }`,
  }));
  beam.position.y = .5;
  group.add(beam);
  const plane = new T.Mesh(new T.PlaneGeometry(1.05, .5), new T.MeshBasicMaterial({
    color: 0x00deff, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false,
  }));
  plane.name = "scan";
  plane.rotation.x = -Math.PI / 2;
  group.add(plane);
  const light = new T.PointLight(0x00ceff, 1.4, 2);
  light.position.set(0, .28, .18);
  group.add(light);
  return group;
}

function createMail() {
  const group = new T.Group();
  for (const [x, y, z, size] of [[1.1,.3,-.6,.6],[1.8,.4,-.7,.8],[1.77,1.08,-.72,.56],[-1.1,.18,.46,.36],[1.3,.24,.7,.48]]) {
    const parcel = new T.Group();
    parcel.position.set(x,y,z);
    parcel.rotation.y = x * .36;
    const box = new T.Mesh(new T.BoxGeometry(size, size, size), new T.MeshStandardMaterial({ color: 0xd9b691 }));
    box.castShadow = box.receiveShadow = true;
    const tape = new T.Mesh(new T.BoxGeometry(size * .16, size * .24, size + .004), new T.MeshStandardMaterial({ color: 0xf3dbb9 }));
    tape.position.y = size * .385;
    const label = new T.Mesh(new T.PlaneGeometry(size * .32, size * .21), new T.MeshBasicMaterial({ color: 0xfff9ec }));
    label.position.set(-size * .25, size * .26, size * .502);
    for (let i = 0; i < 7; i++) {
      const bar = new T.Mesh(new T.PlaneGeometry(.009 * (1 + i % 2), size * .11), new T.MeshBasicMaterial({ color: 0x847867 }));
      bar.position.set((i - 3) * size * .04, 0, .002);
      label.add(bar);
    }
    parcel.add(box, tape, label);
    group.add(parcel);
  }
  return group;
}

export async function createScenes() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) throw new Error("需要 WebGL 2");
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, .1, 50);
  const avatar = await createAvatar();
  const height = createScan(avatar.model);
  const { root: studio, scrollScreens } = createStudio();
  const sets = [studio, createPlatform(), createMail()];
  const plane = sets[1].getObjectByName("scan");
  const sun = new T.DirectionalLight(0xfff4e9, 2.15);
  sun.position.set(3, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .012;
  const ground = new T.Mesh(new T.PlaneGeometry(20, 20), new T.ShadowMaterial({ opacity: .08 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(...sets, ground, avatar.model, sun, new T.HemisphereLight(0xfffaff, 0xffe2ce, 1.7));
  const [, platform, mail] = sets;
  const chair = studio.getObjectByName("chair");
  const deskCamera = camera.clone();
  const [grid, dust] = platform.children;
  const chairSpace = new T.Group();
  chairSpace.matrixAutoUpdate = false;
  scene.add(chairSpace);
  chairSpace.add(chair);
  const deskEye = vector(4, 4.25, 7);
  const frontEye = vector(0, 2.35, 5.55);
  const retreat = deskEye.clone().sub(vector(0, 1.48, 0)).normalize();
  renderer.autoClear = false;
  let index = -1, reduced, frame, start, pointer = 0, turn = 0, lift = 0;
  window.addEventListener("pointermove", event => { pointer = event.clientX / innerWidth - .5; });

  let typingPhase = 0, lastFrame;
  function draw(now) {
    frame = 0;
    const t = reduced ? 0 : (now - start) / 1000;
    renderer.clear();
    if (index === 2) {
      avatar.mixer.setTime(reduced ? .2 : Math.min(t + .2, 3.6));
      renderer.render(scene, camera);
    } else {
      if (!reduced && turn < .005 && lastFrame !== undefined) {
        typingPhase += Math.min(now - lastFrame, 100) * .012;
      }
      lastFrame = now;
      avatar.pose(turn, t, reduced ? 0 : pointer * .22, typingPhase);
      if (turn < 1) scrollScreens(typingPhase);
      // Clip the studio at the edge of the departing page. Only the chair
      // shares depth with the character, so the rug never clips the legs.
      if (turn < 1) {
        studio.visible = ground.visible = true;
        chair.visible = platform.visible = avatar.model.visible = false;
        const { clientWidth: w, clientHeight: h } = canvas;
        renderer.setScissorTest(true);
        renderer.setScissor(0, Math.floor(h * lift), w, h);
        renderer.render(scene, deskCamera);
        renderer.setScissorTest(false);
        renderer.clearDepth();
        studio.visible = ground.visible = false;
      }
      chair.visible = turn < 1;
      avatar.model.visible = true;
      platform.visible = turn > .24;
      renderer.render(scene, camera);
    }
    if (!reduced && (index !== 2 || t < 3.6)) frame = requestAnimationFrame(draw);
  }

  function show(stage, next, { scan, still, turn: progress, lift: pageLift }) {
    reduced = still;
    if (index !== next) {
      cancelAnimationFrame(frame);
      frame = 0;
      index = next;
      lastFrame = undefined;
      if (!stage) return;
      stage.append(canvas);
      studio.visible = chair.visible = platform.visible = false;
      mail.visible = ground.visible = index === 2;
      avatar.mixer.setTime(.2);
      if (index === 2) avatar.pose(1, 0, 0);
      start = performance.now();
    }
    if (!stage) return;
    turn = index === 2 ? 1 : progress;
    height.value = index !== 2 && scan > 0 ? scan * 2.16 : -1;
    plane.position.y = height.value;
    plane.visible = scan > 0 && scan < 1;
    const w = stage.clientWidth, h = stage.clientHeight;
    const narrow = w / h <= 1.1;
    const ratio = Math.min(devicePixelRatio, 1.6, Math.sqrt(2400000 / (w * h)));
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
    }

    const deskZoom = narrow ? Math.min(.68, w / h * .94) : Math.min(.96, w / h * .56);
    const offsetX = narrow ? -.085 : .16;
    const offsetY = narrow ? .215 : .055;
    const move = smoothstep(turn, .02, .94);
    const dolly = smoothstep(turn, .08, .86);
    lift = pageLift;
    if (turn < 1) {
      chair.rotation.y = -1.52 * smoothstep(turn, 0, .32);
      chair.position.x = -.29 * smoothstep(turn, .14, .36);
      deskCamera.position.copy(deskEye).addScaledVector(retreat, 3 * smoothstep(turn, 0, .58));
      deskCamera.lookAt(0, 1.48, 0);
      deskCamera.zoom = deskZoom;
      deskCamera.setViewOffset(w, h, -w * (offsetX + .15 * turn), h * (lift - offsetY), w, h);
      deskCamera.updateProjectionMatrix();
    }
    const reveal = smoothstep(turn, .24, .8);
    grid.material.opacity = .28 * reveal;
    dust.material.opacity = .45 * reveal;
    platform.position.y = -.85 * (1 - reveal);
    camera.position.lerpVectors(deskEye, frontEye, dolly);
    camera.lookAt(0, lerp(1.48, 1, dolly), 0);
    camera.zoom = lerp(deskZoom, narrow ? .70 : .94, dolly);
    const finalY = index === 2 ? (narrow ? .16 : .06) : .02;
    camera.setViewOffset(w, h, -w * offsetX * (1 - move), -h * lerp(offsetY, finalY, move), w, h);
    camera.updateProjectionMatrix();
    if (turn < 1) {
      // Swivel with the pelvis, then transfer the empty seat into the moving
      // desk's coordinates. Both cameras share the same near/far planes.
      camera.updateMatrixWorld();
      deskCamera.updateMatrixWorld();
      const release = smoothstep(turn, .15, .49);
      const matrix = chairSpace.matrix;
      matrix.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
        .multiply(deskCamera.projectionMatrix).multiply(deskCamera.matrixWorldInverse);
      for (let i = 0; i < 16; i++) {
        matrix.elements[i] = lerp(i % 5 === 0 ? 1 : 0, matrix.elements[i], release);
      }
      chairSpace.matrixWorldNeedsUpdate = true;
    }
    if (!frame) frame = requestAnimationFrame(draw);
  }
  return { show };
}
