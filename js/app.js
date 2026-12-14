import { projects } from "./projects.js";

const app = document.querySelector("#app");
const projectStage = document.querySelector("#project-stage");
const markersHost = document.querySelector("#markers");
const indexHost = document.querySelector("#lab-index");
const fallback = document.querySelector("#preview-fallback");
const enterLink = document.querySelector("#enter-project");
const title = document.querySelector("#project-title");
const kicker = document.querySelector("#project-kicker");
const coordinate = document.querySelector("#project-coordinate");
const description = document.querySelector("#project-description");
const capabilities = document.querySelector("#capability-list");
const clock = document.querySelector("#clock");
const portalButton = document.querySelector("#portal-entry");
const portalTransition = document.querySelector("#portal-transition");
const portalStatus = document.querySelector("#portal-status");
const portalProgressBar = document.querySelector("#portal-progress-bar");
const portalPercent = document.querySelector("#portal-percent");
const galleryUi = document.querySelector("#gallery-ui");
const galleryFocus = document.querySelector("#gallery-focus");
const galleryFocusLab = document.querySelector("#gallery-focus-lab");
const galleryFocusTitle = document.querySelector("#gallery-focus-title");
const galleryFocusAction = document.querySelector("#gallery-focus-action");
const galleryError = document.querySelector("#gallery-error");
const galleryErrorCopy = document.querySelector("#gallery-error-copy");
const sceneHost = document.querySelector("#scene");
const openGallery = document.querySelector("#open-gallery");
const enablePlanet = document.querySelector("#enable-planet");
const planetControls = document.querySelector("#planet-controls");
const planetStatus = document.querySelector("#planet-status");
const closeButton = document.querySelector("#close-project");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const clockFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
});
const markerElements = new Map();
const indexElements = new Map();
let selectedProject = null;
let projectTrigger = null;
let planet;
let planetPromise;
let sceneInView = true;
let gallery;
let galleryCreationPromise;
let galleryReady = false;
let portalJourneyComplete = false;
let currentLoadProgress = 0;
let galleryRevealPending = false;

function syncSceneMenuState() {
  const activeIndex = gallery?.roomSceneIndex ?? 0;
  gallerySceneMenu?.querySelectorAll(".gallery-scene-option").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.sceneIndex) === activeIndex);
  });
}

function setSceneMenuOpen(open) {
  if (!gallerySceneMenu || !gallerySwitch) return;
  gallerySceneMenu.hidden = !open;
  gallerySwitch.setAttribute("aria-expanded", String(open));
  if (open) syncSceneMenuState();
}

function toggleSceneMenu() {
  setSceneMenuOpen(Boolean(gallerySceneMenu?.hidden));
}

function updateMarkerPosition(id, position) {
  const marker = markerElements.get(id);
  if (!marker) return;
  const interactive = position.inView && position.visibility > 0.08;
  if (marker.tabIndex !== (interactive ? 0 : -1)) {
    marker.tabIndex = interactive ? 0 : -1;
    marker.setAttribute("aria-hidden", String(!interactive));
  }
  if (!position.inView) {
    marker.style.opacity = "0";
    return;
  }
  marker.style.setProperty("--marker-x", `${position.x.toFixed(1)}px`);
  marker.style.setProperty("--marker-y", `${position.y.toFixed(1)}px`);
  const opacity = selectedProject && selectedProject.id !== id ? 0.25 : 0.2 + position.visibility * 1.2;
  marker.style.opacity = Math.min(1, opacity).toFixed(2);
  marker.style.setProperty("--depth-scale", String(0.78 + Math.max(0, position.visibility) * 0.22));
  marker.style.zIndex = String(Math.round(10 + position.visibility * 10));
}

function updatePortalPosition(position) {
  const visible = position.inView && position.visibility > 0.08 && app.dataset.state === "idle";
  portalButton.classList.toggle("is-visible", visible);
  if (portalButton.tabIndex !== (visible ? 0 : -1)) {
    portalButton.tabIndex = visible ? 0 : -1;
    portalButton.setAttribute("aria-hidden", String(!visible));
  }
  if (!visible) return;
  portalButton.style.setProperty("--portal-x", `${position.x.toFixed(1)}px`);
  portalButton.style.setProperty("--portal-y", `${position.y.toFixed(1)}px`);
  portalButton.style.setProperty("--portal-depth", String(0.82 + Math.max(0, position.visibility) * 0.18));
}

function createInterface() {
  projects.forEach((project) => {
    const marker = document.createElement("button");
    marker.className = "location-marker";
    marker.type = "button";
    marker.style.setProperty("--marker-size", `${project.size}px`);
    marker.setAttribute("aria-label", `打开 ${project.title}`);
    marker.setAttribute("aria-pressed", "false");
    marker.setAttribute("aria-hidden", "true");
    marker.tabIndex = -1;
    marker.innerHTML = `
      <span class="marker-ring" aria-hidden="true"></span>
      <span class="marker-core" aria-hidden="true"></span>
      <span class="marker-label">${project.lab} / ${project.short}</span>
    `;
    marker.addEventListener("click", () => selectProject(project.id, marker));
    bindOrbitPause(marker);
    markersHost.appendChild(marker);
    markerElements.set(project.id, marker);

    let indexLink = indexHost.querySelector(`[data-project="${project.id}"]`);
    if (!indexLink) {
      indexLink = document.createElement("a");
      indexLink.className = "index-button";
      indexLink.innerHTML = `<b>${project.lab}</b><span>${project.title}</span>`;
      indexHost.appendChild(indexLink);
    }
    indexLink.href = project.url;
    indexLink.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectProject(project.id, indexLink);
    });
    indexElements.set(project.id, indexLink);
  });
}

function bindOrbitPause(element) {
  const update = () => planet?.setPointerPaused(element.matches(":hover, :focus-visible"));
  for (const event of ["mouseenter", "mouseleave", "focus", "blur"]) {
    element.addEventListener(event, update);
  }
}

function buildCapabilities(project) {
  const items = project.capabilities.map((capability, index) => {
    const item = document.createElement("li");
    const number = document.createElement("b");
    number.textContent = String(index + 1).padStart(2, "0");
    item.append(number, capability);
    return item;
  });
  capabilities.replaceChildren(...items);
}

function selectProject(id, trigger) {
  const project = projects.find((item) => item.id === id);
  if (!project) return;
  if (trigger) projectTrigger = trigger;
  selectedProject = project;
  app.scrollLeft = 0;
  app.dataset.state = "active";
  planet?.select(project);
  projectStage.setAttribute("aria-hidden", "false");
  projectStage.inert = false;
  coordinate.textContent = `LAB COORDINATE ${project.lab}`;
  title.textContent = project.title;
  kicker.textContent = project.kicker;
  description.textContent = project.description;
  fallback.src = project.image;
  enterLink.href = project.url;
  buildCapabilities(project);

  markerElements.forEach((element, markerId) => {
    const active = markerId === id;
    element.classList.toggle("is-selected", active);
    element.setAttribute("aria-pressed", String(active));
  });
  indexElements.forEach((element, markerId) => {
    element.classList.toggle("is-selected", markerId === id);
  });
  if (trigger) closeButton.focus({ preventScroll: true });
}

function closeProject() {
  const previous = selectedProject;
  app.dataset.state = "idle";
  projectStage.setAttribute("aria-hidden", "true");
  projectStage.inert = true;
  selectedProject = null;
  app.scrollLeft = 0;
  planet?.clearSelection();
  markerElements.forEach((element) => {
    element.classList.remove("is-selected");
    element.setAttribute("aria-pressed", "false");
  });
  indexElements.forEach((element) => element.classList.remove("is-selected"));
  if (projectTrigger) {
    const target = projectTrigger.tabIndex < 0 ? indexElements.get(previous?.id) : projectTrigger;
    target?.focus({ preventScroll: true });
    projectTrigger = null;
  }
}

function updateGalleryFocus(project) {
  const hasProject = Boolean(project);
  galleryFocus.classList.toggle("is-project", hasProject);
  galleryFocusLab.textContent = hasProject ? `LAB ${project.lab} / ${project.short}` : "探索空间";
  galleryFocusTitle.textContent = hasProject ? project.title : "靠近墙面作品并点击查看";
  galleryFocusAction.textContent = hasProject ? "点击或按 E 打开作品" : "WASD 移动 · 鼠标环视 · Shift 慢跑";
}

function updateGalleryProgress(progress) {
  currentLoadProgress = Math.max(currentLoadProgress, progress);
  const percent = Math.round(currentLoadProgress * 100);
  portalProgressBar.style.width = `${percent}%`;
  portalPercent.textContent = `${String(percent).padStart(2, "0")}%`;
  if (percent < 14) portalStatus.textContent = "建立空间连接";
  else if (percent < 72) portalStatus.textContent = "载入艺术空间";
  else if (percent < 94) portalStatus.textContent = "唤醒空间角色";
  else portalStatus.textContent = "准备漫游";
}

async function createGallery() {
  if (gallery) return gallery;
  if (!galleryCreationPromise) {
    galleryCreationPromise = import("./gallery.js").then(({ GalleryExperience }) => {
      gallery = new GalleryExperience({
        renderer: planet.renderer,
        projects,
        onFocusProject: updateGalleryFocus,
        onExit: returnToPlanet,
        mobileStick: document.querySelector("#mobile-stick"),
        mobileKnob: document.querySelector("#mobile-stick-knob"),
        mobileRunButton: document.querySelector("#mobile-run")
      });
      gallery.setInView(sceneInView && !document.hidden);
      return gallery;
    }).catch((error) => {
      galleryCreationPromise = null;
      throw error;
    });
  }
  return galleryCreationPromise;
}

async function ensureGalleryLoaded() {
  if (galleryReady) return gallery;
  const experience = await createGallery();
  await experience.load(updateGalleryProgress);
  galleryReady = true;
  revealGalleryWhenReady();
  return experience;
}

function revealGalleryWhenReady() {
  if (!galleryReady || !portalJourneyComplete || galleryRevealPending) return;
  galleryRevealPending = true;
  portalStatus.textContent = "空间已就绪";
  portalProgressBar.style.width = "100%";
  portalPercent.textContent = "100%";
  app.dataset.state = "portal-blackout";

  // Finish the planet shot in a true black frame, switch renderers while the
  // frame is covered, then reveal the gallery from black.
  window.setTimeout(() => {
    planet.setActive(false);
    gallery.activate();
    app.dataset.state = "gallery-reveal";
    galleryUi.setAttribute("aria-hidden", "false");
    window.setTimeout(() => {
      app.dataset.state = "gallery";
      portalTransition.setAttribute("aria-hidden", "true");
      galleryRevealPending = false;
      document.querySelector("#gallery-back").focus({ preventScroll: true });
    }, 100);
  }, motionPreference.matches ? 0 : 420);
}

function showGalleryError(error) {
  console.error("Unable to initialize the gallery.", error);
  app.dataset.state = "gallery-error";
  portalJourneyComplete = true;
  planet.setActive(false);
  gallery?.deactivate();
  galleryError.hidden = false;
  galleryErrorCopy.textContent = "模型暂时无法载入，请检查网络连接后重试。";
  document.querySelector("#gallery-retry").focus();
}

async function enterGallery() {
  if (!["idle", "active"].includes(app.dataset.state)) return;
  openGallery.disabled = true;
  const readyPlanet = await startPlanet();
  openGallery.disabled = false;
  if (!readyPlanet || !["idle", "active"].includes(app.dataset.state)) return;
  if (selectedProject) closeProject();
  currentLoadProgress = 0;
  portalJourneyComplete = false;
  galleryRevealPending = false;
  galleryError.hidden = true;
  updateGalleryProgress(galleryReady ? 1 : 0.01);
  app.dataset.state = "portal";
  portalTransition.setAttribute("aria-hidden", "false");
  portalButton.classList.remove("is-visible");
  portalButton.tabIndex = -1;
  portalButton.setAttribute("aria-hidden", "true");

  ensureGalleryLoaded().catch(showGalleryError);
  planet.enterPortal(() => {
    portalJourneyComplete = true;
    if (!galleryReady) app.dataset.state = "gallery-loading";
    revealGalleryWhenReady();
  });
}

function returnToPlanet() {
  gallery?.deactivate();
  galleryUi.setAttribute("aria-hidden", "true");
  galleryError.hidden = true;
  app.dataset.state = "portal";
  portalTransition.setAttribute("aria-hidden", "false");
  planet.renderer.setClearColor(0x000000, 0);
  planet.renderer.toneMappingExposure = 1.15;
  planet.resetPortal();
  window.setTimeout(() => {
    app.dataset.state = "idle";
    portalTransition.setAttribute("aria-hidden", "true");
    planet.requestFrame();
    openGallery.focus({ preventScroll: true });
  }, motionPreference.matches ? 0 : 420);
}

function updateClock() {
  clock.textContent = `UTC+8 / ${clockFormatter.format(new Date())}`;
}

function syncSceneVisibility() {
  const visible = sceneInView && !document.hidden;
  planet?.setInView(visible);
  gallery?.setInView(visible);
}

function startPlanet() {
  if (planetPromise) return planetPromise;
  enablePlanet.disabled = true;
  planetPromise = import("./planet.js").then(({ DigitalPlanet }) => {
    const experience = new DigitalPlanet(sceneHost, projects, updateMarkerPosition, updatePortalPosition);
    experience.setInView(sceneInView && !document.hidden);
    experience.initialize();
    planet = experience;
    if (selectedProject) planet.select(selectedProject);
    app.classList.add("has-planet");
    planetControls.hidden = false;
    enablePlanet.hidden = true;
    return planet;
  }).catch((error) => {
    console.warn("Unable to initialize the digital planet.", error);
    planetStatus.textContent = "当前无法启动 3D，可以从实验索引继续浏览。";
    enablePlanet.hidden = true;
    openGallery.hidden = true;
    return null;
  });
  return planetPromise;
}

function initialize() {
  createInterface();
  updateClock();
  window.setInterval(updateClock, 1000);

  openGallery.hidden = false;
  if (motionPreference.matches || navigator.connection?.saveData) {
    enablePlanet.hidden = false;
  } else {
    requestAnimationFrame(() => requestAnimationFrame(startPlanet));
  }

  new IntersectionObserver(([entry]) => {
    sceneInView = entry.isIntersecting;
    syncSceneVisibility();
  }).observe(sceneHost);
  document.addEventListener("visibilitychange", syncSceneVisibility);
  closeButton.addEventListener("click", closeProject);
  openGallery.addEventListener("click", enterGallery);
  enablePlanet.addEventListener("click", async () => {
    if (await startPlanet()) document.querySelector('[data-zoom="out"]').focus({ preventScroll: true });
  });
  document.querySelector('[data-zoom="out"]').addEventListener("click", () => planet?.adjustZoom(0.08));
  document.querySelector('[data-zoom="in"]').addEventListener("click", () => planet?.adjustZoom(-0.08));
  document.querySelector("#reset-planet").addEventListener("click", () => planet?.resetView());
  portalButton.addEventListener("click", enterGallery);
  bindOrbitPause(portalButton);
  document.querySelector("#gallery-switch").addEventListener("click", () => gallery?.switchScene());
  document.querySelector("#gallery-back").addEventListener("click", returnToPlanet);
  document.querySelector("#gallery-error-back").addEventListener("click", returnToPlanet);
  document.querySelector("#gallery-retry").addEventListener("click", () => {
    galleryError.hidden = true;
    app.dataset.state = "gallery-loading";
    currentLoadProgress = 0;
    ensureGalleryLoaded().catch(showGalleryError);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !gallerySceneMenu?.hidden) {
      setSceneMenuOpen(false);
      return;
    }
    if (event.key === "Escape" && selectedProject) {
      closeProject();
      return;
    }
    if (!selectedProject || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const current = projects.findIndex((project) => project.id === selectedProject.id);
    const direction = event.key === "ArrowRight" ? 1 : -1;
    selectProject(projects[(current + direction + projects.length) % projects.length].id);
  });
}

initialize();
