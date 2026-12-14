import { projects } from "./projects.js";

const cards = document.querySelector(".cards");
for (const project of projects) {
  const link = document.createElement("a");
  link.href = project.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const frame = document.createElement("span");
  const image = new Image();
  image.alt = "";
  image.loading = "lazy";
  image.src = project.image;
  frame.append(image);
  const title = document.createElement("h3");
  title.textContent = project.title;
  const details = document.createElement("p");
  details.textContent = project.capabilities.slice(0, 3).join(" · ");
  link.append(frame, title, details);
  cards.append(link);
}

const header = document.querySelector("header");
const links = [...document.querySelectorAll("nav a")];
const sections = links.map(link => document.querySelector(link.hash));
const stages = [...document.querySelectorAll(".stage")];
const info = document.querySelectorAll(".info");
const counter = document.querySelector("output");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const workspace = document.querySelector(".workspace");
const hint = workspace.querySelector(".scroll");
const scanner = document.querySelector(".scanner");
const clamp = value => Math.min(1, Math.max(0, value));
let scene;

function update() {
  const still = !scene || motion.matches;
  document.body.classList.toggle("animated", !still);
  const [about, projects, contact] = sections.map(section => section.getBoundingClientRect());
  const page = stages[0].clientHeight;
  const turn = clamp(1 - about.top / page);
  hint.hidden = !still && turn >= 1 / 12;
  const lift = turn * (1.16 - .16 * turn);
  if (!still) {
    workspace.style.setProperty("--lift", `translate(${turn * 9}vw, ${-lift * page}px)`);
    workspace.style.setProperty("--corner", `${48 * clamp(turn * 5)}px`);
    workspace.style.setProperty("--title-y", `${-lift * page}px`);
    workspace.style.setProperty("--hint", clamp(1 - turn * 12));
    scanner.style.setProperty("--details", clamp((turn - .86) / .14));
  }
  const active = contact.top <= page * .45 ? 2 : projects.top <= page * .4 ? 1 : about.top <= page * .4 ? 0 : -1;
  header.classList.toggle("blue", about.top < 50 && projects.top > 50);
  header.classList.toggle("over-grid", !still && turn * innerWidth * .09 > 38 && projects.top > 50);
  links.forEach((link, i) => {
    if (active === i) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
  const progress = still ? 1 : clamp(-about.top / Math.max(1, about.height - page));
  info.forEach((panel, i) => panel.classList.toggle("pending", progress < [0, .2, .5][i]));
  const scan = still ? .27 : Math.min(1, .22 * clamp((turn - .55) / .45) + progress * .87);
  counter.textContent = String(Math.round(scan * 100)).padStart(3, "0");
  const index = projects.top > 0 ? (still && turn > .5 ? 1 : 0) : contact.top < innerHeight ? 2 : -1;
  scene?.show(stages[index], index, { scan, still, turn: still ? index : turn, lift: still ? index : lift });
}
window.addEventListener("scroll", update, { passive: true });
window.addEventListener("resize", update);
motion.addEventListener("change", update);
update();

import("./scenes.js").then(module => module.createScenes()).then(result => {
  scene = result;
  update();
  if (links.some(link => link.hash === location.hash)) {
    document.querySelector(location.hash).scrollIntoView({ behavior: "instant" });
    update();
  }
}).catch(error => console.warn("3D 场景不可用，保留静态预览", error));
