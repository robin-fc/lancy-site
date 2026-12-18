const get = selector => document.querySelector(selector);
const levels = { auto:"自动", high:"精细", low:"轻量", static:"静态" };
const query = new URLSearchParams(location.search);
export const quality = Object.hasOwn(levels,query.get("detail")) ? query.get("detail") : "auto";

function resume(onApply) {
  const form = get("#profile");
  let changed = false;
  function preview() {
    const data = Object.fromEntries(new FormData(form));
    for (const field of document.querySelectorAll("#proof [data-field]")) {
      field.textContent = data[field.dataset.field];
    }
    const words = [...new Set(data.keywords.trim().split(/[，、,；;\s]+/).filter(Boolean))];
    const source = [data.role,data.project,data.summary,data.skills].join(" ").toLowerCase();
    const missing = words.filter(word => !source.includes(word.toLowerCase()));
    get("#check").textContent = words.length ?
      "已匹配 "+(words.length-missing.length)+" / "+words.length+
        (missing.length ? "　未提及 "+missing.join("、") : "") : "输入关键词后会在本页检查";
    return data;
  }
  form.onsubmit = event => event.preventDefault();
  form.oninput = () => { changed = true; preview(); };
  preview();
  get("#editor").addEventListener("close",() => {
    if (changed) onApply(preview());
    changed = false;
  });
  get("#print").onclick = () => window.print();
  get("#download").onclick = () => {
    const {author,role,project,summary,skills} = preview();
    const markdown = ["# "+author,role,"## 项目经历","### "+project,summary,"## 技能",skills].join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([markdown],{type:"text/markdown;charset=utf-8"}));
    link.download = "resume.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  };
}

// Both the WebGL story and its stills use the same navigation states.
export function chapterControls(index,staticMode=false) {
  const next = get("#next");
  const label = index===4 ? (staticMode ? "回到开头" : "自由探索") :
    index===1 ? "进入工作室" : "下一幕";
  get(".stage").dataset.chapter = index;
  get("#extra").hidden = staticMode || index!==2;
  get("#edit").hidden = index!==3;
  get("#skip").textContent = index===4 ? "回到开头" : "跳过故事";
  next.setAttribute("aria-label",label);
  next.title = label;
  next.querySelector("span").textContent = label;
  next.querySelector("span").hidden = !get("#extra").hidden || !get("#edit").hidden;
  document.querySelectorAll(".chapter button").forEach((button,i) => {
    if (i===index) button.setAttribute("aria-current","step");
    else button.removeAttribute("aria-current");
  });
}

function bindMenu() {
  const menu = get("#menu");
  const trigger = menu.querySelector("summary");
  function dismiss() {
    menu.open = false;
    trigger.focus({preventScroll:true});
  }
  document.addEventListener("pointerdown",event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("focusin",event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("click",event => {
    if (event.target.closest("nav a,nav button") && !event.target.closest(".view-tools")) dismiss();
  },true);
  window.addEventListener("keydown",event => {
    if (menu.open && event.key==="Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    }
  },true);
}

export function controls({mode,apply,block,seek,sound}) {
  const options = get("#options"), editor = get("#editor");
  function open(dialog) {
    block(true);
    document.documentElement.classList.add("dialog-open");
    dialog.showModal();
  }
  for (const dialog of [options,editor]) {
    dialog.querySelector(".close").onclick = () => dialog.close();
    dialog.onclose = () => {
      document.documentElement.classList.remove("dialog-open");
      block(false);
    };
  }
  bindMenu();
  resume(apply);
  get("#edit").onclick = () => open(editor);
  get("#settings").hidden = false;
  get("#settings").onclick = () => open(options);
  get("#skip").hidden = false;
  get("#skip").onclick = () => {
    options.close();
    seek(get(".stage").dataset.chapter==="4" ? 0 : 4,true);
  };
  get("#quality").textContent = "当前使用"+levels[mode]+"画面，切换后会重新加载。";
  for (const button of document.querySelectorAll("[data-level]")) {
    button.setAttribute("aria-pressed",String(button.dataset.level===quality));
    button.onclick = () => {
      const key = button.dataset.level;
      if (key===quality && (key===mode || key==="auto" && mode!=="static")) return options.close();
      const url = new URL(location.href);
      if (key==="auto") url.searchParams.delete("detail");
      else url.searchParams.set("detail",key);
      url.hash = "act-"+(Number(get(".stage").dataset.chapter || 0)+1);
      if (url.search===location.search) location.reload();
      else location.replace(url);
    };
  }
  get(".volume input").oninput = event => sound.volume(Number(event.target.value)/100);
}

export function entryPoint() {
  if (Number.isFinite(history.state?.progress)) return history.state.progress;
  const act = /^#act-([1-5])$/.exec(location.hash);
  return act ? Number(act[1])-1 : 0;
}

// No renderer is required for this path, including after a lost WebGL context.
export function stills(sound,initial=entryPoint()) {
  const poster = get("#poster");
  const shots = ["orbit","shanghai","home","page","night"];
  const chapters = [...document.querySelectorAll(".chapter button")];
  document.documentElement.classList.remove("in-gallery","explore");
  document.documentElement.classList.add("static");
  get("main").classList.add("ready");
  get("#space").replaceChildren();
  get("#museum").hidden = get("#message").hidden = get("#stats").hidden = true;
  get(".zoom").hidden = true;
  get(".chapter").hidden = get(".actions").hidden = get("footer").hidden = poster.hidden = false;
  get("#atlas").hidden = get("#explore").hidden = get("#play").hidden = get(".view-tools").hidden = true;
  get("#leave").hidden = true;
  get("#next").hidden = false;
  let index = -1, distance;
  function show() {
    const n = Math.min(4,Math.max(0,Math.round(4*scrollY/distance)));
    if (index===n) return;
    index = n;
    chapterControls(n,true);
    const id = "still-"+shots[n];
    poster.src = get("#"+id)?.textContent || id+".jpg";
    poster.alt = chapters[n].getAttribute("aria-label");
    sound.follow(n);
    chapters.forEach((b,i) => b.style.setProperty("--fill",i<=n ? "100%" : "0%"));
    try { history.replaceState({progress:n},""); } catch {}
  }
  function seek(i) {
    scrollTo({top:Math.max(0,Math.min(4,i))*distance/4,behavior:"instant"});
    show();
  }
  function resize() {
    distance = Math.max(1,get("main").offsetHeight-innerHeight);
    seek(index===-1 ? Math.round(initial) : index);
  }
  controls({mode:"static",apply:()=>{},block:()=>{},seek,sound});
  chapters.forEach((b,i) => { b.onclick = () => seek(i); });
  get("#next").onclick = () => seek((index+1)%5);
  window.addEventListener("scroll",show,{passive:true});
  window.addEventListener("resize",resize);
  document.addEventListener("visibilitychange",() => sound.pause(document.hidden));
  window.addEventListener("keydown",event => {
    if (get("dialog[open]")) return;
    if (event.key==="ArrowRight") seek(index+1);
    if (event.key==="ArrowLeft") seek(index-1);
  });
  resize();
  sound.pause(false);
}
