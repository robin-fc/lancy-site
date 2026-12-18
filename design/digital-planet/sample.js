import * as THREE from "../../vendor/three.module.min.js";
import { GLTFLoader } from "../../vendor/GLTFLoader.js";

import { chapterControls, controls, quality, entryPoint } from "./controls.js?v=nav1";
import { makeStudio } from "./studio.js?v=atlas6";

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

function oceanMaterial(coast, lite) {
  // Following the flow field is the costliest part of the shader; the lighter
  // tier takes fewer steps and drops the finest octave.
  const steps = lite ? 3 : 5;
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
      float hash3(vec3 p) {
        p = fract(p*.1031);
        p += dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise3(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f*f*(3.-2.*f);
        return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),
                       mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
                       mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
      }
      // Geographic direction, matching the longitude/latitude frame built in world.py.
      vec3 geo(float lon, float lat) {
        float a = radians(lon-128.), b = radians(lat), c = cos(b);
        return vec3(c*sin(a), sin(b), c*cos(a));
      }
      // A circulating gyre: still at the eye, fastest on the rim, fading outwards.
      vec3 gyre(vec3 p, vec3 eye, float power, float falloff) {
        return power*exp(-falloff*(1.-dot(p,eye)))*cross(p,eye);
      }
      // Zonal jets plus four gyres: the path the surface water follows.
      vec3 current(vec3 p) {
        vec3 east = vec3(p.z, 0., -p.x);
        float jet = .5*cos(p.y*6.2832) + .26*cos(p.y*12.566+.8);
        vec3 v = east*jet*.8;
        v += gyre(p, geo(150., 21.), 1.5, 7.5);
        v += gyre(p, geo(-158., 8.), -1.25, 5.5);
        v += gyre(p, geo(96., -27.), .95, 6.5);
        v += gyre(p, geo(-32., 6.), -1.05, 6.);
        return v;
      }
      // Carry the sampling frame a little way downstream so the noise smears
      // into ribbons that curl around the gyres and jets. The frame then
      // precesses slowly and is folded by a warp that drifts through its own
      // volume, so the water keeps flowing and reshaping while the page is idle.
      vec3 flowFrame(vec3 p, float t) {
        vec3 q = p;
        for (int i=0;i<${steps};i++) {
          vec3 v = current(q);
          q = normalize(q + v*(.34/(.2+length(v))));
        }
        float a = t*.07, ca = cos(a), sa = sin(a);
        q = vec3(ca*q.x+sa*q.z, q.y, -sa*q.x+ca*q.z);
        vec3 w = vec3(noise3(q*2.4+vec3(0.,t*.07,0.)),
                      noise3(q*2.4+vec3(5.2,1.7,t*.06)),
                      noise3(q*2.4+vec3(t*.05,8.3,2.6)))-.5;
        return normalize(q + w*.3);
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
        // Sea-surface circulation: broad ribbons of lighter water carried by
        // the flow, with darker troughs between them. Each octave is faded out
        // as its wavelength nears the pixel footprint, so the detail dissolves
        // smoothly at small sizes and toward the limb instead of breaking up
        // into line noise.
        vec3 flow = flowFrame(globe, t);
        float px = length(fwidth(flow));
        float w2 = 1.-smoothstep(.3,.8,px*6.4);
        float w3 = ${lite ? "0." : "1.-smoothstep(.3,.8,px*13.1)"};
        float big = noise3(flow*3.1+vec3(0.,t*.05,0.));
        float mid = noise3(flow*6.4+vec3(3.7,1.4,0.)+vec3(0.,t*.07,0.));
        float fine = noise3(flow*13.1+vec3(8.1,2.2,0.)+vec3(0.,t*.09,0.));
        float field = (big*.6 + mid*w2*.27 + fine*w3*.13)/(.6 + .27*w2 + .13*w3);
        float openWide = 1.-smoothstep(.02,.5,depth);
        float halo = smoothstep(.43,.62,field)*openWide*smoothstep(.1,.45,n.z);
        float vein = smoothstep(.52,.68,field)*openWide*smoothstep(.12,.5,n.z);
        float crest = smoothstep(.64,.78,field)*openWide*smoothstep(.22,.62,n.z);
        float trough = (1.-smoothstep(.34,.48,field))*openWide;
        c = mix(c, c*vec3(.86,1.14,1.12)+vec3(0.,.014,.014), halo*.5);
        c *= 1.-.2*trough;
        c += vec3(.02,.16,.17)*halo*.34;
        c += vec3(.12,.62,.6)*vein*(.16+.22*halo);
        c += vec3(.62,.93,.88)*crest*.34;
        float foam = depth+.11*(wave-.45);
        float lace = smoothstep(.91,.98,foam)+.68*(1.-smoothstep(.003,.022,abs(foam-.78-.06*sin(t*1.6))));
        c += vec3(.72,.9,.85)*lace*(.29+smoothstep(.4,.82,wave)*.58);
        c += vec3(.07,.24,.23)*smoothstep(.71,.855,wave);
        c += vec3(1.,.58,.22)*pow(sun,16.)*smoothstep(.46,.78,wave)*1.5;
        c += vec3(.04,.32,.46)*pow(edge,3.);
        c = mix(c,c*vec3(.18,.225,.52)+vec3(.015,.021,.064)+vec3(.75,.31,.06)*pow(sun,9.)*wave,dusk);
        // Glowing plankton keeps the currents readable after dark.
        c += vec3(.03,.32,.36)*(vein*.55+halo*.2+crest*.5)*dusk*.5;
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
}

// The atmosphere is three nested shells that all travel with the planet:
// a thick displaced cumulus deck, a thin high cirrus veil above it, and an
// additive limb glow outside both. Thick banks bulge and turn opaque while
// thin fringes stay translucent, so the layers read from orbit without
// turning into a solid lid. Uniforms let the story and explore controls part
// the clouds around the centre of the view.
function atmosphere(lite) {
  const shared = {
    uTime: clock, uDusk: dusk,
    uSun: { value: new THREE.Vector3(3.8,3.4,1.65).normalize() },
    uRim: { value: new THREE.Vector3(2,1,-2).normalize() },
    uOpacity: { value: 1 }, uClear: { value: 0 }, uClearR: { value: .92 },
    uRelief: { value: lite ? 0 : 1 },
    uClearDir: { value: new THREE.Vector3(0,0,1) }
  };
  const NOISE = `
    float hash31(vec3 p) {
      p = fract(p*.1031);
      p += dot(p, p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float noise3(vec3 x) {
      vec3 i = floor(x), f = fract(x);
      f = f*f*(3.-2.*f);
      return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),
                     mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),
                     mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);
    }
    vec3 geo(float lon, float lat) {
      float a = radians(lon-128.), b = radians(lat), c = cos(b);
      return vec3(c*sin(a), sin(b), c*cos(a));
    }`;
  const WIND = `
    // Rotate p around axis c by ang, fading with angular distance from c.
    vec3 eddy(vec3 p, vec3 c, float ang, float falloff) {
      float f = ang*exp(-falloff*(1.-dot(p,c)));
      float cs = cos(f), sn = sin(f);
      return p*cs + cross(c,p)*sn + c*dot(c,p)*(1.-cs);
    }
    // Trade bands shear by latitude while four slow gyres turn: the cloud
    // banks ride this frame and keep circling the globe.
    vec3 drift(vec3 p, float t) {
      float a = t*.05*(.7+.3*cos(p.y*5.2));
      float c = cos(a), s = sin(a);
      vec3 q = vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z);
      q = eddy(q, geo(150., 21.), t*.17, 3.2);
      q = eddy(q, geo(-158., 8.), -t*.15, 3.6);
      q = eddy(q, geo(96., -27.), t*.13, 3.8);
      q = eddy(q, geo(-32., 6.), -t*.16, 3.4);
      return q;
    }`;
  const FRAME = `
    // Advected frame plus a domain warp whose three offsets each travel
    // through their noise volume: shapes keep folding, splitting and
    // dissolving instead of sliding around as one frozen pattern.
    vec3 frame(vec3 p, float t) {
      vec3 q = drift(p, t);
      vec3 w = vec3(noise3(q*2.3+vec3(0.,t*.07,0.)),
                    noise3(q*2.3+vec3(5.2,1.3,t*.06)),
                    noise3(q*2.3+vec3(t*.05,4.7,7.3)))-.5;
      return q + w*.27;
    }
    // x: thick core, y: bank, z: thin surrounding veil.
    vec3 density(float d) {
      return vec3(smoothstep(.635,.765,d), smoothstep(.585,.69,d), smoothstep(.525,.665,d));
    }`;
  const FIELD = `
    // Cloud cover: three octaves of drifting value noise.
    float field(vec3 q, float t) {
      return .58*noise3(q*3.2+vec3(0.,t*.05,t*.03))
           + .27*noise3(q*6.8+vec3(3.1,0.,1.2)+vec3(t*.075,0.,0.))
           + .15*noise3(q*14.2+vec3(0.,5.3,2.1)-vec3(0.,t*.1,0.));
    }`;
  const FIELD_FRAG = `
    // The same field per pixel, but octaves fade out as their wavelength nears
    // the pixel footprint (small canvases, the limb) and the weights
    // renormalise, so thin detail dissolves into soft haze instead of
    // shimmering as pixel noise.
    float field(vec3 q, float t) {
      float px = length(fwidth(q));
      float w2 = 1.-smoothstep(.3,.8,px*6.8);
      float w3 = 1.-smoothstep(.3,.8,px*14.2);
      float n = .58*noise3(q*3.2+vec3(0.,t*.05,t*.03))
              + .27*w2*noise3(q*6.8+vec3(3.1,0.,1.2)+vec3(t*.075,0.,0.))
              + .15*w3*noise3(q*14.2+vec3(0.,5.3,2.1)-vec3(0.,t*.1,0.));
      return n/(.58+.27*w2+.15*w3);
    }`;
  const LIGHT = `
    vec3 shade(vec3 n, float thick) {
      float lit = smoothstep(-.34,.55,dot(n,uSun));
      vec3 day = mix(vec3(.52,.64,.9), vec3(1.,.955,.88), lit);
      day = mix(day, vec3(1.,.72,.48), smoothstep(.1,.9,dot(n,uRim))*.42);
      vec3 night = mix(vec3(.15,.21,.37), vec3(.48,.56,.74), smoothstep(-.25,.65,dot(n,uRim)));
      vec3 c = mix(day, night, uDusk);
      return mix(c*vec3(.84,.9,1.), c*vec3(1.03,1.,.96), thick);
    }`;
  const DECK = 1.22, PUFF = .09, HAZE = 1.325, HALO = 1.34;

  // Geometry is kept just dense enough for the displaced silhouette; the lighter
  // tier drops segments because the shading is per-pixel either way.
  const deck = new THREE.Mesh(new THREE.SphereGeometry(1,lite ? 104 : 144,lite ? 60 : 88), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: shared,
    vertexShader: `
      uniform float uTime;
      varying vec3 vLocal, vNormal, vWorld;
      ${NOISE}${WIND}${FRAME}${FIELD}
      void main() {
        vec3 p = normalize(position);
        vec3 k = density(field(frame(p, uTime), uTime));
        vec4 world = modelMatrix*vec4(p*(${DECK.toFixed(3)}+${PUFF.toFixed(3)}*k.x+.016*k.z),1.);
        vLocal = p;
        vNormal = normalize(mat3(modelMatrix)*p);
        vWorld = world.xyz;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform float uTime, uDusk, uOpacity, uClear, uClearR, uRelief;
      uniform vec3 uSun, uRim, uClearDir;
      varying vec3 vLocal, vNormal, vWorld;
      ${NOISE}${WIND}${FRAME}${FIELD_FRAG}
      void main() {
        vec3 p = normalize(vLocal), n = normalize(vNormal);
        vec3 q = frame(p, uTime);
        float d = field(q, uTime);
        vec3 k = density(d);
        float ang = acos(clamp(dot(p,uClearDir),-1.,1.));
        float hole = mix(1., smoothstep(uClearR*.5,uClearR,ang), uClear);
        float facing = smoothstep(.03,.42,dot(normalize(cameraPosition-vWorld),n));
        float alpha = (k.z*.17 + k.y*.68 + k.x*.16)*uOpacity*hole*facing;
        if (alpha < .004) discard;
        // Sun-side optical depth: compare this sample with one a short way
        // toward the light. Where the sunward air is thicker the base falls
        // into shade; where it is thinner the top catches light. The lighter
        // tier keeps the plain normal lighting and skips the extra taps.
        float shade = 1.;
        if (uRelief > .5) {
          vec3 sunT = normalize(uSun - n*dot(n,uSun) + vec3(1e-4,0.,0.));
          shade = clamp(.6 + (d - field(q + sunT*.05, uTime))*4.4, 0., 1.);
        }
        float lit = smoothstep(-.3,.55,dot(n,uSun));
        float light = clamp(lit*(.36+.64*shade), 0., 1.);
        vec3 day = mix(vec3(.4,.53,.84), vec3(1.,.965,.9), light);
        day = mix(day, vec3(1.,.74,.5), smoothstep(.12,.9,dot(n,uRim))*.42);
        vec3 night = mix(vec3(.14,.2,.37), vec3(.45,.54,.74), smoothstep(-.22,.68,dot(n,uRim)));
        vec3 c = mix(day, night, uDusk);
        c = mix(c*vec3(.84,.9,1.), c, clamp(k.x*.6+.5*shade, 0., 1.));
        gl_FragColor = vec4(c, alpha);
        #include <colorspace_fragment>
      }`
  }));
  deck.renderOrder = 2;
  deck.frustumCulled = false;

  const cirrus = new THREE.Mesh(new THREE.SphereGeometry(HAZE,lite ? 56 : 80,lite ? 32 : 44), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: shared,
    vertexShader: `
      varying vec3 vLocal, vNormal, vWorld;
      void main() {
        vLocal = normalize(position);
        vNormal = normalize(mat3(modelMatrix)*vLocal);
        vec4 world = modelMatrix*vec4(position,1.);
        vWorld = world.xyz;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform float uTime, uDusk, uOpacity, uClear, uClearR;
      uniform vec3 uSun, uRim, uClearDir;
      varying vec3 vLocal, vNormal, vWorld;
      ${NOISE}${WIND}${LIGHT}
      void main() {
        vec3 p = normalize(vLocal), n = normalize(vNormal);
        vec3 q = drift(p, uTime*1.8);
        vec3 w = vec3(noise3(q*2.4+vec3(0.,uTime*.05,0.)),
                      noise3(q*2.4+vec3(3.3,1.1,uTime*.04)),
                      noise3(q*2.4+vec3(6.7,2.9,0.)))-.5;
        q += w*.35;
        // Fibrous streaks: noise stretched along latitude and combed by the
        // drift; the finer octave fades out near the pixel footprint.
        float px = length(fwidth(q));
        float w2 = 1.-smoothstep(.3,.8,px*6.6);
        float s1 = noise3(vec3(q.x*2.6, q.y*7.4, q.z*2.6)+vec3(0.,uTime*.06,0.));
        float s2 = noise3(vec3(q.x*5.4+3.1, q.y*13.5, q.z*5.4)+vec3(0.,uTime*.09,4.2));
        float wv = (s1*.66 + s2*w2*.34)/(.66+.34*w2);
        float ang = acos(clamp(dot(p,uClearDir),-1.,1.));
        float hole = mix(1., smoothstep(uClearR*.42,uClearR*.9,ang), uClear);
        float facing = smoothstep(.04,.42,dot(normalize(cameraPosition-vWorld),n));
        float alpha = smoothstep(.55,.8,wv)*.24*uOpacity*hole*facing;
        if (alpha < .004) discard;
        gl_FragColor = vec4(shade(n,.15), alpha);
        #include <colorspace_fragment>
      }`
  }));
  cirrus.renderOrder = 3;
  cirrus.frustumCulled = false;

  // The glow sits behind the two cloud shells so they stay crisp in front of it.
  const halo = new THREE.Mesh(new THREE.SphereGeometry(HALO,lite ? 32 : 48,lite ? 16 : 24), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uDusk: dusk },
    vertexShader: `
      varying vec3 vN;
      void main(){
        vN = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float uDusk;
      varying vec3 vN;
      void main(){
        float glow = smoothstep(0.,.44,abs(normalize(vN).z));
        gl_FragColor = vec4(mix(vec3(.19,.84,1.),vec3(.3,.62,1.),uDusk),glow*glow*(.16+.05*uDusk));
      }`
  }));
  halo.renderOrder = 1;

  const group = new THREE.Group();
  group.add(halo, deck, cirrus);
  return { group, uniforms: shared };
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
  const response = await fetch("./"+name+".glb.gz?v=atlas6");
  if (!response.ok) throw new Error("Cannot load "+name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Static hosts may apply Content-Encoding and unzip the file in transit.
  if (bytes[0] !== 31 || bytes[1] !== 139) return loader.parseAsync(bytes.buffer,"");
  if (!window.DecompressionStream) return loader.loadAsync("./"+name+".glb?v=atlas6");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return loader.parseAsync(await new Response(stream).arrayBuffer(),"");
}

// 小岚的脚底推进器：飞行时两只靴底各向下喷出一束等离子尾焰，像钢铁侠的
// 靴底火箭。每束尾焰是一个开口圆锥，用着色器按视角着色：正对镜头的轴心
// 是白热核心，越靠边缘越蓝、越淡，尾焰里叠加向下滚动的流动条纹，喷口下方
// 再串几颗马赫环亮点；靴底另有一颗加色混合的光球，把喷口和周围空气照亮。
// 油门同时控制尾焰的长度、粗细和亮度。
function bootJets() {
  const group = new THREE.Group();
  const PLUME = .56, ORB = .086;
  // Nozzle at y=0, tip at y=-PLUME so scaling y stretches the flame downward.
  const cone = new THREE.CylinderGeometry(.021, .09, PLUME, 24, 20, true);
  cone.translate(0, -PLUME/2, 0);
  const ball = new THREE.SphereGeometry(ORB, 16, 12);

  const plumeVertex = `
    uniform float uTime, uPhase, uLength;
    varying float vT, vAngle;
    varying vec3 vN, vV;
    void main() {
      vec3 p = position;
      float t = clamp(-p.y / ${PLUME.toFixed(3)}, 0., 1.);
      // The flame is never still: it sways and twists a little as it falls.
      p.x += (sin(t*5.5 - uTime*7. + uPhase) + .5*sin(t*11. - uTime*12. + uPhase*2.)) * .024 * t * t;
      p.z += cos(t*4. - uTime*6. + uPhase) * .012 * t * t;
      p.y *= uLength;
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      vT = t;
      vAngle = atan(position.x, position.z);
      gl_Position = projectionMatrix * mv;
    }`;
  const plumeFragment = `
    uniform float uTime, uPhase, uGain;
    varying float vT, vAngle;
    varying vec3 vN, vV;
    float hash(float n) { return fract(sin(n)*43758.5453); }
    float noise(float x) {
      float i = floor(x), f = fract(x);
      f = f*f*(3. - 2.*f);
      return mix(hash(i), hash(i + 1.), f);
    }
    void main() {
      float facing = clamp(abs(dot(normalize(vN), normalize(vV))), 0., 1.);
      // A soft tube of light: full along the centre line, gone at the rim.
      float beam = pow(facing, 1.45);
      float core = pow(facing, 6.5);
      // Plasma streams toward the tip while twisting around the axis.
      float flow = noise(vT*7.5 - uTime*8.5 + vAngle*1.7 + uPhase)*.62
                 + noise(vT*17. - uTime*15. + vAngle*4.3 + uPhase*3.1)*.38;
      float streak = .58 + .78*flow;
      // Tight at the nozzle, thinning out smoothly into the tail.
      float root = smoothstep(0., .04, vT);
      float tail = pow(1. - vT, 1.3);
      float hot = 1. - smoothstep(.08, .5, vT);
      // Mach diamonds: beads of light stacked just below the nozzle.
      float bead = pow(max(0., sin(vT*33. - .9)), 9.) * exp(-vT*4.4);
      float shiver = .87 + .13*sin(uTime*43. + uPhase*5.)*sin(uTime*29. + uPhase);
      float white = core*(hot*.95 + bead*1.7)*root;
      vec3 deep = vec3(.05, .28, .98);
      vec3 sky  = vec3(.2, .66, 1.);
      vec3 fire = vec3(.94, 1., 1.);
      vec3 col = mix(deep, sky, smoothstep(.04, .7, beam));
      col = mix(col, fire, clamp(white, 0., 1.));
      float alpha = (beam*tail*streak*root*.78 + white*.82) * shiver * uGain;
      gl_FragColor = vec4(col, clamp(alpha, 0., 1.));
    }`;
  const orbVertex = `
    uniform float uOrb;
    varying vec2 vP;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.);
      vec3 c = (modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;
      vP = (mv.xyz - c).xy / (length(modelViewMatrix[0].xyz)*uOrb);
      gl_Position = projectionMatrix * mv;
    }`;
  const orbFragment = `
    uniform float uTime, uPhase, uGain;
    varying vec2 vP;
    void main() {
      float r = length(vP);
      if (r > 1.) discard;
      float core = exp(-r*r*18.);
      float halo = exp(-r*r*5.);
      float shiver = .9 + .1*sin(uTime*41. + uPhase*5.)*sin(uTime*27. + uPhase);
      vec3 col = mix(vec3(.2, .66, 1.), vec3(1., .99, .96), clamp(core*1.3, 0., 1.));
      gl_FragColor = vec4(col, clamp((halo*.4 + core*.95)*shiver*uGain, 0., 1.));
    }`;
  const additive = {transparent:true, depthWrite:false, blending:THREE.AdditiveBlending};
  // Sole centres in the Scout mesh: the two feet sit at x = ±.052, y = -.27,
  // slightly behind the body's mid-plane. Each jet leans a touch outward and
  // back so the pair fans out under the drifting pose.
  const boots = [
    {x:-.052, tilt:-.17, phase:.4, gain:1., length:.97},
    {x:+.052, tilt:-.055, phase:2.6, gain:.9, length:1.03},
  ].map(boot => {
    const plume = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      ...additive, side:THREE.DoubleSide,
      uniforms:{uTime:clock, uPhase:{value:boot.phase}, uGain:{value:1}, uLength:{value:1}},
      vertexShader:plumeVertex, fragmentShader:plumeFragment
    }));
    plume.position.set(boot.x, -.263, -.053);
    plume.rotation.z = boot.tilt;
    const orb = new THREE.Mesh(ball, new THREE.ShaderMaterial({
      ...additive,
      uniforms:{uTime:clock, uPhase:{value:boot.phase + 1.3}, uGain:{value:1}, uOrb:{value:ORB}},
      vertexShader:orbVertex, fragmentShader:orbFragment
    }));
    orb.position.set(boot.x, -.271, -.053);
    plume.frustumCulled = orb.frustumCulled = false;
    group.add(plume, orb);
    return {...boot, plume, orb};
  });
  function set(t, throttle, gain) {
    for (const b of boots) {
      const breath = 1 + .045*Math.sin(t*39. + b.phase*7.)*Math.sin(t*23. + b.phase);
      const wide = .82 + .24*throttle;
      b.plume.scale.set(wide, b.length*throttle*breath, wide);
      b.plume.material.uniforms.uGain.value = gain*b.gain*(.86 + .2*throttle);
      b.orb.scale.setScalar(.78 + .34*throttle + .45*(breath - 1));
      b.orb.material.uniforms.uGain.value = gain*b.gain*(.8 + .25*throttle);
    }
  }
  return { group, set };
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

  const jets = bootJets();
  root.add(jets.group);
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
    // The thrusters burn while 小岚 is airborne, cut out as it settles onto
    // the desk, and flare up when it is startled into a wave.
    const flying = 1 - THREE.MathUtils.smoothstep(home, .02, .26);
    jets.group.visible = flying > 0;
    if (flying > 0) jets.set(t, flying*(1 + .55*burst), flying*(1 + .35*burst));
  }
  return { root, move, head, hand };
}

// Eight yachts sail endless random courses between continents. Each one walks
// a graph of open-ocean waypoints, so any random turn stays on water; the
// original heel and scale of every instance are kept and the hull follows the
// heading of its current leg.
function sailboats(sails) {
  const at = (lon, lat) => {
    const a = THREE.MathUtils.degToRad(lon-128), b = THREE.MathUtils.degToRad(lat), c = Math.cos(b);
    return new THREE.Vector3(c*Math.sin(a), Math.sin(b), c*Math.cos(a));
  };
  // Waypoints sit in open water; lanes join neighbours without crossing land.
  const ports = {
    nwp: at(165,28), np: at(-160,22), ep: at(-118,8), sp: at(-128,-28), sep: at(-92,-38),
    swp: at(-158,-28), tas: at(158,-32), coral: at(160,-12), south: at(128,-52),
    nat1: at(-48,32), nat2: at(-32,20), eq: at(-28,2), sat1: at(-22,-22), sat2: at(-8,-32),
    sat3: at(-30,-36), brazil: at(-32,-12), drake: at(-68,-58),
    ein: at(92,-18), win: at(62,-22), sin: at(80,-36), ain: at(108,-34), moz: at(42,-32), cape: at(20,-42)
  };
  const lanes = [
    ["nwp","np"],["np","ep"],["ep","sp"],["sp","sep"],["sep","swp"],["swp","tas"],
    ["tas","coral"],["coral","nwp"],["sp","swp"],["tas","south"],["south","ain"],
    ["south","sin"],["ain","sin"],["sin","ein"],["ein","win"],["win","sin"],
    ["win","moz"],["moz","cape"],["cape","sat2"],["sat2","sat1"],["sat1","eq"],
    ["eq","nat2"],["nat2","nat1"],["nat1","sat1"],["nat1","eq"],["sat3","brazil"],["brazil","eq"],
    ["sat3","sat2"],["sat3","drake"],["drake","sep"]
  ];
  const graph = {};
  for (const [a,b] of lanes) (graph[a] ||= []).push(b), (graph[b] ||= []).push(a);
  const rnd = Math.random;
  const count = sails?.isInstancedMesh ? sails.count : 0;
  const names = Object.keys(graph);
  const boats = [], heel = [], scale = [];
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), spot = new THREE.Vector3();
  for (let i=0;i<count;i++) {
    sails.getMatrixAt(i, mat);
    mat.decompose(spot, q, sc);
    heel.push(q.clone());
    scale.push(sc.clone());
    const from = names[Math.floor(rnd()*names.length)];
    const options = graph[from];
    const boat = {
      from, to: options[Math.floor(rnd()*options.length)], s: 0,
      speed: .045+rnd()*.05, bend: (rnd()-.5)*.15, phase: rnd()*6.2832,
      wobble: .12+rnd()*.16, heading: null
    };
    boat.s = rnd()*ports[boat.from].angleTo(ports[boat.to]);
    boats.push(boat);
  }
  const side = new THREE.Vector3(), ahead = new THREE.Vector3(), behind = new THREE.Vector3();
  const dir = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3();
  const origin = new THREE.Vector3(), forward = new THREE.Vector3();
  const basis = new THREE.Matrix4(), turn = new THREE.Quaternion(), instance = new THREE.Matrix4();
  // Point along the leg from a to b: great-circle interpolation bowed sideways
  // by `bend` so parallel boats never trace the same line.
  function leg(a, b, f, bend, out) {
    const ang = a.angleTo(b);
    const w = Math.sin(ang) || 1e-6;
    out.copy(a).multiplyScalar(Math.sin((1-f)*ang)/w).addScaledVector(b, Math.sin(f*ang)/w);
    if (bend) {
      side.crossVectors(a,b).normalize();
      out.addScaledVector(side, Math.sin(Math.PI*f)*bend*ang);
    }
    return out.normalize();
  }
  function update(t, dt) {
    if (!count || !(dt > 0)) return;
    for (let i=0;i<count;i++) {
      const boat = boats[i];
      let a = ports[boat.from], b = ports[boat.to], span = a.angleTo(b);
      boat.s += dt*boat.speed*(1 + boat.wobble*Math.sin(t*1.05+boat.phase));
      if (boat.s >= span) {
        const came = boat.from;
        boat.from = boat.to;
        const options = graph[boat.from].filter(name => name !== came);
        boat.to = options[Math.floor(rnd()*options.length)];
        boat.s = Math.min(boat.s - span, .001);
        boat.bend = (rnd()-.5)*.15;
        a = ports[boat.from]; b = ports[boat.to]; span = a.angleTo(b);
      }
      const f = Math.min(1, boat.s/span);
      leg(a, b, f, boat.bend, origin);
      leg(a, b, Math.min(1, f+.012), boat.bend, ahead);
      leg(a, b, Math.max(0, f-.012), boat.bend, behind);
      dir.copy(ahead).sub(behind);
      dir.addScaledVector(origin, -dir.dot(origin));
      if (dir.lengthSq() > 1e-10) dir.normalize();
      if (!boat.heading) boat.heading = dir.clone();
      else boat.heading.lerp(dir, 1-Math.exp(-dt*2.4));
      boat.heading.addScaledVector(origin, -boat.heading.dot(origin));
      if (boat.heading.lengthSq() < 1e-8) boat.heading.copy(dir);
      forward.copy(boat.heading).normalize();
      up.copy(origin);
      right.crossVectors(forward, up).normalize();
      basis.makeBasis(forward, up, right);
      turn.setFromRotationMatrix(basis).multiply(heel[i]);
      spot.copy(origin).multiplyScalar(1.0045 + .0022*Math.sin(t*1.9+boat.phase));
      instance.compose(spot, turn, scale[i]);
      sails.setMatrixAt(i, instance);
    }
    sails.instanceMatrix.needsUpdate = true;
  }
  return { update };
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
  const sails = mesh("Yacht");
  const enamel = new THREE.MeshStandardMaterial({ vertexColors:true,roughness:.82 });
  planet.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.material = enamel;
    obj.castShadow = obj.receiveShadow = obj.name !== "Ocean";
  });
  sails.material = enamel.clone();
  sails.material.side = THREE.DoubleSide;
  const fleet = sailboats(sails);
  // The fleet roams the whole globe, so the original bounding sphere is stale.
  sails.frustumCulled = false;
  mesh("Skyline").material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.11});
  mesh("Landmarks").material = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
  const windows = mesh("Windows");
  windows.castShadow = false;
  windows.material = new THREE.MeshBasicMaterial({color:0xffca67});
  mesh("Ocean").material = oceanMaterial(mesh("Coast"), lite);
  const air = atmosphere(lite);
  planet.add(air.group);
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
  const nav = [...document.querySelectorAll(".chapter button")];
  const ease = (x,min=0,max=1) => THREE.MathUtils.smoothstep(x,min,max);
  const pageGuide = new THREE.Vector3();
  const globeCenter = new THREE.Vector3(), helper = new THREE.Vector3();
  const viewAxis = new THREE.Vector3(), turn = new THREE.Quaternion();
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
    chapterControls(index);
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
    fleet.update(t, paused ? 0 : dt);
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
    // Part the cloud deck around whatever sits at the centre of the view and
    // thin it as the story dives to the city or desk, or as the wheel zooms in.
    const lift = clamp(camera.position.y,-.96,.96);
    air.uniforms.uClearDir.value.set(0,lift,Math.sqrt(1-lift*lift)).applyQuaternion(turn.copy(planet.quaternion).invert());
    const parting = exploring ? ease(zoom,1.08,1.85) : ease(progress,.12,.85)*(1-ease(night,0,.5));
    air.uniforms.uClear.value = parting;
    air.uniforms.uOpacity.value = exploring ? 1-.36*parting : (1-.42*p)*(1-.55*atDesk)*(1-.18*night);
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
    const playButton = get("#play");
    playButton.title = paused ? "播放" : "暂停";
    playButton.setAttribute("aria-label",playButton.title);
    playButton.classList.toggle("paused",paused);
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
    get("#explore").hidden = value;
    if (value) {
      focusBefore = document.activeElement;
      beforeExplore = target;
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
    } else request();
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
  get("#explore").onclick = () => explore(true);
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
  get("#archive").hidden = get("#play").hidden = get("#explore").hidden = get(".view-tools").hidden = false;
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
