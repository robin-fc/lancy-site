import * as T from "../../vendor/three.module.min.js";

// Local axes follow the workbench. The wand starts at the robot's palm,
// while the kitten's paws and gaze follow the trailing end of the string.
export function makePlay(room,bench,hand) {
  const material = color => new T.MeshStandardMaterial({color,roughness:.78});
  const fur = material(0x69728a), white = material(0xfff3d9), stripe = material(0x383a53);
  const pink = material(0xff9a8b), orange = material(0xff6534), gold = material(0xffbf45);
  const ink = material(0x100f1b), mint = material(0x38e6cf);
  const sphere = new T.SphereGeometry(1,18,12);
  const up = new T.Vector3(0,1,0);
  const v = (x,y,z) => new T.Vector3(x,y,z);
  function group(parent,x,y,z) {
    const g = new T.Group();
    parent.add(g);
    g.position.set(x,y,z);
    return g;
  }
  function mesh(parent,geo,mat,x,y,z) {
    const node = new T.Mesh(geo,mat);
    node.position.set(x,y,z);
    node.castShadow = true;
    parent.add(node);
    return node;
  }
  function blob(parent,mat,x,y,z,a,b=a,c=a) {
    const node = mesh(parent,sphere,mat,x,y,z);
    node.scale.set(a,b,c);
    return node;
  }
  const cat = group(bench,1.98,1.023,-.17);
  const spine = group(cat,0,.065,0);
  blob(spine,fur,0,.184,0,.225,.25,.193);
  blob(spine,white,0,.164,.09,.172,.222,.143);
  const skull = group(spine,0,.46,.026);
  blob(skull,fur,0,0,0,.264,.226,.218);
  blob(skull,white,0,-.077,.093,.231,.139,.136);
  const eyes = [], arms = [];
  const tail = group(cat,-.087,.075,-.09);
  const path = new T.CatmullRomCurve3([v(0,0,0),v(-.2,.04,.045),v(-.35,.17,.07),v(-.42,.39,.085),v(-.39,.46,.09)]);
  mesh(tail,new T.TubeGeometry(path,20,.054,9,false),fur,0,0,0);
  blob(tail,white,-.39,.46,.09,.056,.068,.055);
  for (const side of [-1,1]) {
    const ear = group(skull,.176*side,.188,.012);
    ear.rotation.z = -.32*side;
    mesh(ear,new T.ConeGeometry(.119,.227,4),fur,0,0,0).rotation.y = Math.PI/4;
    mesh(ear,new T.ConeGeometry(.071,.151,4),pink,0,-.01,.048).rotation.y = Math.PI/4;
    const eye = group(skull,side*.104,.014,.2);
    eyes.push(eye);
    blob(eye,ink,0,0,0,.039,.053,.025);
    blob(eye,white,-.01,.018,.023,.012);
    blob(skull,white,side*.049,-.076,.218,.055,.04,.025);
    for (const k of [-1,1]) {
      blob(skull,stripe,side*.254,-.08+k*.022,.158,.099,.0045,.0045).rotation.z = k*.14*side;
    }
    blob(cat,fur,side*.154,.126,.003,.098,.127,.132);
    blob(cat,white,side*.146,.045,.132,.083,.051,.103);
    const arm = group(spine,side*.142,.23,.126);
    arms.push(arm);
    blob(arm,fur,0,.106,0,.061,.141,.069);
    blob(arm,white,0,.227,0,.074,.084,.074);
    blob(arm,pink,0,.24,.067,.036,.038,.008);
  }
  for (let i=-1;i<=1;i++) blob(skull,stripe,i*.066,.183,.101,.026,.032,.079).rotation.x = .68;
  blob(skull,pink,0,-.044,.244,.027,.017,.014);
  mesh(spine,new T.TorusGeometry(.178,.022,8,26),orange,0,.306,.024).rotation.x=Math.PI/2;
  blob(spine,gold,0,.261,.216,.038);

  const toy = group(room,0,0,0);
  const wand = group(toy,0,0,0);
  mesh(wand,new T.CylinderGeometry(.006,.011,.49,9),gold,0,.215,0);
  mesh(wand,new T.CylinderGeometry(.017,.017,.133,9),orange,0,.008,0);
  blob(wand,orange,0,.46,0,.018);
  const thread = mesh(toy,new T.CylinderGeometry(.003,.003,1,6),white,0,0,0);
  const tuft = group(toy,0,0,0);
  for (const [i,mat] of [mint,orange,gold].entries()) {
    blob(tuft,mat,(i-1)*.026,-.044,(i-1)*.012,.022,.063,.015).rotation.z=(i-1)*.55;
  }
  blob(tuft,gold,0,0,0,.024);
  const parentInverse = new T.Quaternion();
  const tip = v(), local = v(), reach = v(), axis = v();
  function play(t,burst,visible) {
    toy.visible = visible;
    if (!visible) return;
    const swing = Math.sin(2.8*t)+burst*.65*Math.sin(12*t);
    const chase = Math.max(burst,Math.max(0,Math.cos(2.8*t-1.91))**6);
    // Ballistic hop with a short anticipation before the paw reaches the lure.
    const airtime = Math.min(1,Math.max(0,((t*2.8+.12)%(Math.PI*2)-1.17)/1.63));
    const jump = .25*Math.max(4*airtime*(1-airtime),burst);
    hand.getWorldPosition(local);
    room.worldToLocal(local);
    wand.position.copy(local);
    axis.set(-1,.41-.20*swing+.15*burst,.16+.18*Math.sin(t*1.71)).normalize();
    wand.quaternion.setFromUnitVectors(up,axis);
    tip.copy(local).addScaledVector(axis,.46);
    axis.set(.54*Math.sin(2.8*t-.74),-1,.22*Math.sin(t*2.1)).normalize();
    const length = .27;
    thread.position.copy(tip).addScaledVector(axis,length*.5);
    thread.quaternion.setFromUnitVectors(up,axis);
    thread.scale.y = length;
    tuft.position.copy(tip).addScaledVector(axis,length);
    tuft.rotation.z = .58*Math.sin(t*2.8-1);
    cat.position.y = 1.023+jump;
    cat.rotation.y = .84+.22*Math.sin(t*2.8-.51);
    spine.scale.y = 1+.16*chase+.025*Math.sin(3*t);
    tail.rotation.z = .33*Math.sin(t*2.4)-.28*chase;
    skull.rotation.set(-.3-.14*swing,.13*Math.sin(t*2.8),.098*Math.cos(t*3));
    tuft.getWorldPosition(reach);
    spine.getWorldQuaternion(parentInverse).invert();
    for (const [i,arm] of arms.entries()) {
      eyes[i].scale.y = 1-.94*Math.pow(Math.max(0,Math.cos(1.63*t)),144);
      arm.getWorldPosition(local);
      local.sub(reach).negate().normalize();
      local.applyQuaternion(parentInverse);
      const lift = i===1 ? .88+.1*swing : .15;
      local.lerp(axis.set(i ? .04 : -.04,-1,.45),1-Math.min(1,Math.max(chase,lift)));
      arm.quaternion.setFromUnitVectors(up,local.normalize());
    }
  }
  return {play,cat,toy};
}
