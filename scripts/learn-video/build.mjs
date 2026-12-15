// node scripts/learn-video/build.mjs [en|es] [output directory]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
const [language = "en", dir = "scripts/learn-video/preview"] = process.argv.slice(2)
if (!["en", "es"].includes(language)) throw Error("Expected en or es")
const messages = (file) =>
  JSON.parse(readFileSync(new URL(`../../messages/${file}.json`, import.meta.url), "utf8"))
const [, question, answer, example] = messages(`learn-${language}`)[0]
const labels = messages("learn-video")[language]
const html = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
mkdirSync(dir, { recursive: true })
writeFileSync(
  join(dir, "index.html"),
  `<!DOCTYPE html>
<html lang="${language}"><head><meta charset="utf-8">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js"></script>
<style>
*{box-sizing:border-box}body{margin:0;background:#0d2028;color:#f8f5e7;font-family:Arial,sans-serif}
#bond{position:relative;width:1080px;height:1920px;overflow:hidden}
section{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:105px;gap:85px}
h1,p{margin:0;text-wrap:balance}h1{font-size:98px;line-height:1.08;letter-spacing:-4px}p{font-size:64px;line-height:1.19;letter-spacing:-1px}
b{font-size:55px;color:#97f7cc}em{font:700 86px Arial;display:block}#pair{display:flex;justify-content:space-between;font-size:41px;color:#97f7cc}#down{color:#ffb88c}#rule{position:absolute;bottom:140px;left:105px;width:870px;height:9px;background:#97f7cc;transform-origin:left}header{position:absolute;top:145px;left:105px;font:38px monospace;letter-spacing:6px}
</style></head><body>
<div id="bond" data-composition-id="bond" data-width="1080" data-height="1920" data-start="0" data-duration="30">
<header>LIBERTURE / 01</header>
<section class="clip" data-start="0" data-duration="8" data-track-index="1"><h1>${html(question)}</h1><b id="guess">${labels.guess}</b></section>
<section class="clip" data-start="8" data-duration="11" data-track-index="1"><div id="pair"><div id="up">${labels.yield}<em>↑ 5%</em></div><div id="down">${labels.price}<em>↓ $99.05</em></div></div><p id="answer">${html(answer)}</p></section>
<section class="clip" data-start="19" data-duration="11" data-track-index="1"><b>${labels.coupon}<br>${labels.market}</b><p id="example">${html(example)}</p><em id="math">$104 ÷ 1.05<br>≈ $99.05</em></section>
<div id="rule"></div></div>
<script>
const tl=gsap.timeline({paused:true});window.__timelines={bond:tl};
tl.from('#rule',{scaleX:0,duration:30,ease:'none'},0)
 .from('h1',{y:45,duration:0.75,ease:'power3.out'},0)
 .from('#guess',{opacity:0,y:22,duration:0.5},4.3)
 .from('#up',{y:155,opacity:0,duration:1.3,ease:'power2.out'},8)
 .from('#down',{y:-155,opacity:0,duration:1.3,ease:'power2.out'},8.4)
 .from('#answer',{y:28,opacity:0,duration:0.65},9.3)
 .from('#example',{y:32,opacity:0,duration:0.65},19.6)
 .from('#math',{opacity:0,y:35,duration:0.7},24)
</script></body></html>`,
)
