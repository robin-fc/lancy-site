import * as THREE from "../../vendor/three.module.min.js";
import { mergeGeometries } from "../../vendor/BufferGeometryUtils.js";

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
    bevelSegments: 2, curveSegments: 3,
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
    ctx.fillStyle = "#142838";
    ctx.beginPath();
    ctx.roundRect(0, 0, 640, 360, 26);
    ctx.fill();
    ctx.fillStyle = "#0b192a";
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

export function createWorkbench() {
  const root = new THREE.Group();
  const solids = [];
  const ivory = 0xfff9ed, oak = 0xdca369, ink = 0x1e273a;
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

  box(root, ivory, .68, 0.962, -0.48, 4.81, 1.23, 0.116, 0.19).rotation.x = flat;
  for (const x of [-1.49, 2.81]) {
    for (const z of [-0.87, -0.06]) {
      tube(root, oak, x, 0.47, z, 0.086, 0.062, 0.9);
      shadow(x, z < -0.5 ? 0.006 : 0.038, z, 0.46, 0.46);
    }
  }
  shadow(0, 0.002, 0.5, 1.35, 1.19);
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
  const glow = new THREE.PointLight(0x89cdff,.43,1.6);
  glow.position.set(0,1.7,-.42);
  root.add(glow);
  return { root, scrollScreens };
}
