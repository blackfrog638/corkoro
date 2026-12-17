// Inline this self-contained function in the generated site.
export function startSky(mode: string) {
  // A local-clock illustration. Daybreak and sunset are stylized, with no location lookup.
  const root = document.documentElement;
  const clock = document.querySelector<HTMLElement>("#clock")!;
  const picker = document.querySelector<HTMLElement>("#picker")!;
  const hour = document.querySelector<HTMLInputElement>("#hour")!;
  const live = document.querySelector<HTMLElement>("#live")!;
  const presets = [...document.querySelectorAll<HTMLElement>("[data-hour]")];
  const header = document.querySelector<HTMLElement>("header")!;

  // Quiet the center as text scrolls past the sun or moon. The margins stay in motion.
  const sky = document.querySelector<HTMLElement>(".sky")!;
  function softenSky() {
    const progress = Math.min(
      1,
      Math.max(0, scrollY / Math.min(280, innerHeight * 0.32)),
    );
    sky.style.setProperty(
      "--focus",
      String(progress * progress * (3 - 2 * progress)),
    );
    sky.style.setProperty(
      "--reading",
      String(Math.max(0, Math.min(1, scrollY / 90)) * 0.84),
    );
  }
  window.addEventListener("scroll", softenSky, { passive: true });
  window.addEventListener("resize", softenSky);
  softenSky();

  // Hour, zenith, middle, horizon, and paper.
  // Twilight has its own intermediate colours, independent of sun/moon visibility.
  const colors: [number, string, string, string, string][] = [
    [0, "121e34", "243751", "34435b", "171f2b"],
    [4, "23304c", "3d5069", "685d69", "202633"],
    [4.75, "203e72", "465590", "925588", "292f59"],
    [5.2, "2b4e85", "494985", "8b3e6c", "373465"],
    [5.25, "6086b7", "8187b8", "bb6783", "8b739b"],
    [5.35, "719ed1", "b4c4ec", "ffadc0", "ffe1bb"],
    [5.5, "83addb", "c2d3f1", "ffb8c7", "fff0cc"],
    [5.9, "92bce2", "d5e0f8", "ffc5bd", "fff2de"],
    [6.5, "accfeb", "ede1ec", "ffd4b1", "fff8e8"],
    [9, "c5ddeb", "f5eddf", "ffe3c3", "fcfaf6"],
    [12, "bbd9eb", "e6f1f6", "f5f4eb", "fbfbf9"],
    [15, "c2d9e7", "f5efe1", "ffdeb9", "fcfaf6"],
    [17, "b5d1e7", "ffe1ce", "ffb074", "fff8eb"],
    [18, "92b3dd", "e6ccdf", "ffa57e", "ffe5ae"],
    [18.5, "799ed4", "cebfe9", "ff9188", "ffda9e"],
    [18.65, "719acf", "b7b6e4", "ff99a1", "ffce9e"],
    [18.75, "6185bb", "8983b8", "c36880", "8e7099"],
    [18.8, "2a4983", "49447f", "8d375e", "352d5e"],
    [19.25, "213d72", "474581", "8e446c", "24294d"],
    [20, "273654", "425171", "675e75", "202634"],
    [24, "121e34", "243751", "34435b", "171f2b"],
  ];
  function paletteAt(t: number) {
    const i = colors.findIndex(([hour]) => hour > t);
    const from = colors[i - 1]!;
    const to = colors[i]!;
    const k = (t - from[0]) / (to[0] - from[0]);
    return (from.slice(1) as string[]).map((hex, index) => {
      const channels = [0, 2, 4].map((start) => {
        const a = parseInt(hex.slice(start, start + 2), 16);
        const b = parseInt(
          (to[index + 1] as string).slice(start, start + 2),
          16,
        );
        return Math.round(a + (b - a) * k);
      });
      return "rgb(" + channels.join(" ") + ")";
    });
  }

  // Signed hours from the nearer twilight midpoint (05:15 or 18:45).
  function daylightOffset(minutes: number) {
    return Math.min(minutes - 315, 1125 - minutes) / 60;
  }

  function paintSky(minutes: number) {
    const t = minutes / 60;
    const [zenith, middle, horizon, paper] = paletteAt(t);
    // Only the reading column lingers in the previous light. Fade it out
    // outside twilight so the original sky stays visible throughout the day.
    const light = daylightOffset(minutes);
    const veil = Math.max(0, 1 - Math.abs(light - 0.04) / 0.48);
    const delay = 5 * Math.min(1, veil * 2);
    const [readingTop, readingMiddle, readingHorizon, readingPaper] = paletteAt(
      (minutes - delay) / 60,
    );
    const readingLight = daylightOffset(minutes - 5);
    const twilight = Math.max(0, 1 - Math.abs(readingLight) / 0.72);
    const daylight = t >= 5.5 && t < 18.5;
    const angle = Math.PI * (daylight ? (t - 5.5) / 13 : ((t + 5.5) % 24) / 11);
    const height = Math.sin(angle);
    const x = 50 + 38 * Math.sin((Math.cos(angle) * Math.PI) / 2);
    const strength = Math.min(1, 5 * height);
    const vars = {
      zenith,
      middle,
      horizon,
      "sky-paper": paper,
      veil: Math.min(1, veil * 1.35),
      "reading-top": readingTop,
      "reading-middle": readingMiddle,
      "reading-horizon": readingHorizon,
      "reading-paper": readingPaper,
      // The warm band follows the sun, even briefly after it sets.
      glow: Math.max(0, Math.min(1, (light + 0.95) / 0.7, (2 - light) / 1.5)),
      rose: Math.max(0, Math.min(1, (readingLight + 0.02) / 0.16)),
      "sun-side": t < 12 ? "88%" : "12%",
      twilight: twilight * 100 + "%",
      sunlight: Math.max(0, Math.min(1, light + 0.5)),
      contrast: Math.max(0, 1 - Math.abs(readingLight) * 1.6) * 100 + "%",
      x: x + "%",
      // Flatten the arc overhead to keep the disk clear of article titles.
      drop: 1 - height,
      tilt: -28 + 10 * Math.cos(angle) + "deg",
      lift: 4 * Math.sin((t * Math.PI) / 6) + "%",
      bank: 1 + 0.2 * Math.cos((t * Math.PI) / 4),
      flight: (t < 12 ? 18 : 76) + 3 * Math.sin((t * Math.PI) / 6) + "%",
      flock: daylight ? 0.57 * Math.min(strength, Math.abs(t - 12) * 1.5) : 0,
      day: daylight ? strength : 0,
      night: daylight ? 0 : strength,
      halo: daylight
        ? `rgb(255 241 217 / ${0.52 * strength})`
        : `rgb(206 197 237 / ${0.06 * strength})`,
    };
    // The text changes polarity once, five minutes after the outer sky.
    root.classList.toggle("night", readingLight < 0);
    header.classList.toggle("night", light < 0);
    for (const [key, value] of Object.entries(vars))
      root.style.setProperty("--" + key, String(value));
    const digits = (n: number) => String(n).padStart(2, "0");
    const value = digits(Math.floor(t)) + ":" + digits(minutes % 60);
    document.querySelector<HTMLElement>("#time")!.textContent = value;
    clock.setAttribute("aria-label", value + "，预览天空");
    hour.value = String(minutes);
    hour.setAttribute("aria-valuetext", value);
    live.setAttribute("aria-pressed", String(following));
    for (const button of presets) {
      button.setAttribute(
        "aria-pressed",
        String(!following && t === Number(button.dataset.hour)),
      );
    }
  }

  // Fixed constellation pattern so that moving the slider doesn't reshuffle the stars.
  const stars = document.querySelector<SVGSVGElement>(".stars")!;
  for (let i = 1; i < 84; i++) {
    const star = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "circle",
    );
    star.setAttribute("cx", ((i * 61.803) % 100) + "%");
    star.setAttribute("cy", 97 * Math.sin(i * 23) ** 2 + "%");
    star.setAttribute("r", String(0.45 + (i % 5) * 0.2));
    star.setAttribute("fill", "currentColor");
    star.setAttribute("opacity", String(0.35 + (i % 4) * 0.18));
    star.style.animationDelay = -i * 1.7 + "s";
    stars.append(star);
  }

  let following = mode === "system";
  hour.value = mode === "dark" ? "1320" : "720";
  function updateTime() {
    const now = new Date();
    paintSky(
      following ? now.getHours() * 60 + now.getMinutes() : hour.valueAsNumber,
    );
  }
  function tick() {
    updateTime();
    setTimeout(tick, 60000 - (Date.now() % 60000));
  }
  tick();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateTime();
  });

  function togglePicker(open: boolean) {
    picker.hidden = !open;
    clock.setAttribute("aria-expanded", String(open));
  }
  function chooseTime(minutes?: number) {
    following = minutes === undefined;
    if (minutes === undefined) updateTime();
    else paintSky(minutes);
    togglePicker(false);
    clock.focus({ preventScroll: true });
  }
  clock.onclick = () => togglePicker(Boolean(picker.hidden));
  live.onclick = () => chooseTime();
  hour.oninput = () => {
    following = false;
    updateTime();
  };
  for (const button of presets) {
    button.onclick = () => chooseTime(Number(button.dataset.hour) * 60);
  }
  document.addEventListener("click", (event) => {
    if (
      event.target instanceof Node &&
      !picker.contains(event.target) &&
      !clock.contains(event.target)
    )
      togglePicker(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !picker.hidden) {
      togglePicker(false);
      clock.focus();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    const search = header.querySelector<HTMLDetailsElement>(".site-search");
    if (search) {
      document.addEventListener("click", (event) => {
        if (event.target instanceof Node && !search.contains(event.target))
          search.open = false;
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && search.open) {
          search.open = false;
          search.querySelector("summary")?.focus();
        }
      });
      search.addEventListener("toggle", () => {
        if (search.open) search.querySelector("input")?.focus();
      });
    }
    const terms = document.querySelectorAll<HTMLAnchorElement>(
      ".topic-index .topic-links a",
    );
    function markTerm() {
      for (const term of terms) {
        if (term.hash === location.hash)
          term.setAttribute("aria-current", "location");
        else term.removeAttribute("aria-current");
      }
    }
    if (terms.length) {
      markTerm();
      window.addEventListener("hashchange", markTerm);
    }

    // Only signal horizontal scrolling while there is content beyond an edge.
    const scrollables = document.querySelectorAll<HTMLElement>(
      ".prose pre, .prose .math, .prose .table-scroll",
    );
    if (scrollables.length && typeof ResizeObserver !== "undefined") {
      function edges(el: HTMLElement) {
        const max = el.scrollWidth - el.clientWidth;
        el.classList.toggle("scroll-start", el.scrollLeft > 1);
        el.classList.toggle("scroll-end", max - el.scrollLeft > 1);
        if (max > 1) el.tabIndex = 0;
        else el.removeAttribute("tabindex");
      }
      const resize = new ResizeObserver((entries) => {
        for (const entry of entries) edges(entry.target as HTMLElement);
      });
      for (const el of scrollables) {
        resize.observe(el);
        el.addEventListener("scroll", () => edges(el), { passive: true });
      }
    }
  });

  // Remote illustrations may disappear after publication. Leave the original
  // destination accessible without inserting a second link inside a link.
  document.addEventListener(
    "error",
    (event) => {
      const img = event.target;
      if (
        !(img instanceof HTMLImageElement) ||
        !img.closest(".prose") ||
        !/^(https?:)?\/\//i.test(img.getAttribute("src") ?? "")
      )
        return;
      const fallback = document.createElement(img.closest("a") ? "span" : "a");
      if (fallback instanceof HTMLAnchorElement) {
        fallback.href = img.src;
        fallback.rel = "noreferrer";
      }
      fallback.className = "image-unavailable";
      fallback.textContent = (img.alt || "外链图片未加载") + " · 查看原图 ↗";
      img.replaceWith(fallback);
    },
    true,
  );
}
