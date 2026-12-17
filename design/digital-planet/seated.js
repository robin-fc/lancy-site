// Adapted from the main site's scenes.js. The preview passes decoded GLBs
// so the same binding works in the single-file copy and over HTTP.
import * as T from "../../vendor/three.module.min.js";
import { replacePlayerHead } from "../../js/portrait.js";

const { smoothstep } = T.MathUtils;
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

export function seatDeveloper({scene:model,animations},portrait) {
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
  model.scale.set(1.44,1.18,1.3);
  model.position.set(0,-.39,.48);
  model.rotation.y = Math.PI;
  const neck = head.quaternion.clone();
  const rest = forearms.map(arm=>arm.quaternion.clone());
  function type(time,phase) {
    head.quaternion.copy(neck);
    head.rotateZ(.08+.11*Math.sin(.85*time));
    head.rotateY(.055*Math.cos(.63*time));
    forearms.forEach((arm,i)=>{
      arm.quaternion.copy(rest[i]);
      arm.rotateZ(.051*Math.sin(phase+i*Math.PI));
      arm.rotateY(.04*Math.sin(time*2.1+i));
    });
  }
  return {model,type};
}
