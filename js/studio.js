import * as THREE from "three";
import { mergeGeometries } from "../vendor/BufferGeometryUtils.js";

// A rounded rectangle facing +Z, with a small bevel on both faces.
function panelGeometry(w, h, d, radius) {
  const bevel = Math.min(radius / 2, d * 0.35, 0.018);
  const x = w / 2 - bevel, y = h / 2 - bevel, r = radius - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: 3, curveSegments: 5,
  }).center();
}

function paint(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

function display(editor) {
  return paint(640, 360, (ctx) => {
    ctx.fillStyle = "#34343b";
    ctx.beginPath();
    ctx.roundRect(0, 0, 640, 360, 26);
    ctx.fill();
    ctx.fillStyle = "#26262c";
    ctx.fillRect(16, 0, editor ? 96 : 64, 360);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i === 0 ? "#6599c1" : "#424244";
      ctx.beginPath();
      ctx.roundRect(28, 24 + i * 46, 34, 34, 9);
      ctx.fill();
    }
  });
}

// Scroll only the text layer. The bezel and sidebar stay fixed.
const lineCount = 40;
function textLayer(editor) {
  const material = paint(512, lineCount * 17, (ctx) => {
    const colors = ["#ed958d", "#9cd897", "#f8c468", "#c88ee9", "#8fbdd7"];
    for (let i = 0; i < lineCount; i++) {
      if (i % 10 === 4) continue;
      let x = editor ? [0, 0, 1, 2, 2, 1, 0][i % 7] * 22 : 0;
      for (let j = 0; j < (editor ? 2 + (i * 7) % 4 : 1); j++) {
        const width = 24 + ((i + 8) * (j + 3) * 97) % 96;
        ctx.fillStyle = editor ? colors[(j + 2 * i) % 5] : "#878691";
        ctx.fillRect(x, 4 + 17 * i, width, 8);
        x += width + 8;
      }
    }
  });
  material.map.wrapT = THREE.RepeatWrapping;
  material.map.repeat.y = 19 / lineCount;
  return material;
}

export function createStudio() {
  const root = new THREE.Group();
  const solids = [];
  const ivory = 0xfff9ed, oak = 0xdca369, ink = 0x474355;
  const flat = -Math.PI / 2;

  function group(x, y, z, parent = root) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }

  // Bake the static props into one vertex-coloured mesh to keep draw calls low.
  function solid(parent, geometry, color, x, y, z) {
    const node = group(x, y, z, parent);
    solids.push({ node, geometry, color: new THREE.Color(color) });
    return node;
  }

  function box(parent, color, x, y, z, w, h, d, r = 0) {
    return solid(parent, r ? panelGeometry(w, h, d, r) : new THREE.BoxGeometry(w, h, d), color, x, y, z);
  }

  function ball(parent, color, x, y, z, rx, ry = rx, rz = rx) {
    return solid(parent, new THREE.SphereGeometry(1, 20, 14).scale(rx, ry, rz), color, x, y, z);
  }

  function tube(parent, color, x, y, z, top, bottom, height) {
    return solid(parent, new THREE.CylinderGeometry(top, bottom, height, 24), color, x, y, z);
  }

  function plane(parent, material, x, y, z, w, h) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  const shade = paint(128, 128, (ctx) => {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, "#75400f80");
    fade.addColorStop(1, "#75400f00");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  });
  function shadow(x, y, z, w, d) {
    plane(root, shade, x, y, z, w, d).rotation.x = flat;
  }

  // Rug, desk and chair.
  [0xe89a27, 0xffda68, 0xeaaa30, 0xffe58a].forEach((color, i) => {
    box(root, color, -0.22, 0.012 + i * 0.003, 1.05, 3.7 - i * 0.47, 3.22 - i * 0.47, 0.022, 0.19).rotation.x = flat;
  });
  shadow(0, 0.036, 0.26, 4.1, 2.3);
  box(root, ivory, 0, 0.962, -0.48, 3.55, 1.23, 0.116, 0.19).rotation.x = flat;
  for (const x of [-1.54, 1.54]) {
    for (const z of [-0.87, -0.06]) {
      tube(root, oak, x, 0.47, z, 0.086, 0.062, 0.9);
      shadow(x, z < -0.5 ? 0.006 : 0.038, z, 0.46, 0.46);
    }
  }
  shadow(0, 0.038, 0.58, 1.6, 1.3);
  const chairStart = solids.length;
  box(root, ivory, 0, 0.512, 0.46, 0.9, 0.77, 0.116, 0.11).rotation.x = flat;
  box(root, ivory, 0, 0.865, 0.798, 0.9, 0.73, 0.103, 0.086).rotation.x = 0.08;
  for (const side of [-1, 1]) {
    for (const tilt of [-1, 1]) {
      tube(root, 0x837e7b, 0.31 * side, 0.27, 0.46, 0.028, 0.028, 0.69).rotation.x = tilt * 0.93;
    }
    tube(root, 0x837e7b, 0, 0.065, 0.46 + side * 0.278, 0.028, 0.028, 0.64).rotation.z = flat;
  }

  const displays = [];
  const chairEnd = solids.length;
  for (const side of [-1, 1]) {
    const screen = group(side * 0.738, 1.7, -0.762);
    screen.rotation.y = -side * 0.2;
    box(screen, ink, 0, 0, 0, 1.456, 0.876, 0.12, 0.116);
    plane(screen, display(side > 0), 0, 0, 0.062, 1.354, 0.782);
    const text = textLayer(side > 0);
    displays.push(text.map);
    plane(screen, text, side > 0 ? 0.12 : 0.045, 0, 0.064, 1.08, 0.7).renderOrder = 1;
    box(screen, ink, 0, -0.53, -0.055, 0.16, 0.28, 0.08);
    box(screen, ink, 0, -0.656, -0.025, 0.52, 0.3, 0.045, 0.055).rotation.x = flat;
    shadow(side * 0.74, 1.022, -0.72, 1.38, 0.74);
  }

  box(root, 0xbdb9bb, 0, 1.044, -0.133, 0.91, 0.29, 0.047, 0.045).rotation.x = flat;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 13; i++) {
      box(root, ivory, (i - 6) * 0.066, 1.072, -0.228 + row * 0.063, 0.056, 0.016, 0.052);
    }
  }
  ball(root, ivory, 0.644, 1.035, -0.145, 0.078, 0.052, 0.115);
  shadow(0.644, 1.023, -0.145, 0.31, 0.4);

  // Pinboard and overlapping paper notes.
  box(root, 0xe9cc99, 0, 2.655, -1.37, 2.055, 1.036, 0.089, 0.124);
  box(root, 0xad8d76, 0, 2.655, -1.327, 1.956, 0.935, 0.023, 0.092);
  function note(x, y, z, angle, color) {
    const paper = group(x, y, z);
    paper.rotation.z = angle;
    box(paper, color, 0, 0, 0, 0.453, 0.548, 0.014);
    for (let i = 0; i < 4; i++) {
      box(paper, color === ivory ? 0xddd6cc : 0x93afd3, i % 2 ? -0.032 : 0, 0.069 - i * 0.076, 0.009, i % 2 ? 0.23 : 0.294, 0.017, 0.003);
    }
  }
  note(-0.551, 2.69, -1.294, -0.1, ivory);
  note(-0.428, 2.69, -1.267, 0.14, 0xbcd5ef);
  note(0.657, 2.346, -1.285, -0.176, ivory);
  for (const [x, y] of [[-0.55, 2.865], [0.595, 2.512]]) {
    tube(root, 0xbb4f57, x, y, -1.205, 0.061, 0.079, 0.13).rotation.x = flat;
    ball(root, 0xf46d74, x, y, -1.14, 0.094, 0.094, 0.046);
  }

  box(root, 0xf8daaa, -1.909, 2.347, -1.19, 1.135, 0.48, 0.103, 0.05).rotation.x = flat;
  const books = group(-1.91, 2.399, -1.18);
  books.rotation.y = 0.19;
  [
    ["设计思维", "", 0xd95a36, 0.94],
    ["是否太晚？", "小约翰·柯布", 0x20695d, 0.89],
    ["小王子", "", 0x354979, 0.81],
  ].forEach(([title, author, color, width], i) => {
    const book = group([0, 0.02, -0.035][i], 0.084 + i * 0.168, 0, books);
    book.rotation.y = [0, -0.07, 0.06][i];
    box(book, ivory, 0, 0, 0, width - 0.024, 0.137, 0.36);
    for (const side of [-1, 1]) {
      box(book, color, 0, side * 0.075, 0, width, 0.38, 0.017, 0.014).rotation.x = flat;
    }
    box(book, color, 0, 0, 0.18, width, 0.166, 0.036, 0.016);
    const spine = paint(640, 120, (ctx) => {
      ctx.fillStyle = "#fff5d7";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 88px 'Microsoft YaHei', sans-serif";
      ctx.fillText(title, author ? 240 : 320, 60, 382);
      ctx.font = "bold 31px 'Microsoft YaHei', sans-serif";
      ctx.fillText(author, 512, 62, 174);
      ctx.fillStyle = "#ffd475";
      for (const x of [18, 615]) ctx.fillRect(x, 10, 7, 100);
      if (title === "小王子") {
        ctx.font = "64px serif";
        ctx.fillText("★", 112, 60);
        ctx.fillText("★", 528, 60);
      }
    });
    plane(book, spine, 0, 0, 0.2, width - 0.03, 0.154);
  });

  const picture = group(1.853, 2.01, -1.313);
  box(picture, 0x92b1d4, 0, 0, 0, 0.925, 0.693, 0.08, 0.093);
  plane(picture, paint(384, 272, (ctx) => {
    ctx.beginPath();
    ctx.roundRect(0, 0, 384, 272, 27);
    ctx.clip();
    ctx.fillStyle = "#b4c8e3";
    ctx.fillRect(0, 0, 384, 272);
    ctx.fillStyle = "#fffcf4";
    ctx.beginPath();
    ctx.arc(265, 80, 41, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16, 274);
    ctx.lineTo(135, 89);
    ctx.lineTo(226, 196);
    ctx.lineTo(282, 143);
    ctx.lineTo(400, 274);
    ctx.fill();
  }), 0, 0, 0.042, 0.812, 0.576);

  // Desk accessories and a chinchilla.
  tube(root, 0xd2bfac, -1.418, 1.155, -0.422, 0.118, 0.1, 0.27);
  for (const [i, color] of [0x679aba, ink, 0xe87980].entries()) {
    const pen = group(-1.418 + (i - 1) * 0.057, 1.315, -0.423);
    pen.rotation.z = (1 - i) * 0.305;
    tube(pen, color, 0, 0, 0, 0.027, 0.027, 0.364);
    tube(pen, oak, 0, 0.217, 0, 0.001, 0.027, 0.07);
  }
  const pet = group(-1.31, 1.023, -0.086);
  pet.rotation.y = 0.73;
  const fur = 0x86869a;
  ball(pet, fur, 0, 0.128, 0, 0.136, 0.148, 0.113);
  ball(pet, ivory, 0, 0.116, 0.056, 0.107, 0.115, 0.078);
  ball(pet, fur, 0, 0.263, 0.012, 0.152, 0.122, 0.129);
  ball(pet, fur, -0.148, 0.104, -0.06, 0.066, 0.141, 0.067).rotation.z = 0.66;
  for (const side of [-1, 1]) {
    const ear = group(side * 0.107, 0.364, 0, pet);
    ear.rotation.z = -side * 0.35;
    ball(ear, fur, 0, 0, 0, 0.072, 0.084, 0.034);
    ball(ear, 0xf2afa6, 0, 0, 0.017, 0.054, 0.066, 0.023);
    ball(pet, 0x211f2b, side * 0.073, 0.278, 0.124, 0.025);
    ball(pet, ivory, side * 0.073, 0.287, 0.145, 0.008);
    ball(pet, ivory, side * 0.033, 0.231, 0.125, 0.052, 0.04, 0.035);
    ball(pet, fur, side * 0.092, 0.14, 0.107, 0.036, 0.054, 0.033).rotation.z = -side * 0.55;
    ball(pet, ivory, side * 0.067, 0.027, 0.065, 0.049, 0.027, 0.065);
  }
  ball(pet, ink, 0, 0.25, 0.16, 0.022, 0.015, 0.013);
  shadow(-1.402, 1.023, -0.18, 0.61, 0.83);
  const speaker = group(1.525, 1.198, -0.301);
  speaker.rotation.y = -0.29;
  box(speaker, 0xffb123, 0, 0, 0, 0.271, 0.355, 0.2, 0.052);
  box(speaker, ivory, 0, 0, 0.095, 0.243, 0.325, 0.027, 0.041);
  tube(speaker, ink, 0, 0.041, 0.12, 0.092, 0.092, 0.05).rotation.x = flat;
  const cup = group(1.075, 1.021, -0.177);
  cup.rotation.y = 0.65;
  const glaze = 0x51acac;
  tube(cup, glaze, 0, 0.017, 0, 0.194, 0.157, 0.034);
  tube(cup, ivory, 0, 0.035, 0, 0.176, 0.175, 0.008);
  tube(cup, glaze, 0, 0.135, 0, 0.139, 0.091, 0.193);
  solid(cup, new THREE.TorusGeometry(0.069, 0.018, 10, 28), glaze, 0.141, 0.146, 0);
  solid(cup, new THREE.TorusGeometry(0.132, 0.01, 10, 36), ivory, 0, 0.233, 0).rotation.x = flat;
  tube(cup, 0x994310, 0, 0.232, 0, 0.127, 0.127, 0.004);
  shadow(1.31, 1.023, -0.3, 1.34, 0.61);

  const plant = group(2.124, 0, -0.286);
  shadow(2.124, 0.006, -0.286, 1.67, 1.24);
  tube(plant, 0xa6d5cf, 0, 0.28, 0, 0.286, 0.225, 0.55);
  tube(plant, ivory, 0, 0.545, 0, 0.302, 0.302, 0.078);
  tube(plant, 0x584839, 0, 0.586, 0, 0.255, 0.255, 0.014);
  // Tapered leaves arch away from each jointed cane.
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.quadraticCurveTo(-0.16, 0.32, 0, 1);
  leaf.quadraticCurveTo(0.16, 0.32, 0, 0);
  for (const [i, height] of [0.67, 0.91, 0.58, 0.8, 1.08].entries()) {
    const stem = group(Math.cos(i * 2.4) * 0.13, 0.58, Math.sin(i * 2.4) * 0.13, plant);
    stem.rotation.y = i * 2.4;
    stem.rotation.z = -0.105;
    tube(stem, 0x84b534, 0, height / 2, 0, 0.035, 0.046, height);
    for (let y = height - 0.04; y > 0; y -= 0.17) {
      tube(stem, 0x518328, 0, y, 0, 0.047, 0.048, 0.022);
      tube(stem, 0xc1d65a, 0, y + 0.016, 0, 0.046, 0.046, 0.012);
    }
    for (let j = 0; j < 6; j++) {
      const sprout = group(0, height - j * 0.034, 0, stem);
      sprout.rotation.y = j * 2.4;
      const blade = new THREE.ExtrudeGeometry(leaf, { depth: 0.018, bevelEnabled: false, curveSegments: 8 });
      const p = blade.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const t = p.getY(k);
        p.setZ(k, p.getZ(k) + t * t * (0.24 + j * 0.16));
      }
      blade.computeVertexNormals();
      blade.scale(0.64, 0.38, 0.38);
      solid(sprout, blade, [0xa8cd32, 0x62a92b, 0x398839][j % 3], 0, 0, 0).rotation.x = j * 0.135;
    }
  }

  root.updateMatrixWorld();
  const parts = solids.map(({ node, geometry, color }) => {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.applyMatrix4(node.matrixWorld);
    const rgb = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    node.removeFromParent();
    return part;
  });
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const chair = new THREE.Mesh(mergeGeometries(parts.splice(chairStart, chairEnd - chairStart)), material);
  chair.name = "chair";
  chair.geometry.translate(0, 0, -.46);
  chair.position.z = .46;
  const furniture = new THREE.Mesh(mergeGeometries(parts), material);
  chair.castShadow = chair.receiveShadow = furniture.castShadow = furniture.receiveShadow = true;
  root.add(chair, furniture);
  function scrollScreens(phase) {
    // Each half-cycle is one keystroke. Ease into the next line on contact.
    const strokes = phase / Math.PI;
    const lines = Math.floor(strokes) + THREE.MathUtils.smoothstep(strokes % 1, 0.35, 0.95);
    displays[0].offset.y = -(lines * 0.5 % lineCount) / lineCount;
    displays[1].offset.y = -(lines % lineCount) / lineCount;
  }
  return { root, scrollScreens };
}
