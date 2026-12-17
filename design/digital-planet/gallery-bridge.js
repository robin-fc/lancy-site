import * as THREE from "../../vendor/three.module.min.js";
import { replacePlayerHead } from "../../js/portrait.js";
import { GalleryExperience } from "../../js/gallery.js";
import { projects } from "../../js/projects.js";

const get = selector => document.querySelector(selector);

// Keep every listener scoped to the visit. The story and the gallery share one canvas.
class Visit extends GalleryExperience {
  async load(report) {
    // Enter through the circular exhibition. Fetch the other rooms only on request.
    this.sceneNames = ["round","art","room","dining"];
    const files = ["gallery_round_flatfloor_baked.glb","greeting_waving_110_frames_loop.glb",
      "male_slow_walk_40_frames_loop.glb","male_jogging_30_frames_loop.glb","lancy-head.glb"];
    let complete = 0;
    const [round,greeting,walk,jog,portrait] = await Promise.all(files.map(async file => {
      const gltf = await this.loader.loadAsync(file);
      report(++complete/(files.length+1));
      return gltf;
    }));
    this.setupRoom(round.scene,{alternate:true});
    this.rooms.round = round.scene;
    this.setRoom(round.scene);
    // The original switcher repositions its globe. Leave the sightline to the work clear.
    this.earth = new THREE.Group();
    this.earthOrigin = this.earth.position.clone();
    this.setupPlayer(walk,jog,greeting);
    for (const model of [this.greetingModel,this.slowModel,this.jogModel]) {
      replacePlayerHead(model,portrait.scene);
    }
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.3,1),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:"varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:"varying vec2 v; void main(){gl_FragColor=vec4(.02,.01,.04,.42*(1.-smoothstep(.02,.5,length(v-.5))));}"
    }));
    contact.rotation.x = -Math.PI/2;
    contact.position.y = .012;
    this.player.add(contact);
    this.frameRoom();
    this.createProjectFrames();
    this.loaded = true;
    report(1);
  }

  // Use the original framed surfaces, replacing the numbered placeholders with
  // stills from this story. Match each crop to the aspect ratio of its mount.
  picture(index,aspect) {
    const id = "still-"+["orbit","shanghai","home","page","night"][Math.abs(index)%5];
    const url = document.getElementById(id)?.textContent || id+".jpg";
    this.pictures ??= new Map();
    if (!this.pictures.has(id)) {
      const image = new Image();
      image.src = url;
      this.pictures.set(id,image);
    }
    const image = this.pictures.get(id);
    const map = new THREE.Texture(image);
    if (image.complete) map.needsUpdate = true;
    else image.addEventListener("load",() => { map.needsUpdate = true; },{once:true});
    map.colorSpace = THREE.SRGBColorSpace;
    map.repeat.x = aspect*9/16;
    map.offset.x = (1-map.repeat.x)/2;
    return new THREE.MeshBasicMaterial({map,toneMapped:false,side:THREE.DoubleSide});
  }

  setupRoom(room,options) {
    super.setupRoom(room,options);
    const key = options?.alternate ? "round" :
      room.getObjectByName("Floor_Tile11_lambert3_0") ? "room" :
      room.getObjectByName("floor_floor_0") ? "dining" : "art";
    // Source scenes have different units. Scale their furniture to a 1.76 m avatar.
    const factor = {round:.39,room:.18,dining:.41,art:1}[key];
    room.scale.multiplyScalar(factor);
    room.position.multiplyScalar(factor);
    room.updateMatrixWorld(true);
    room.userData.roomBounds.min.multiplyScalar(factor);
    room.userData.roomBounds.max.multiplyScalar(factor);
    if (key!=="art") room.userData.floorLevel = key==="room" ? .933*factor : 0;
    if (key==="round") {
      room.traverse(child => {
        const match = /^Image_([HV])_0(\d)/.exec(child.material?.name);
        if (!match) return;
        const horizontal = match[1]==="H";
        child.material.map?.dispose();
        child.material.dispose();
        child.material = this.picture(+match[2]+(horizontal ? 0 : 3),horizontal ? 1.35 : .69);
      });
    }
    if (key==="art") {
      const wall = new THREE.Group();
      room.traverse(child => {
        if (child.material?.name!=="material_5") return;
        const box = new THREE.Box3().setFromObject(child);
        const size = box.getSize(new THREE.Vector3());
        if (Math.abs(size.x-.83)>.025 || Math.abs(size.y-1.23)>.025) return;
        const frameCenterX = (box.min.x+box.max.x)/2;
        const frame = new THREE.Mesh(new THREE.PlaneGeometry(.735,1.14),this.picture(Math.round((frameCenterX+10.7)/2.05),.645));
        box.getCenter(frame.position);
        frame.position.z += frame.position.z<4 ? .014 : -.014;
        wall.add(frame);
      });
      room.attach(wall);
    }
  }

  createProjectFrames() {
    if (!this.collision) return;
    super.createProjectFrames();
    this.frameGroups[0].position.x = -5;
  }

  frameRoom() {
    const key = this.sceneNames[this.currentSceneIndex];
    this.player.scale.setScalar(1);
    this.cameraPitch = .135;
    this.cameraYaw = 0;
    this.cameraDistance = 3.9;
    this.player.rotation.y = 0;
    if (key==="round") {
      this.player.position.set(0,0,-3.8);
      this.cameraYaw = .11;
    } else if (key==="room") {
      this.player.position.set(0,this.floorLevel,.65);
      this.walkBounds = {minX:-.84,maxX:1.06,minZ:.05,maxZ:.75};
      this.cameraYaw = .32;
      this.cameraPitch = .36;
    } else if (key==="dining") {
      this.player.position.set(-.75,0,.3);
      this.walkBounds = {minX:-3.5,maxX:0,minZ:-2.6,maxZ:2.6};
      this.cameraYaw = -.78;
      this.player.rotation.y = this.cameraYaw;
    } else {
      this.collision.globe.radius = 0;
    }
    this.updateCameraPosition(1);
  }

  updateMovement(delta) {
    super.updateMovement(delta);
    if (this.room===this.rooms.round && this.player.position.length()>8.45) {
      this.player.position.setLength(8.45);
    }
  }

  async switchScene() {
    const previous = this.room;
    await super.switchScene();
    if (this.active && previous!==this.room) this.frameRoom();
  }

  bindControls() {
    this.session = new AbortController();
    const listen = (target,type,fn) => target.addEventListener(type,fn,{signal:this.session.signal});
    listen(window,"resize",this.resize);
    listen(window,"keydown",this.handleKeyDown);
    listen(window,"keyup",this.handleKeyUp);
    listen(window,"blur",() => this.keys.clear());
    listen(this.canvas,"pointerdown",e => {
      if (!e.isPrimary || e.button!==0 || !this.active) return;
      this.handlePointerDown({button:0,pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY});
    });
    listen(this.canvas,"pointermove",e => { if (e.isPrimary) this.handlePointerMove(e); });
    listen(this.canvas,"pointerup",e => { if (e.isPrimary) this.handlePointerUp(e); });
    listen(this.canvas,"lostpointercapture",() => { this.dragging = false; });
    listen(this.canvas,"wheel",e => {
      if (!this.active || e.ctrlKey) return;
      e.preventDefault();
      this.adjustCameraDistance(e.deltaY*.0024);
    });
    const stick = get("#stick");
    const move = e => {
      if (!stick.hasPointerCapture(e.pointerId)) return;
      const box = stick.getBoundingClientRect();
      const x = e.clientX-box.left-box.width/2, y = e.clientY-box.top-box.height/2;
      const r = Math.max(box.width*.34,Math.hypot(x,y));
      this.joystick.set(x/r,-y/r);
      stick.firstElementChild.style.transform = "translate("+x*33/r+"px,"+y*33/r+"px)";
    };
    listen(stick,"pointerdown",e => {
      if (this.greetingActive) this.switchFromGreeting();
      stick.setPointerCapture(e.pointerId);
      move(e);
    });
    listen(stick,"pointermove",move);
    listen(stick,"lostpointercapture",() => {
      this.joystick.set(0,0);
      stick.firstElementChild.style.transform = "";
    });
    listen(document,"visibilitychange",() => this.setInView(!document.hidden));
  }

  resize() {
    super.resize();
    if (this.active && this.lite) this.renderer.setPixelRatio(1);
  }

  updateCoords() {}
  updateGreetingDialogPosition() {}

  dispose() {
    this.deactivate();
    this.session.abort();
    clearTimeout(this._greetingTimer);
    get("#stick span").style.transform = "";
    const textures = new Set();
    this.scene.traverse(obj => {
      obj.geometry?.dispose();
      obj.skeleton?.dispose();
      if (!obj.material) return;
      for (const mat of [obj.material].flat()) {
        for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
        mat.dispose();
      }
    });
    for (const texture of textures) {
      texture.dispose();
      texture.image?.close?.();
    }
    this.pictures?.clear();
    this.scene.clear();
  }
}

export async function visit({renderer,loadAsset,lite,progress,exit,signal}) {
  const items = projects.filter(p => p.id==="resume").map(p => ({
    ...p, image:get("#embedded-resume")?.textContent || "../../"+p.image
  }));
  const gallery = new Visit({renderer,projects:items,onExit:exit});
  gallery.lite = lite;
  gallery.loader.load = (url,done,report,reject) => {
    loadAsset(gallery.loader,url.split("/").pop().split("?")[0],signal).then(done,reject);
  };
  const dispose = () => gallery.dispose();
  signal.addEventListener("abort",dispose,{once:true});
  try {
    await gallery.load(progress);
    if (signal.aborted) { dispose(); return; }
    gallery.setInView(!document.hidden);
    gallery.activate();
    const switcher = get("#gallery-switch");
    switcher.onclick = () => gallery.switchScene();
    const exhibit = get("#exhibit");
    exhibit.onclick = () => gallery.openProject(items[0]);
    signal.addEventListener("abort",() => {
      switcher.onclick = exhibit.onclick = null;
      switcher.disabled = false;
    },{once:true});
  } catch (error) {
    signal.removeEventListener("abort",dispose);
    dispose();
    throw error;
  }
}
