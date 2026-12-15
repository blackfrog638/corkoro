// A local-clock illustration. Daybreak and sunset are stylized, with no location lookup.
const root = document.documentElement;
const clock = document.querySelector("#clock");
const picker = document.querySelector("#picker");
const hour = document.querySelector("#hour");
const live = document.querySelector("#live");
const presets = [...document.querySelectorAll("[data-hour]")];

// Quiet the center as text scrolls past the sun or moon. The margins stay in motion.
const sky = document.querySelector(".sky");
function softenSky() {
  sky.style.setProperty(
    "--reading",
    Math.max(0, Math.min(1, scrollY / 90)) * 0.84,
  );
}
window.addEventListener("scroll", softenSky, { passive: true });
softenSky();

// Hour, zenith, middle, horizon, and paper.
// Two stops at the same hour keep paper and ink on the same side of twilight.
const colors = [
  [0, "121e34", "243751", "34435b", "171f2b"],
  [4, "23304c", "3d5069", "685d69", "202633"],
  [5.5, "505777", "725a71", "ae6e65", "2a2a37"],
  [5.5, "acb2cd", "dbb4b6", "ef9e83", "fff6ee"],
  [5.75, "a1aec9", "f0c1af", "ffad7b", "fff8f1"],
  [6.5, "c5d2e2", "ffdecc", "ffc68d", "fffaf3"],
  [9, "c5ddeb", "f5eddf", "ffe3c3", "fcfaf6"],
  [12, "bbd9eb", "e6f1f6", "f5f4eb", "fbfbf9"],
  [15, "c2d9e7", "f5efe1", "ffdeb9", "fcfaf6"],
  [17, "d1cddd", "ffd6bc", "ffb07d", "fff8f0"],
  [18, "b0aecb", "f9b69b", "fc905e", "fff6ed"],
  [18.5, "acacce", "e6a8a0", "f28e67", "fff5eb"],
  [18.5, "515371", "775a6f", "b46d63", "2d2835"],
  [19, "495575", "645776", "96646a", "282836"],
  [20, "273654", "425171", "675e75", "202634"],
  [24, "121e34", "243751", "34435b", "171f2b"],
];
function paintColors(t) {
  const i = colors.findIndex(([hour]) => hour > t);
  const from = colors[i - 1];
  const to = colors[i];
  const k = (t - from[0]) / (to[0] - from[0]);
  const names = ["zenith", "middle", "horizon", "paper"];
  names.forEach((name, index) => {
    const channels = [0, 2, 4].map((start) => {
      const a = parseInt(from[index + 1].slice(start, start + 2), 16);
      const b = parseInt(to[index + 1].slice(start, start + 2), 16);
      return Math.round(a + (b - a) * k);
    });
    root.style.setProperty("--" + name, "rgb(" + channels.join(" ") + ")");
  });
}

function paintSky(minutes) {
  const t = minutes / 60;
  paintColors(t);
  const daylight = t >= 5.5 && t < 18.5;
  const angle = Math.PI * (daylight ? (t - 5.5) / 13 : ((t + 5.5) % 24) / 11);
  const height = Math.sin(angle);
  const x = 50 + 38 * Math.sin((Math.cos(angle) * Math.PI) / 2);
  const strength = Math.min(1, 5 * height);
  const vars = {
    x: x + "%",
    // Flatten the arc overhead to keep the disk clear of article titles.
    drop: 1 - height,
    tilt: x - 50 + "deg",
    lift: 4 * Math.sin((t * Math.PI) / 6) + "%",
    bank: 1 + 0.2 * Math.cos((t * Math.PI) / 4),
    flight: (t < 12 ? 18 : 76) + 3 * Math.sin((t * Math.PI) / 6) + "%",
    flock: daylight ? 0.57 * Math.min(strength, Math.abs(t - 12) * 1.5) : 0,
    day: daylight ? strength : 0,
    night: daylight ? 0 : strength,
    ink: daylight ? "#36322e" : "#f1eee8",
    muted: daylight ? "#575451" : "#d0d6df",
    accent: daylight ? "#874423" : "#ffd4aa",
    halo: daylight ? "#fff1d984" : "#cec5ed10",
    rim: daylight ? "#fffdf4" : "#dacfe963",
    cloud: daylight ? "#fffaf0" : "#b1afd34a",
    shade: daylight ? "#c7b8bf" : "#7883ae40",
  };
  root.classList.toggle("night", !daylight);
  for (const [key, value] of Object.entries(vars))
    root.style.setProperty("--" + key, value);
  const digits = (n) => String(n).padStart(2, "0");
  const value = digits(Math.floor(t)) + ":" + digits(minutes % 60);
  document.querySelector("#time").textContent = value;
  clock.setAttribute("aria-label", value + "，预览天空");
  hour.value = minutes;
  hour.setAttribute("aria-valuetext", value);
  live.setAttribute("aria-pressed", following);
  for (const button of presets) {
    button.setAttribute(
      "aria-pressed",
      !following && t === Number(button.dataset.hour),
    );
  }
}

// Fixed constellation pattern so that moving the slider doesn't reshuffle the stars.
const stars = document.querySelector(".stars");
for (let i = 1; i < 84; i++) {
  const star = document.createElementNS(stars.namespaceURI, "circle");
  star.setAttribute("cx", ((i * 61.803) % 100) + "%");
  star.setAttribute("cy", 97 * Math.sin(i * 23) ** 2 + "%");
  star.setAttribute("r", 0.45 + (i % 5) * 0.2);
  star.setAttribute("fill", "currentColor");
  star.setAttribute("opacity", 0.35 + (i % 4) * 0.18);
  star.style.animationDelay = -i * 1.7 + "s";
  stars.append(star);
}

let following = true;
function updateTime() {
  const now = new Date();
  paintSky(
    following ? now.getHours() * 60 + now.getMinutes() : hour.valueAsNumber,
  );
}
function tick() {
  if (following) updateTime();
  setTimeout(tick, 60000 - (Date.now() % 60000));
}
tick();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateTime();
});

function togglePicker(open) {
  picker.hidden = !open;
  clock.setAttribute("aria-expanded", open);
}
function chooseTime(minutes) {
  following = minutes === undefined;
  if (following) updateTime();
  else paintSky(minutes);
  togglePicker(false);
  clock.focus({ preventScroll: true });
}
clock.onclick = () => togglePicker(picker.hidden);
live.onclick = () => chooseTime();
hour.oninput = () => {
  following = false;
  updateTime();
};
for (const button of presets) {
  button.onclick = () => chooseTime(Number(button.dataset.hour) * 60);
}
document.addEventListener("click", (event) => {
  if (!picker.contains(event.target) && !clock.contains(event.target))
    togglePicker(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !picker.hidden) {
    togglePicker(false);
    clock.focus();
  }
});
