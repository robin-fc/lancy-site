import { quality, stills } from "./controls.js?v=nav1";
import { soundscape } from "./ambience.js?v=atlas6";

const diagnostic = new URLSearchParams(location.search).has("stats");
const audio = soundscape(document.querySelector("#sound"),diagnostic);

// Keep the static route independent of the WebGL renderer and its dependencies.
if (quality==="static" || !window.WebGL2RenderingContext) {
  stills(audio);
} else {
  import("./sample.js?v=nav1").then(({run}) => run(audio)).catch(error => {
    console.warn("Switching to stills",error);
    stills(audio);
  });
}
