// Keep the README's artwork and its Changchun lighting model in step.
// The formula, thresholds, gradient stops and palettes come from
// Tibefox/Tibefox scripts/profile_light.py. All times below are UTC milliseconds.
const minute = 60000;
const day = 1440 * minute;
const rad = Math.PI / 180;
const latitude = 43.82 * rad;

function elevation(time) {
  const date = new Date(time);
  const year = date.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const gamma = 2 * Math.PI * (time - yearStart - day / 2) / (Date.UTC(year + 1, 0, 1) - yearStart);
  const { sin, cos } = Math;
  const equation = 229.18 * (.000075 + .001868*cos(gamma) - .032077*sin(gamma)
    - .014615*cos(2*gamma) - .040849*sin(2*gamma));
  const tilt = .006918 - .399912*cos(gamma) + .070257*sin(gamma) - .006758*cos(2*gamma)
    + .000907*sin(2*gamma) - .002697*cos(3*gamma) + .00148*sin(3*gamma);
  const hour = (((time % day) / minute + equation + 4*125.32) / 4 - 180) * rad;
  return Math.asin(sin(latitude)*sin(tilt) + cos(latitude)*cos(tilt)*cos(hour)) / rad;
}

function changchunLight(time) {
  const midnight = Math.floor((time + 8 * 60 * minute) / day) * day - 8 * 60 * minute;
  let before = "night";
  for (const [after, height, rising] of [
    ["dawn", -6, true], ["day", -.833, true], ["evening", 6, false],
    ["dusk", -.833, false], ["night", -6, false],
  ]) {
    let lo = midnight + (rising ? 0 : day / 2), hi = lo + day / 2;
    while (hi - lo > 250) {
      const mid = (lo + hi) / 2;
      if ((elevation(mid) < height) === rising) lo = mid;
      else hi = mid;
    }
    const start = hi - 6 * minute;
    if (time < start) break;
    if (time < hi + 6 * minute) return { before, after, elapsed: Math.floor((time - start) / 1000) };
    before = after;
  }
  return { before, after: before, elapsed: 0 };
}

function artURL(art, light, palettes) {
  const { before, after, elapsed } = light;
  // Work on a detached SVG and display it exclusively through an img element.
  const doc = art.cloneNode(true);
  const root = doc.documentElement;
  const overlay = doc.getElementById("solar-light");
  const a = palettes[before], b = palettes[after];
  function paint(node, attr, from, to) {
    for (const animation of node.querySelectorAll(":scope > animate")) {
      if (animation.getAttribute("attributeName") === attr) animation.remove();
    }
    node.setAttribute(attr, to);
    if (from === to) return;
    const anim = doc.createElementNS(root.namespaceURI, "animate");
    for (const [key, value] of Object.entries({
      attributeName: attr, values: from + ";" + to, dur: "720s", begin: "-" + elapsed + "s",
      calcMode: "spline", keyTimes: "0;1", keySplines: ".333333 0 .666667 1", fill: "freeze",
    })) anim.setAttribute(key, value);
    node.append(anim);
  }
  const stops = overlay.querySelectorAll("linearGradient > stop");
  ["top", "horizon"].forEach((key, i) => paint(stops[i], "stop-color", a[key], b[key]));
  const haze = overlay.querySelector("radialGradient");
  paint(haze, "cx", a.center / .54, b.center / .54);
  haze.querySelectorAll("stop").forEach((stop, i) => {
    const scale = [1, .41, 0][i];
    paint(stop, "stop-color", a.glow, b.glow);
    paint(stop, "stop-opacity", a.strength * scale, b.strength * scale);
  });
  Array.from(overlay.querySelector("feComponentTransfer").children).forEach((node, i) =>
    paint(node, "tableValues", a.curves[i], b.curves[i]));
  overlay.querySelectorAll(":scope > g").forEach((node, i) => paint(node, "opacity", a.stars[i], b.stars[i]));
  const months = root.querySelectorAll(':scope > text[y="377"]');
  if (months.length) {
    for (const month of months) {
      paint(month, "fill", a.month, b.month);
      paint(month, "stroke", a.stroke, b.stroke);
    }
    paint(root.querySelector(':scope > rect[y="400"]'), "fill", a.paper, b.paper);
    paint(root.lastElementChild, "fill", a.ink, b.ink);
  }
  root.dataset.light = before === after ? after : before + "-to-" + after;
  return URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" }));
}

const profile = document.querySelector(".profile-readme");
const images = Array.from(profile.querySelectorAll("picture img"));
// Each picture's single static source is also its fallback without JavaScript.
const originals = images.map(img => new URL(img.parentElement.querySelector("source").srcset, document.baseURI));
const refreshInterval = 5 * minute;
let revision = profile.dataset.revision, assets, palettes, displayed, nextCheck = 0, busy = false;
let detailed = false;

async function request(url) {
  // The bundled SVGs can take longer than the optional GitHub refresh on a slow connection.
  const local = new URL(url, document.baseURI).origin === location.origin;
  const response = await fetch(url, { signal: local ? undefined : AbortSignal.timeout(20000), credentials: "omit" });
  if (!response.ok) throw Error("Artwork source unavailable");
  return response;
}
// Keep synced labels in the same language as the built-in first paint.
// Translate text nodes only: some labels also contain SVG lighting animations.
function localizeCalendar(doc, vocabulary) {
  const { labels, months } = vocabulary;
  const date = new RegExp("(\\d{2}) (" + months.join("|") + ") (\\d{4})", "g");
  function translate(text) {
    if (Object.hasOwn(labels, text)) return labels[text];
    const month = months.indexOf(text);
    if (month !== -1) return (month + 1) + "月";
    return text.replace(date, (_, day, month, year) =>
      year + "年" + (months.indexOf(month) + 1) + "月" + Number(day) + "日")
      .replace(/(\d+) contributions?\b/g, "$1 次贡献")
      .split(" · ").map(part => labels[part] ?? part).join(" · ");
  }
  for (const node of doc.querySelectorAll("text, tspan, title, desc")) {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) child.data = translate(child.data);
    }
  }
  doc.documentElement.setAttribute("lang", "zh-CN");
}
let calendarVocabulary;
async function readArt(url, translate = false) {
  const doc = new DOMParser().parseFromString(await (await request(url)).text(), "image/svg+xml");
  if (!doc.getElementById("solar-light")) throw Error("Incomplete artwork");
  if (translate) {
    calendarVocabulary ??= await (await request("/assets/github-profile/calendar-zh.json")).json();
    localizeCalendar(doc, calendarVocabulary);
  }
  return doc;
}
function draw(force = false) {
  const light = changchunLight(Date.now());
  const key = [revision, light.before, light.after].join("/");
  if (!force && displayed === key) return;
  const urls = assets.map(art => artURL(art, light, palettes));
  images.forEach((img, i) => {
    const previous = img.src;
    if (previous !== urls[i]) img.src = urls[i];
    if (previous.startsWith("blob:")) URL.revokeObjectURL(previous);
  });
  displayed = key;
}
async function syncUpstream() {
  const ref = await (await request("https://api.github.com/repos/Tibefox/Tibefox/git/ref/heads/main")).json();
  const sha = ref.object?.sha;
  if (!/^[a-f0-9]{40}$/.test(sha) || sha === revision) return;
  const base = "https://raw.githubusercontent.com/Tibefox/Tibefox/" + sha + "/";
  const [nextAssets, nextPalettes] = await Promise.all([
    Promise.all(originals.map((url, i) => {
      const file = images[i].dataset.upstream || url.pathname.split("/").pop();
      return readArt(base + "assets/local-light/" + file,
        document.documentElement.lang === "zh-CN" && file === "wildflower-calendar.svg");
    })),
    request(base + "scripts/light-palettes.json").then(response => response.json()),
  ]);
  assets = nextAssets;
  palettes = nextPalettes;
  revision = sha;
  detailed = true;
  draw(true);
}

async function refresh(force = false) {
  if (busy || document.hidden) return;
  busy = true;
  try {
    if (!palettes) palettes = await (await request("/assets/github-profile/light-palettes.json")).json();
    if (!assets) {
      // Apply the same solar model to the small stills before requesting the animated artwork.
      assets = await Promise.all(images.map(img => readArt(img.dataset.preview))).catch(() => null);
    }
    if (assets) draw(force);
    if (Date.now() >= nextCheck) {
      nextCheck = Date.now() + refreshInterval;
      try {
        await syncUpstream();
      } catch {
        // GitHub is optional. The bundled artwork also works offline after caching.
      }
    }
    if (!detailed) {
      assets = await Promise.all(originals.map(url => readArt(url)));
      detailed = true;
      draw(true);
    }
  } catch {
    images.forEach((img, i) => { if (!img.hasAttribute("src")) img.src = originals[i].href; });
  } finally {
    busy = false;
  }
}
refresh();
setInterval(refresh, 10000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(true); });
