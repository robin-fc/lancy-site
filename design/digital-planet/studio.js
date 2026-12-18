import * as THREE from "../../vendor/three.module.min.js";

import { createWorkbench } from "./workbench.js";
import { seatDeveloper } from "./seated.js";
import { makePlay } from "./play.js";

// The page texture mirrors the in-memory demo form.
function paint(w,h,draw) {
  const sheet = document.createElement("canvas");
  sheet.width = w;
  sheet.height = h;
  draw(sheet.getContext("2d"));
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function journal(data) {
  return paint(840,1120,c => {
    function write(text,x,y,size,color="#21344a",weight=600) {
      c.font = weight+" "+size+"px Urbanist, Microsoft YaHei, sans-serif";
      c.fillStyle = color;
      c.fillText(text,x,y);
    }
    c.fillStyle = "#fff9ea";
    c.fillRect(0,0,840,1120);
    c.fillStyle = "#14726f";
    c.fillRect(66,63,78,10);
    function line(value,x,y,size,width,color="#21344a") {
      c.fillStyle = color;
      c.font = "600 "+size+"px Urbanist, Microsoft YaHei, sans-serif";
      c.fillText(value,x,y,width);
    }
    line(data.author,62,188,100,473);
    line(data.role,68,245,33,510,"#18716e");
    c.fillStyle = "#ed9364";
    c.beginPath();
    c.arc(682,162,73,0,Math.PI*2);
    c.fill();
    c.strokeStyle = "#174154";
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(682,162,111,26,-.48,0,Math.PI*2);
    c.stroke();
    for (const y of [299,789]) {
      c.fillStyle = "#92a69c";
      c.fillRect(67,y,700,2);
    }
    write("01   /   PROJECT",68,355,25,"#18716e");
    line(data.project,68,425,40,700);
    const rows = data.summary.replace(/\s+/g," ").match(/.{1,26}/gu) || [];
    rows.forEach((row,i) => line(row,68,492+i*38,26,698));
    write("02   /   SKILLS",68,850,25,"#18716e");
    line(data.skills,68,914,29,700);
    write("L A N C Y     /     A I   L A B",68,1056,20,"#18716e");
    write("01   —   01",653,1056,20);
  });
}

function timber() {
  return paint(1024,1024,c => {
    c.fillStyle = "#b2704b";
    c.fillRect(0,0,1024,1024);
    for (let i=0;i<830;i++) {
      c.strokeStyle = i%3 ? "#712b2425" : "#ffd89133";
      c.lineWidth = i%6===0 ? 3 : 1;
      c.beginPath();
      const y = i*1.25;
      for (let x=0;x<=1024;x+=8) {
        c.lineTo(x,y+Math.sin(x/94+y*.029)*7+Math.cos(y*.07+x/43)*2+Math.sin(i*33.6)*2);
      }
      c.stroke();
    }
  });
}

export function makeStudio(profile,hand) {
  const room = new THREE.Group();
  const surface = (color,metalness=0,roughness=.59) =>
    new THREE.MeshStandardMaterial({color,metalness,roughness});
  const gold = surface(0xd99342,.43,.33);
  const rim = surface(0xffce73,.32,.3);
  const wood = surface(0x63352d);
  const teal = surface(0x086565,.18,.36);
  const ink = surface(0x142539);
  const coral = surface(0xe25e3e);
  const paper = surface(0xffebc3);
  const white = surface(0xfff0cc,.04,.23);
  const mint = surface(0x47968a);
  const light = new THREE.MeshBasicMaterial({color:0xffedb2});
  function part(parent,geo,mat,x,y,z) {
    const mesh = new THREE.Mesh(geo,mat);
    mesh.position.set(x,y,z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function disc(parent,mat,x,y,z,top,bottom,h) {
    return part(parent,new THREE.CylinderGeometry(top,bottom,h,48),mat,x,y,z);
  }
  function box(parent,mat,x,y,z,w,h,d) {
    return part(parent,new THREE.BoxGeometry(w,h,d),mat,x,y,z);
  }
  function hoop(parent,mat,x,y,z,r,w) {
    return part(parent,new THREE.TorusGeometry(r,w,8,64),mat,x,y,z);
  }
  function oval(parent,mat,x,y,z,w,h,d) {
    const mesh = part(parent,new THREE.SphereGeometry(1,28,16),mat,x,y,z);
    mesh.scale.set(w,h,d);
    return mesh;
  }
  function group(x,y,z) {
    const obj = new THREE.Group();
    obj.position.set(x,y,z);
    room.add(obj);
    return obj;
  }
  // A turned walnut desk, with a brass inlay around the edge.
  disc(room,wood,0,-.139,0,1.21,1.13,.14);
  disc(room,gold,0,-.103,0,1.23,1.21,.035);
  disc(room,wood,0,-.05,0,1.25,1.25,.09);
  const grain = surface(0xffffff);
  grain.map = timber();
  disc(room,grain,0,-.006,0,1.236,1.25,.014);
  hoop(room,rim,0,.001,0,1.184,.006).rotation.x = Math.PI/2;

  // A tabletop cradle for the same globe seen in the opening shot.
  const stand = group(.71,0,-.21);
  disc(stand,wood,0,.042,0,.249,.268,.085);
  disc(stand,rim,0,.09,0,.215,.25,.02);
  disc(stand,gold,0,.162,0,.036,.079,.138);
  hoop(stand,gold,0,.6,0,.43,.014).rotation.y = -.34;
  hoop(stand,rim,0,.6,0,.4,.006).rotation.y = -.34;
  oval(stand,rim,0,1.04,0,.034,.034,.034);
  const anchor = group(.71,.6,-.21);

  const folio = group(0,0,0);
  const lamp = group(-.94,0,-.33);
  disc(lamp,teal,0,.046,0,.152,.196,.091);
  disc(lamp,rim,0,.098,0,.138,.14,.018);
  disc(lamp,gold,0,.56,0,.021,.029,.97);
  oval(lamp,gold,0,1.05,0,.061,.061,.061);
  disc(lamp,gold,.106,1.134,0,.021,.021,.272).rotation.z = -.91;
  const shade = new THREE.Group();
  shade.position.set(.24,1.15,0);
  shade.rotation.z = .42;
  lamp.add(shade);
  disc(shade,teal,0,0,0,.092,.256,.245);
  disc(shade,rim,0,.13,0,.085,.085,.034);
  disc(shade,rim,0,-.122,0,.255,.261,.022);
  disc(shade,light,0,-.135,0,.244,.24,.012);
  oval(shade,light,0,-.131,0,.09,.071,.09);
  const bulb = new THREE.PointLight(0xffb261,1.35,2.4,1.72);
  bulb.position.set(-.6,.935,-.27);
  room.add(bulb);

  const plant = group(-.71,0,-.73);
  disc(plant,coral,0,.119,0,.157,.104,.236);
  disc(plant,paper,0,.222,0,.167,.167,.043);
  disc(plant,wood,0,.246,0,.144,.144,.01);
  for (let i=0;i<11;i++) {
    const branch = new THREE.Group();
    plant.add(branch);
    branch.position.y = .247;
    branch.rotation.y = i*2.4;
    const leaf = oval(branch,i%2 ? mint : teal,.085,.11+i*.008,0,.074,.185,.042);
    leaf.rotation.z = -.99+i*.1;
  }
  const cup = group(.795,0,.483);
  disc(cup,white,0,.024,0,.204,.16,.035);
  disc(cup,teal,0,.159,0,.136,.107,.247);
  hoop(cup,rim,0,.281,0,.13,.009).rotation.x = Math.PI/2;
  disc(cup,wood,0,.285,0,.121,.121,.005);
  hoop(cup,teal,.14,.17,0,.079,.021);
  for (const [i,mat] of [ink,coral,mint].entries()) {
    const book = group(-.742,.05+i*.098,.308);
    folio.add(book);
    book.rotation.y = .22-i*.193;
    box(book,paper,0,0,0,.403,.079,.49);
    box(book,mat,-.214,0,0,.029,.09,.519);
    for (const y of [-.044,.044]) box(book,mat,0,y,0,.45,.012,.52);
  }
  const notebook = group(.006,0,.408);
  notebook.rotation.y = -.158;
  box(notebook,ink,0,.016,0,.744,.031,.95);
  const loose = [];
  for (let i=0;i<3;i++) {
    const sheet = box(notebook,i===1 ? paper : white,0,.037+.008*i,0,.66,.006,.88);
    loose.push(sheet);
  }
  const print = new THREE.MeshBasicMaterial({map:journal(profile),color:0xfff8ee});
  const page = part(notebook,new THREE.PlaneGeometry(.66,.88),print,0,.057,0);
  page.rotation.x = -Math.PI/2;
  page.castShadow = false;
  const pen = group(.474,.036,.54);
  pen.rotation.y = .23;
  pen.rotation.x = Math.PI*.5;
  disc(pen,ink,0,0,0,.025,.025,.51);
  disc(pen,rim,0,.277,0,.004,.025,.061);
  for (const y of [-.241,-.107,.214]) disc(pen,rim,0,y,0,.027,.027,.016);
  // Small pieces of sea glass that the two friends brought home.
  for (const [x,z,m] of [[-.65,.42,mint],[-.78,.271,rim],[-.815,.442,teal]]) {
    part(folio,new THREE.DodecahedronGeometry(.058),m,x,.335,z).scale.set(1.15,.6,.85);
  }
  // Round studio window. Warm panes are painted once on a disc behind the desk.
  const backdrop = group(0,.12,-1.71);
  const view = paint(768,768,c => {
    const gradient = c.createLinearGradient(0,0,0,768);
    for (const [p,col] of [[0,"#10233e"],[.33,"#536889"],[.58,"#f1a167"],[1,"#211f33"]]) gradient.addColorStop(p,col);
    c.fillStyle = gradient;
    c.fillRect(0,0,768,768);
    c.fillStyle = "#fff1b2";
    c.beginPath(); c.arc(565,201,38,0,2*Math.PI); c.fill();
    for (let i=1;i<=65;i++) c.fillRect(i*317%768,i*73%274,2,2);
    for (let i=0;i<28;i++) {
      const x = i*29, y = 296+Math.round(124*Math.sin(i*124)*Math.sin(i*124));
      c.fillStyle = i%3 ? "#25364c" : "#34485a";
      c.fillRect(x,y,28,500);
      c.fillStyle = "#ffc982";
      for (let k=0;k<22;k++) if ((i+k)%3) c.fillRect(x+4+10*(k%2),y+8+16*Math.floor(k/2),5,7);
    }
    c.fillStyle = "#293447";
    c.fillRect(207,129,6,300);
    for (const [y,r] of [[196,19],[335,34]]) {
      c.beginPath(); c.arc(210,y,r,0,2*Math.PI); c.fill();
      c.fillStyle = "#e58c5e"; c.fillRect(210-r,y,2*r,4); c.fillStyle = "#293447";
    }
  });
  const pane = part(backdrop,new THREE.CircleGeometry(.865,80),new THREE.MeshBasicMaterial({map:view}),0,0,0);
  pane.castShadow = false;
  hoop(backdrop,wood,0,0,0,.917,.076);
  hoop(backdrop,rim,0,0,.046,.867,.015);
  for (const x of [-.49,.49]) box(backdrop,wood,x,0,.025,.027,1.45,.06);
  box(backdrop,wood,0,-.17,.032,1.75,.024,.055);

  // The globe remains in view as the camera tilts into the paper close-up.
  folio.add(lamp,plant,cup,notebook,pen);
  const {root:bench,scrollScreens} = createWorkbench();
  const scene = group(0,0,0);
  scene.add(bench);
  bench.position.set(-.46,.002,.175);
  bench.rotation.y = -.49;
  bench.scale.setScalar(.55);
  // In the coding shot the live globe appears just above the preview display.
  const monitor = new THREE.Vector3(-.627,1.76,-.517).applyEuler(bench.rotation)
    .multiplyScalar(bench.scale.x).add(bench.position);
  const cradle = new THREE.Vector3(.71,.6,-.21);
  const {play,cat,toy} = makePlay(room,bench,hand);
  // A smaller cutting sits on the left end of the workbench top (local y 1.02),
  // clear of the monitor stand, so it never crosses the tabletop edge.
  const sprout = plant.clone();
  sprout.position.set(-1.38,1.022,-.2);
  sprout.scale.setScalar(1.08);
  bench.add(sprout);
  const mug = cup.clone();
  mug.position.set(2.79,1.025,-.69);
  mug.scale.setScalar(.85);
  bench.add(mug);
  let developer;
  function attachPortrait(body,portrait) {
    developer = seatDeveloper(body,portrait);
    bench.add(developer.model);
  }
  function updatePaper(data) {
    const old = print.map;
    print.map = journal(data);
    old.dispose();
  }
  function pose(pageTurn,turn,time) {
    const face = THREE.MathUtils.smoothstep(pageTurn,.22,.82);
    const study = 1-face;
    scene.visible = study>.001;
    scene.scale.setScalar(Math.max(.001,study));
    folio.visible = face>.001;
    folio.scale.setScalar(Math.max(.001,face));
    stand.visible = face>.001;
    stand.scale.setScalar(Math.max(.001,face));
    anchor.position.copy(monitor).lerp(cradle,face);
    anchor.position.y += .37*Math.sin(Math.PI*face);
    anchor.scale.setScalar(.43+.57*face);
    backdrop.visible = pageTurn<.91;
    backdrop.position.y = .12+.41*study;
    backdrop.scale.setScalar(1+.125*study);
    room.rotation.set(.37+.849*pageTurn,turn-.045*study,.024*pageTurn,"XYZ");
    if (scene.visible) {
      const phase = time*11+.43*Math.sin(3*time);
      developer?.type(time,phase);
      scrollScreens(phase);
    }
    notebook.rotation.y = -.158+.225*pageTurn;
    loose.forEach((sheet,i) => {
      const spread = (1-pageTurn)*(i-2);
      sheet.rotation.y = .117*spread;
      sheet.position.x = .041*spread;
      sheet.position.z = -.043*spread;
    });
  }
  return {room,anchor,pose,bulb,attachPortrait,updatePaper,page,play,cat,toy,scene};
}
