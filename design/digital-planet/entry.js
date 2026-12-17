import { quality, stills } from "./controls.js";
import { soundscape } from "./ambience.js?v=atlas";

const diagnostic = new URLSearchParams(location.search).has("stats");
const audio = soundscape(document.querySelector("#sound"),diagnostic);

// Keep the static route independent of the WebGL renderer and its dependencies.
if (quality==="static" || !window.WebGL2RenderingContext) {
  stills(audio);
} else {
  import("./sample.js?v=atlas").then(({run}) => run(audio)).catch(error => {
    console.warn("Switching to stills",error);
    stills(audio);
  });
}
