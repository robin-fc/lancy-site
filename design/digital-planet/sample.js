import * as THREE from "../../vendor/three.module.min.js";
import { GLTFLoader } from "../../vendor/GLTFLoader.js";

import { controls, quality, entryPoint } from "./controls.js";
import { makeStudio } from "./studio.js?v=atlas";

const get = (selector) => document.querySelector(selector);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const space = get("#space");
const message = get("#message");
const stats = get("#stats");
const params = new URLSearchParams(location.search);
const diagnostic = params.has("stats");
if (params.has("posters")) document.documentElement.classList.add("posters");
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const dusk = { value: 0 };
const clock = { value: 0 };

// Build a wraparound coastal distance field once, from the waterline vertices.
// This keeps the band of shallow water attached to the real coast at either LOD.
function shallows(coast) {
  const width = 1024, height = width / 2;
  const data = new Uint8Array(width*height);
  const vertices = coast.geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i=0; i<vertices.count; i++) {
    point.fromBufferAttribute(vertices,i);
    const length = point.length();
    if (length<1 || length>1.009) continue;
    const latitude = Math.asin(point.y/length);
    const cos = Math.cos(latitude);
    const x = (Math.atan2(point.x,point.z)/Math.PI+1)*width*.5;
    const y = (latitude/Math.PI+.5)*height;
    const r = 17;
    for (let j=Math.ceil(y-r); j<y+r; j++) {
      for (let k=Math.ceil(x-r/cos); k<x+r/cos; k++) {
        const score = 1-((k-x)**2*cos*cos+(j-y)**2)/(r*r);
        const idx = j*width+((k+width)%width);
        if (score>0) data[idx] = Math.max(data[idx],Math.round(255*score));
      }
    }
  }
  const field = new THREE.DataTexture(data,width,height,THREE.RedFormat);
  field.wrapS = THREE.RepeatWrapping;
  field.magFilter = field.minFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  return field;
}

function oceanMaterial(coast) {
  return new THREE.ShaderMaterial({
    uniforms: { t: clock, dusk, shore: {value: shallows(coast)} },
    vertexShader: `
      varying vec3 vP, vN;
      void main() {
        vP = position;
        vN = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float t, dusk;
      uniform sampler2D shore;
      varying vec3 vP, vN;
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx)*.1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      void main() {
        vec3 n = normalize(vN);
        vec3 globe = normalize(vP);
        vec2 sphereUV = vec2(atan(globe.x,globe.z)*.15915494,asin(globe.y)*.31830989)+.5;
        float depth = texture2D(shore,sphereUV).r;
        vec2 p = vec2(globe.x+.42*globe.z,globe.y-.16*globe.z);
        float tide = noise(p*6.+t*.034);
        vec2 swell = vec2(noise(p*14.+t*.07),noise(p*9.-t*.12));
        vec2 uv = p*vec2(38.,98.)+vec2(t*.39,tide*2.)+swell*3.;
        float wave = noise(uv)*.61+noise(uv*2.31-t*.53)*.28+noise(uv*5.43+t)*.11;
        float edge = 1.-max(n.z,0.);
        float sun = max(0.,dot(n,normalize(vec3(.84,.53,.31))));
        float diffuse = max(0.,dot(n,normalize(vec3(.82,.72,.32))));
        float broad = noise(p*3.-.02*t);
        vec3 c = mix(vec3(.001,.027,.061),vec3(.001,.36,.31),
          smoothstep(.13,1.24,diffuse*.64+tide*.34+broad*.44+wave*.18));
        c += vec3(.004,.066,.075)*smoothstep(.32,.72,wave);
        c = mix(c,vec3(.04,.55,.45),depth*.55);
        float foam = depth+.11*(wave-.45);
        float lace = smoothstep(.91,.98,foam)+.68*(1.-smoothstep(.003,.022,abs(foam-.78-.06*sin(t*1.6))));
        c += vec3(.72,.9,.85)*lace*(.29+smoothstep(.4,.82,wave)*.58);
        c += vec3(.07,.24,.23)*smoothstep(.71,.855,wave);
        c += vec3(1.,.58,.22)*pow(sun,16.)*smoothstep(.46,.78,wave)*1.5;
        c += vec3(.04,.32,.46)*pow(edge,3.);
        c = mix(c,c*vec3(.18,.225,.52)+vec3(.015,.021,.064)+vec3(.75,.31,.06)*pow(sun,9.)*wave,dusk);
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
}

function atmosphere() {
  return new THREE.Mesh(new THREE.SphereGeometry(1.043,80,48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vN;
      void main(){
        vN = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 vN;
      void main(){
        float glow = smoothstep(0.,.286,abs(normalize(vN).z));
        gl_FragColor = vec4(.19,.84,1.,glow*glow*.48);
      }`
  }));
}

function addSky(scene) {
  let seed = 71;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const sky = new THREE.Group();
  for (const [size,count] of [[1.1,360],[1.8,50]]) {
    const points = [];
    for (let i=0; i<count; i++) points.push(random()-.5, random()-.5, 0);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    sky.add(new THREE.Points(geometry,new THREE.PointsMaterial({
      size, color: size>2 ? 0xffd59a : 0xc6edff, transparent:true, opacity:size>2 ? .8 : .48
    })));
  }
  scene.add(sky);
  const orbit = new THREE.Group();
  orbit.rotation.order = "ZXY";
  orbit.rotation.z = .37;
  orbit.rotation.x = 1.33;
  const curve = new THREE.EllipseCurve(0,0,1.45,1.41);
  const track = new THREE.BufferGeometry().setFromPoints(curve.getPoints(256));
  orbit.add(new THREE.Line(track,new THREE.LineBasicMaterial({
    color:0xffca88, opacity:.48, transparent:true, depthWrite:false
  })));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(.021,14,10),new THREE.MeshBasicMaterial({ color:0xffce7c }));
  orbit.add(beacon);
  scene.add(orbit);
  const sunrise = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main(){
        float d = distance(vUv,vec2(.5))*2.;
        float shine = pow(max(1.-d,0.),4.);
        float disc = 1.-smoothstep(.123,.129,d);
        float alpha = min(1.,shine*2.+disc);
        gl_FragColor = vec4(mix(vec3(1.,.51,.24),vec3(1.,.92,.65),disc),alpha);
      }`
  }));
  sunrise.position.set(.79,.611,-1.8);
  scene.add(sunrise);
  return { sky, orbit, beacon, sunrise };
}

async function loadAsset(loader,name,signal) {
  const embedded = document.getElementById("asset-"+name);
  let buffer;
  if (embedded) {
    const raw = atob(embedded.textContent);
    const bytes = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
    buffer = bytes.buffer;
  } else {
    const response = await fetch("../../models/"+name,{signal});
    if (!response.ok) throw new Error("Model unavailable: "+name);
    buffer = await response.arrayBuffer();
  }
  if (signal?.aborted) throw signal.reason;
  return loader.parseAsync(buffer,"");
}

// The packed build embeds the same two models. The site only fetches one.
async function loadGLB(loader, name) {
  if (document.getElementById("asset-"+name+".glb")) return loadAsset(loader,name+".glb");
  const response = await fetch("./"+name+".glb.gz?v=atlas2");
  if (!response.ok) throw new Error("Cannot load "+name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Static hosts may apply Content-Encoding and unzip the file in transit.
  if (bytes[0] !== 31 || bytes[1] !== 139) return loader.parseAsync(bytes.buffer,"");
  if (!window.DecompressionStream) return loader.loadAsync("./"+name+".glb?v=atlas2");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return loader.parseAsync(await new Response(stream).arrayBuffer(),"");
}

function makeGuide(planet, canvas) {
  const root = new THREE.Group();
  const head = new THREE.Group();
  const node = (name) => planet.getObjectByName(name);
  const eyes = node("Eyes");
  const visor = node("Visor");
  const shell = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36});
  root.add(node("Scout"),head);
  head.add(node("Helmet"),node("Hat"),eyes,visor);
  function arm(name, sign) {
    const joint = new THREE.Group();
    joint.position.set(.096*sign,-.089,0);
    const part = node(name);
    part.position.sub(joint.position);
    joint.add(part);
    root.add(joint);
    return joint;
  }
  const wave = arm("Wave",1), port = arm("Port",-1);
  root.traverse((child) => { if (child.isMesh) child.material = shell; });
  eyes.material = new THREE.MeshBasicMaterial({ color:0x65ffec });
  visor.material = new THREE.MeshStandardMaterial({color:0x09172a,roughness:.22,metalness:.25});

  // A sparse wake, emitted from the boots in the direction opposite travel.
  const dust = new Float32Array(60*3);
  const trail = new THREE.BufferGeometry();
  trail.setAttribute("position",new THREE.BufferAttribute(dust,3));
  const sparkles = new THREE.Points(trail,new THREE.PointsMaterial({
    color:0xffbb68,transparent:true,opacity:.85,size:1.8,depthWrite:false
  }));
  sparkles.frustumCulled = false;
  root.add(sparkles);
  let aimX = 0, aimY = 0, lookX = 0, lookY = 0;
  canvas.addEventListener("pointermove",event => {
    aimX = clamp((event.clientX/innerWidth-.42)*1.6,-.7,.63);
    aimY = clamp((event.clientY/innerHeight-.28)*.88,-.25,.4);
  });
  canvas.addEventListener("pointerleave",() => { aimX = aimY = 0; });
  const hand = new THREE.Object3D();
  hand.position.set(-.125,.003,.005);
  port.add(hand);
  function move(t, p, portrait, dt, home, burst, night) {
    const drift = Math.sin(t*1.76);
    const greeting = Math.max(0,1-(t%7)/2.4)*(1-home)*(1-night);
    const pulse = Math.sin(Math.PI*greeting);
    root.position.set(mix(portrait ? -1.04 : -1.21,portrait ? -.48 : -.535,p),
      mix(.69,1.17,p)+drift*.027,1.56);
    root.scale.setScalar(mix(.71,.389,p));
    root.rotation.set(.1,.46+.055*Math.sin(t),-.23+.06*drift);
    lookX = mix(lookX,aimX,1-Math.exp(-dt*6));
    lookY = mix(lookY,aimY,1-Math.exp(-dt*6));
    head.rotation.z = .06*Math.sin(t*2)+.16*pulse;
    eyes.scale.y = 1-.92*Math.pow(Math.max(0,Math.cos(1.87*t+1.8)),180);
    eyes.position.y = (1-eyes.scale.y)*.085;
    port.rotation.z = .07+.17*drift;
    wave.rotation.z = .37+.12*drift+pulse*(.83+.38*Math.sin(t*11));
    const swing = Math.sin(t*2.8)+burst*.65*Math.sin(12*t);
    head.rotation.z += home*(.096+.07*swing)-night*.18;
    head.rotation.y = lookX*(1-.89*home);
    head.rotation.x = lookY*(1-.86*home)+home*(.19-.085*swing)-.22*night;
    wave.rotation.z += home*.18-night*.92;
    port.rotation.z = mix(port.rotation.z,-.34+.21*swing,home);
    sparkles.visible = home<.28;
    for (let i=0;i<dust.length;i+=3) {
      const age = (i*.017+t*.66)%1;
      dust[i] = -.067-.49*age;
      dust[i+1] = -.19-age*.42+Math.sin(i*45)*age*.11;
      dust[i+2] = -.05-.12*age;
    }
    trail.attributes.position.needsUpdate = true;
  }
  return { root, move, head, hand };
}

export async function run(audio) {
  let lite = quality === "low" || (quality !== "high" &&
    (navigator.connection?.saveData || navigator.deviceMemory <= 4 || innerWidth < 680));
  const renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  space.append(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.05,30);
  camera.position.z = 5;

  const loader = new GLTFLoader();
  let model;
  try {
    model = await loadGLB(loader,lite ? "world-lite" : "world");
  } catch (error) {
    if (lite) throw error;
    lite = true;
    model = await loadGLB(loader,"world-lite");
  }
  const planet = model.scene;
  const mesh = (name) => planet.getObjectByName(name);
  const guide = makeGuide(planet,canvas);
  const clouds = mesh("Cloud");
  const sails = mesh("Yacht");
  const enamel = new THREE.MeshStandardMaterial({ vertexColors:true,roughness:.82 });
  planet.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.material = enamel;
    obj.castShadow = obj.receiveShadow = obj.name !== "Ocean" && obj !== clouds;
  });
  sails.material = enamel.clone();
  sails.material.side = THREE.DoubleSide;
  mesh("Skyline").material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.11});
  clouds.material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91});
  mesh("Landmarks").material = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
  // Retain each ocean anchor, but soften the side-on bank into a readable silhouette.
  const banks = [];
  for (let i=0;i<clouds.count;i++) {
    const local = new THREE.Matrix4();
    clouds.getMatrixAt(i,local);
    banks.push({origin:new THREE.Vector3().setFromMatrixPosition(local),size:local.getMaxScaleOnAxis()});
  }
  const bankMatrix = new THREE.Matrix4(), bankRotation = new THREE.Quaternion();
  const worldPoint = new THREE.Vector3(), spin = new THREE.Quaternion(), unspin = new THREE.Quaternion();
  const wind = new THREE.Vector3(0,1,0), toward = new THREE.Vector3(0,0,1), puff = new THREE.Vector3();
  function driftClouds(time,desk,city) {
    unspin.copy(planet.quaternion).invert();
    banks.forEach(({origin,size},i) => {
      const pos = worldPoint.copy(origin).applyAxisAngle(wind,.041*Math.sin(time*.135+i));
      pos.applyQuaternion(planet.quaternion);
      const roll = -.117*pos.x+.045*Math.cos(i+time*.3);
      const edge = THREE.MathUtils.smoothstep(pos.z,-.54,-.08);
      const clear = 1-.998*THREE.MathUtils.smoothstep(pos.z,.75,1.13);
      const scale = size*edge*clear*(1-.73*desk)*(1-.77*city);
      spin.setFromAxisAngle(toward,roll);
      bankRotation.copy(unspin).multiply(spin);
      bankMatrix.compose(pos.applyQuaternion(unspin),bankRotation,puff.setScalar(Math.max(.00001,scale)));
      clouds.setMatrixAt(i,bankMatrix);
    });
    clouds.instanceMatrix.needsUpdate = true;
  }
  const windows = mesh("Windows");
  windows.castShadow = false;
  windows.material = new THREE.MeshBasicMaterial({color:0xffca67});
  mesh("Ocean").material = oceanMaterial(mesh("Coast"));
  planet.add(atmosphere());
  scene.add(planet,guide.root);
  const { sky, orbit, beacon, sunrise } = addSky(scene);
  const sun = new THREE.DirectionalLight(0xffdfbb,3.02);
  sun.position.set(3.8,3.4,1.65);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera,{left:-1.7,right:1.7,top:1.7,bottom:-1.7,near:2,far:10});
  sun.shadow.mapSize.setScalar(lite ? 1024 : 2048);
  sun.shadow.normalBias = .003;
  sun.shadow.bias = -.00025;
  const rim = new THREE.DirectionalLight(0xffaf72,3.5);
  rim.position.set(2,1,-2);
  const fill = new THREE.DirectionalLight(0x94daff,.89);
  fill.position.set(-3,.5,1);
  const ambient = new THREE.HemisphereLight(0xfffaf5,0xc4ccf8,1.29);
  scene.add(sun,rim,fill,ambient);

  const {room,anchor,pose,bulb,attachPortrait,updatePaper,page:sheet,play,cat,toy,scene:study} = makeStudio(Object.fromEntries(new FormData(get("#profile"))),guide.hand);
  let avatarStarted = false;
  function loadPortrait() {
    if (avatarStarted) return;
    avatarStarted = true;
    Promise.all([loadAsset(loader,"greeting_waving_110_frames_loop.glb"),loadAsset(loader,"lancy-head.glb")]).then(([body,portrait]) => {
      attachPortrait(body,portrait);
      request();
    }).catch(error => console.warn("Portrait unavailable",error));
  }
  scene.add(room);
  // Reuse the instanced lantern coordinates on every side of the planet.
  const lamps = mesh("BeaconHouse");
  const lightPoints = [];
  const transform = new THREE.Matrix4();
  for (let i=0;i<lamps.count;i++) {
    lamps.getMatrixAt(i,transform);
    const point = new THREE.Vector3(0,.302,0).applyMatrix4(transform).multiplyScalar(1.035);
    lightPoints.push(...point.toArray());
  }
  const markers = new THREE.BufferGeometry();
  markers.setAttribute("position",new THREE.Float32BufferAttribute(lightPoints,3));
  const lanterns = new THREE.Points(markers,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,
    uniforms:{diameter:{value:32},t:clock},
    vertexShader:`
      uniform float diameter;
      void main() {
        vec4 view = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * view;
        float z = (mat3(modelViewMatrix)*position).z;
        if(z < -.24*length(mat3(modelViewMatrix)*position)) gl_Position.x = 3.;
        gl_PointSize = diameter;
      }`,
    fragmentShader:`
      uniform float t;
      void main() {
        float d = distance(gl_PointCoord,vec2(.5))*2.;
        float beam = pow(max(0.,1.-d),3.)*(1.3+.38*cos(t*3.));
        gl_FragColor = vec4(1.,.66,.19,beam + 1.-smoothstep(.07,.18,d));
      }`
  }));
  lamps.parent.add(lanterns);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1,32,16),new THREE.MeshBasicMaterial({color:0xffe1a9}));
  scene.add(moon);

  let width, height, portrait, radius, distance;
  let progress = 0, target = 0, chapter = -1;
  let orbitTurn = 0, cityTurn = 0, deskTurn = 0, angle = 0, cityAngle = 0, deskAngle = 0;
  let paused = motion.matches, frame = 0, last = 0, start = 0, count = 0;
  let drag = null, playStart = -10, exploring = false, pitch = 0, zoom = 1;
  const atlas = get("#atlas");
  let pitchGoal = null, closeUp = 0;
  let beforeExplore = 0, focusBefore, lost = false;
  let inGallery = false, blocked = false, visitSession, resumeFocus;
  let firstRender = 0, maxGap = 0, peakCalls = 0, peakTris = 0;
  let slowFrames = 0, pixelCap = lite ? 1.25 : 1.7;
  const next = get("#next"), extra = get("#extra"), skip = get("#skip");
  let lastSave = "", previousProgress = -1, lastSavedTarget = -1;
  function savePlace() {
    const state = {progress:exploring ? beforeExplore : target,orbitTurn,cityTurn,deskTurn};
    lastSavedTarget = target;
    const key = JSON.stringify(state);
    if (key===lastSave) return;
    lastSave = key;
    try {
      history.replaceState(state,"");
    } catch {
      // Opaque offline origins may disallow session history changes.
    }
  }
  const stage = get(".stage"), nav = [...document.querySelectorAll(".chapter button")];
  const actions = ["滚动探索","下一幕","下一幕","下一幕","自由探索"];
  const ease = (x,min=0,max=1) => THREE.MathUtils.smoothstep(x,min,max);
  const pageGuide = new THREE.Vector3();
  const globeCenter = new THREE.Vector3(), helper = new THREE.Vector3();
  function request() {
    if (!lost && !inGallery && !blocked && !frame && !document.hidden) frame = requestAnimationFrame(render);
  }
  function readScroll() {
    // A resize can clamp scrollY before ResizeObserver runs. Keep the old fraction.
    if (inGallery || height!==space.clientHeight || width!==space.clientWidth) return;
    if (!exploring) {
      target = clamp(scrollY/distance*4,0,4);
      const nearest = Math.round(target);
      if (Math.abs(target-nearest)<4/distance) target = nearest;
    }
    request();
  }
  function resize() {
    width = space.clientWidth;
    height = space.clientHeight;
    portrait = width/height < .9;
    radius = Math.min(width*.374,height*(width<=640 ? .29 : .316));
    if (!inGallery) {
      renderer.setPixelRatio(Math.min(devicePixelRatio,pixelCap));
      renderer.setSize(width,height,false);
    }
    const old = distance;
    distance = Math.max(1,get("main").offsetHeight-innerHeight);
    if (old && old!==distance) {
      scrollTo({top:distance*(exploring ? beforeExplore : target)/4,behavior:"instant"});
    }
    readScroll();
  }
  function showChapter(index) {
    chapter = index;
    stage.dataset.chapter = index;
    next.title = actions[index];
    next.setAttribute("aria-label",actions[index]);
    next.querySelector("span").hidden = index!==4;
    extra.hidden = index!==2;
    get("#visit").hidden = index!==1;
    get("#edit").hidden = index!==3;
    skip.textContent = index===4 ? "回到开头" : "跳过故事";
    nav.forEach((button,i) => {
      if (i===index) button.setAttribute("aria-current","step");
      else button.removeAttribute("aria-current");
    });
  }
  function render(now) {
    frame = 0;
    if (blocked || inGallery || lost) return;
    if (diagnostic && last && !paused) maxGap = Math.max(maxGap,now-last);
    const dt = last ? Math.min(.08,(now-last)/1000) : 0;
    last = now;
    // Reduce pixel cost only after sustained slow frames, never on one shader compile.
    if (!paused && quality==="auto" && pixelCap>1) {
      slowFrames = dt>.039 ? slowFrames+1 : Math.max(0,slowFrames-1);
      if (slowFrames>50) {
        slowFrames = 0;
        pixelCap = Math.max(1,pixelCap-.35);
        renderer.setPixelRatio(Math.min(devicePixelRatio,pixelCap));
      }
    }
    const factor = paused ? 1 : 1-Math.exp(-dt*10);
    progress = mix(progress,target,factor);
    if (Math.abs(progress-target)<.002) progress = target;
    angle = mix(angle,orbitTurn,factor);
    if (exploring && pitchGoal!==null) pitch = mix(pitch,pitchGoal,factor);
    cityAngle = mix(cityAngle,cityTurn,factor);
    deskAngle = mix(deskAngle,deskTurn,factor);
    if (!paused) clock.value += dt;
    const t = clock.value;
    if (progress>.65 && progress<3.8) loadPortrait();
    const index = Math.round(progress);
    if (index!==chapter) showChapter(index);
    const city = ease(progress), home = ease(progress,1,2);
    const night = ease(progress,3,4);
    closeUp = exploring ? mix(closeUp,pitchGoal===null ? 0 : 1,factor) : 0;
    const dark = night*(1-.97*closeUp);
    const page = ease(progress,2,3)*(1-ease(night,0,.72));
    const atDesk = home*(1-night);
    const p = city*(1-home);
    const elapsed = clamp((t-playStart)/1.54,0,1);
    const burst = Math.sin(Math.PI*elapsed)**2;
    extra.classList.toggle("active",chapter===2 && elapsed<1);
    if (!exploring && previousProgress!==progress) {
      previousProgress = progress;
      audio.follow(progress);
      nav.forEach((b,i) => b.style.setProperty("--fill",clamp(1+progress-i,0,1)*100+"%"));
      space.style.setProperty("--shade",Math.max(p,page,.24));
      space.style.setProperty("--night",night);
    }
    dusk.value = dark;
    windows.visible = dark>.04;
    windows.material.color.setRGB(.035+dark,.105+.58*dark,.13+.045*dark);
    sun.intensity = 3.02-2.32*dark-.72*atDesk;
    rim.intensity = 3.5+dark*1.9;
    ambient.intensity = 1.29-.77*dark;
    ambient.color.setRGB(1-.64*dark,.95-.38*dark,1);
    fill.intensity = .89-.52*dark;
    sun.color.setRGB(1,.74-.41*dark,.5-.32*dark);
    bulb.intensity = atDesk*(.39+.13*page);
    sunrise.visible = night<.99 && atDesk<.97;
    sunrise.scale.setScalar(1-.99*Math.max(atDesk,night));
    moon.visible = night>.01 && closeUp<.3;
    moon.scale.setScalar(.108*night);
    moon.position.set(.765,1.032,-2);
    // The camera changes scale, but the globe remains the same mesh throughout.
    const deskFit = Math.min(width*(.31+.05*page),height*(width<=640 ? .316 : .337+.059*page));
    const scale = exploring ? Math.min(width,height)*.337*zoom :
      mix(radius*mix(1,portrait ? 1.82 : 2.58,p),deskFit*(1+page*(portrait ? 1.47 : .96)),atDesk);

    pose(page,deskAngle,t);
    const reveal = ease(home,.25,1)*(1-ease(night,0,.74));
    room.visible = reveal>.001;
    room.scale.setScalar(Math.max(.001,reveal));
    room.position.set(0,-.54-.51*(1-reveal)-.265*(1-page),0);
    anchor.getWorldPosition(helper);
    planet.position.copy(globeCenter).lerp(helper,atDesk);
    planet.position.y += (.52-.31*night)*Math.sin(Math.PI*atDesk);
    planet.scale.setScalar(mix(1,.275*anchor.scale.x,atDesk));
    planet.rotation.order = "XYZ";
    planet.rotation.x = exploring ? pitch : mix(.117+.041*Math.cos(angle),-.226,p)+.14*atDesk;
    planet.rotation.y = mix(mix(angle,cityAngle,p),-.14+deskAngle,atDesk)
      + .14*Math.sin(p*Math.PI*2) + (exploring ? 0 : .036*Math.sin(t*.26) - .135*night);
    lanterns.material.uniforms.diameter.value = Math.min(146,scale*.17*renderer.getPixelRatio()*planet.scale.x);
    driftClouds(t,atDesk,p);
    sails.rotation.y = Math.sin(t*.29)*.021;
    const ring = (1-ease(city,0,.64)) + ease(night,.53,1);
    orbit.visible = !exploring && ring>0;
    orbit.children[0].material.opacity = .46*ring;
    const a = t*.26 + 3.84;
    beacon.position.set(1.45*Math.cos(a),1.41*Math.sin(a),0);
    beacon.scale.setScalar(ring);
    guide.move(t,p,portrait,paused ? 0 : dt,atDesk,burst,night);
    const robot = guide.root;
    robot.visible = !exploring;
    helper.set(1.152,1.36+.023*Math.sin(t*1.76),.61);
    room.localToWorld(helper);
    pageGuide.set(portrait ? -.385 : -.562,portrait ? -.419 : -.481,.73);
    helper.lerp(pageGuide,page);
    robot.position.lerp(helper,atDesk);
    robot.position.x -= .025*night;
    robot.position.y += .208*night;
    robot.scale.setScalar(mix(robot.scale.x,1.03-page*(portrait ? .652 : .53),atDesk));
    robot.rotation.y = mix(robot.rotation.y,-.46+deskAngle+.96*page,atDesk)+.53*night;
    robot.rotation.z += .19*atDesk;
    play(t,burst,study.visible && atDesk>.92 && page<.35);
    const cx = width*.5;
    const center = width<=640 ? .447 : .492;
    const cy = exploring ? height*.5 : height*(center+.045*p-.016*atDesk+.012*atDesk*(1-page));
    camera.left = -cx/scale;
    camera.right = (width-cx)/scale;
    camera.top = cy/scale;
    camera.bottom = (cy-height)/scale;
    camera.position.y = closeUp*.735+p*(portrait ? .944 : .87)-atDesk*(.095+page*.79);
    camera.updateProjectionMatrix();
    sky.scale.set(width/scale,height/scale,1);
    sky.position.set((camera.left+camera.right)/2,(camera.top+camera.bottom)/2+camera.position.y,-3);
    renderer.render(scene,camera);
    if (diagnostic && !paused) {
      firstRender ||= Math.round(performance.now());
      peakCalls = Math.max(peakCalls,renderer.info.render.calls);
      peakTris = Math.max(peakTris,renderer.info.render.triangles);
      if (!start) start = now;
      count++;
      if (now-start>=2000) {
        const info = renderer.info.render;
        stats.hidden = false;
        stats.textContent = `${lite ? "Low" : "High"} · ${canvas.width}×${canvas.height} · ${Math.round(count*1000/(now-start))} fps · ${info.calls} calls · ${info.triangles} tris · audio ${audio.peak()} · first ${firstRender} ms · max ${Math.round(maxGap)} ms / ${peakCalls} calls / ${peakTris} tris`;
        count = 0;
        start = now;
      }
    }
    if (!drag && p === 0 && Math.abs(angle-orbitTurn)<.001 && Math.abs(angle)>Math.PI*2) {
      const turns = Math.round(orbitTurn/(2*Math.PI))*2*Math.PI;
      angle -= turns;
      orbitTurn -= turns;
    }
    if (progress===target && !drag && lastSavedTarget!==target) savePlace();
    if (!paused) request();
  }

  function closeGallery() {
    if (!inGallery) return;
    visitSession.abort();
    inGallery = false;
    get("#museum").hidden = true;
    document.documentElement.classList.remove("in-gallery");
    renderer.setClearColor(0x000000,0);
    renderer.toneMappingExposure = 1;
    canvas.style.cursor = "";
    get("#stats").hidden = true;
    scrollTo({top:resumeFocus.progress*distance/4,behavior:"instant"});
    progress = target = resumeFocus.progress;
    resize();
    pause(paused);
    resumeFocus.element?.focus({preventScroll:true});
  }

  async function openGallery() {
    if (!inGallery) {
      if (exploring) explore(false);
      resumeFocus = {progress,element:document.activeElement};
      savePlace();
      inGallery = true;
      drag = null;
      cancelAnimationFrame(frame);
      frame = 0;
      audio.pause(true);
      get("#stats").hidden = true;
      document.documentElement.classList.add("in-gallery");
      get("#museum").hidden = false;
      get("#back").focus({preventScroll:true});
    }
    visitSession?.abort();
    visitSession = new AbortController();
    const {signal} = visitSession;
    const loading = get("#load-panel"), label = get("#load-text");
    const bar = get("#load-panel progress");
    get("#gallery-switch").hidden = get("#museum-controls").hidden = get("#retry").hidden = true;
    loading.hidden = bar.hidden = false;
    const report = value => {
      if (signal.aborted) return;
      bar.value = value;
      label.textContent = "正在进入艺廊　"+Math.round(value*100)+"%";
    };
    report(0);
    try {
      const { visit } = await import("./gallery-bridge.js");
      if (signal.aborted) return;
      await visit({renderer,loadAsset,lite,progress:report,exit:closeGallery,signal});
      if (signal.aborted) return;
      loading.hidden = true;
      get("#gallery-switch").hidden = get("#museum-controls").hidden = false;
    } catch (error) {
      if (signal.aborted) return;
      console.warn("Gallery unavailable",error);
      label.textContent = "艺廊暂时无法载入";
      bar.hidden = true;
      get("#retry").hidden = false;
    }
  }
  get("#archive").onclick = get("#retry").onclick = openGallery;
  get("#back").onclick = closeGallery;

  function pause(value) {
    paused = value;
    audio.pause(value || inGallery);
    stats.hidden = true;
    get("#play").textContent = paused ? "播放" : "暂停";
    last = start = count = 0;
    if (!paused) playStart = -10;
    request();
  }
  function rotate(delta) {
    lastSavedTarget = -1;
    if (exploring) { pitchGoal = null; atlas.value = ""; }
    if (exploring || chapter===0 || chapter===4) orbitTurn += delta;
    else if (chapter===1) cityTurn = clamp(cityTurn+delta*.45,-.25,.25);
    else deskTurn = clamp(deskTurn+delta*.57,-.52,.52);
    request();
  }
  function magnify(factor) {
    zoom = clamp(zoom*factor,.66,2.2);
    get("#ratio").textContent = Math.round(zoom*100)+"%";
    request();
  }
  function explore(value) {
    if (value===exploring) return;
    exploring = value;
    drag = null;
    document.documentElement.classList.toggle("explore",value);
    get(".chapter").hidden = value;
    get(".zoom").hidden = atlas.hidden = !value;
    atlas.value = "";
    pitchGoal = null;
    get(".actions").hidden = value;
    get("#leave").hidden = !value;
    if (value) {
      focusBefore = document.activeElement;
      beforeExplore = 4;
      scrollTo({top:distance,behavior:"instant"});
      progress = target = 4;
      showChapter(4);
      get("#leave").focus({preventScroll:true});
      pitch = .085;
      zoom = 1;
      magnify(1);
    } else {
      progress = target = beforeExplore;
      scrollTo({top:distance*beforeExplore/4,behavior:"instant"});
      showChapter(Math.round(progress));
      focusBefore?.focus({preventScroll:true});
    }
    request();
  }
  function seek(index,instant=false) {
    if (exploring) explore(false);
    const destination = clamp(index,0,4);
    const jump = paused || instant || Math.abs(destination-progress)>1.4;
    if (jump) progress = destination;
    scrollTo({top:distance*destination/4,behavior:jump ? "instant" : "smooth"});
    readScroll();
  }
  atlas.onchange = () => {
    if (!atlas.value) return;
    const [lon,lat] = atlas.value.split(",").map(Number);
    const delta = THREE.MathUtils.degToRad(128-lon)-angle;
    orbitTurn = angle+Math.atan2(Math.sin(delta),Math.cos(delta));
    pitchGoal = THREE.MathUtils.degToRad(lat-43);
    zoom = portrait ? 1.8 : 2.05;
    magnify(1);
  };
  function reset() {
    atlas.value = "";
    pitchGoal = null;
    orbitTurn = cityTurn = deskTurn = angle = cityAngle = deskAngle = 0;
    lastSavedTarget = -1;
    playStart = -10;
    if (exploring) {
      pitch = .085;
      zoom = 1;
      magnify(1);
    } else seek(0,true);
  }
  function tease() {
    audio.tease();
    if (paused) playStart = clock.value-(clock.value-playStart>1.54 ? .77 : 10);
    else playStart = clock.value;
    request();
  }
  get("#play").onclick = () => pause(!paused);
  get("#reset").onclick = reset;
  get("#left").onclick = () => rotate(-.36);
  get("#right").onclick = () => rotate(.36);
  get("#in").onclick = () => magnify(1.2);
  get("#out").onclick = () => magnify(1/1.2);
  nav.forEach((button,i) => { button.onclick = () => seek(i); });
  next.onclick = () => chapter===4 ? explore(true) : seek(chapter+1);
  extra.onclick = tease;
  get("#leave").onclick = () => explore(false);
  get("#visit").onclick = () => seek(2);
  window.addEventListener("keydown",event => {
    if (event.target===atlas && event.key!=="Escape") return;
    if (blocked || event.altKey || event.ctrlKey || event.metaKey || lost) return;
    if (inGallery) {
      if (event.key==="Escape") closeGallery();
      return;
    }
    if (event.key==="ArrowLeft") rotate(-.15);
    if (event.key==="ArrowRight") rotate(.15);
    if (event.key==="Escape") exploring ? explore(false) : reset();
    if (exploring) {
      if (event.key==="ArrowUp" || event.key==="ArrowDown") {
        pitchGoal = null;
        atlas.value = "";
        pitch = clamp(pitch+(event.key==="ArrowUp" ? .15 : -.15),-2.15,1.57);
        request();
      }
      if (event.key==="+" || event.key==="=") magnify(1.2);
      if (event.key==="-") magnify(1/1.2);
    } else if (["PageDown","PageUp","Home","End"].includes(event.key)) {
      event.preventDefault();
      if (event.key==="Home") seek(0,true);
      if (event.key==="End") seek(4,true);
      if (event.key==="PageUp") seek(chapter-1);
      if (event.key==="PageDown") seek(chapter+1);
    }
  });
  canvas.addEventListener("wheel",event => {
    if (inGallery || !exploring || event.ctrlKey) return;
    event.preventDefault();
    magnify(Math.exp(-clamp(event.deltaY*(event.deltaMode ? 16 : 1),-180,180)*.002));
  },{passive:false});
  canvas.addEventListener("pointerdown",event => {
    if (inGallery || !event.isPrimary || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x:event.clientX, y:event.clientY, moved:0 };
  });
  canvas.addEventListener("pointermove",event => {
    if (!drag || !event.isPrimary) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    drag.moved += Math.hypot(dx,dy);
    if (exploring) pitch = clamp(pitch+dy/(radius*zoom),-2.15,1.57);
    rotate(dx/(radius*(exploring ? zoom : 1)));
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener("pointerup",event => {
    if (inGallery || !drag || drag.moved>7 || exploring) return;
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)*2/width-1,1-(event.clientY-rect.top)*2/height),camera);
    if (chapter===1 && ray.intersectObject(mesh("Skyline")).length) seek(2);
    if (chapter===2 && ray.intersectObjects([guide.root,cat,toy],true).length) tease();
    if (chapter===3 && ray.intersectObject(sheet).length) get("#edit").click();
  });
  canvas.addEventListener("lostpointercapture",() => { drag = null; });
  canvas.addEventListener("webglcontextlost",() => {
    lost = true;
    cancelAnimationFrame(frame);
    audio.pause(true);
    visitSession?.abort();
    const url = new URL(location.href);
    url.searchParams.set("detail","static");
    url.hash = "act-"+(chapter+1);
    location.replace(url);
  });
  motion.addEventListener("change",() => pause(motion.matches));
  document.addEventListener("visibilitychange",() => {
    if (document.hidden) {
      audio.pause(true);
      cancelAnimationFrame(frame);
      frame = 0;
    } else pause(paused);
  });
  // The page is initially one screen tall while the model loads. Restore after layout.
  if (location.protocol!=="file:") history.scrollRestoration = "manual";
  window.addEventListener("scrollend",savePlace);
  window.addEventListener("pagehide",() => {
    savePlace();
    audio.pause(true);
  });
  controls({
    mode:lite ? "low" : "high",sound:audio,seek,
    apply(data) { updatePaper(data); request(); },
    block(value) {
      blocked = value;
      if (value) savePlace();
      last = 0;
      request();
    }
  });
  get("#settings").hidden = false;
  get("#archive").hidden = false;
  get("main").classList.add("ready");
  get("footer").hidden = next.hidden = skip.hidden = false;
  message.hidden = true;
  window.addEventListener("scroll",readScroll,{passive:true});
  window.addEventListener("resize",resize);
  new ResizeObserver(resize).observe(space);
  resize();
  angle = orbitTurn = history.state?.orbitTurn || 0;
  cityAngle = cityTurn = history.state?.cityTurn || 0;
  deskAngle = deskTurn = history.state?.deskTurn || 0;
  seek(entryPoint(),true);
  pause(paused);
}
