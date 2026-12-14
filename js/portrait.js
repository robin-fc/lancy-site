export function replacePlayerHead(model, portrait) {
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
