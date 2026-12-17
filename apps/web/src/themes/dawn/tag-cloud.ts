// Inlined only on the tag index. Keep the original links and keyboard order.
export function startTagCloud() {
  const cloud = document.querySelector<HTMLElement>(
    ".topic-index > .topic-links",
  );
  if (!cloud || typeof ResizeObserver === "undefined") return;
  const tags = [...cloud.querySelectorAll("a")];
  // Very large indexes keep the ordinary wrapping list and visible counts.
  if (!tags.length || tags.length > 150) return;
  const counts = tags.map((tag) =>
    Number(tag.querySelector("span")?.textContent),
  );
  const peak = Math.log(Math.max(2, ...counts));
  tags.forEach((tag, i) => {
    const weight = Math.log(counts[i]!) / peak;
    tag.style.setProperty("--scale", String(1 + weight * 1.15));
    tag.style.setProperty("--strength", Math.round(weight * 100) + "%");
    tag.style.setProperty("--period", 13 + ((i * 7) % 11) + "s");
    tag.style.setProperty("--phase", -((i * 5.7) % 19) + "s");
  });
  cloud.classList.add("tag-cloud");

  // Sample an ellipse from the center out, largest words first. Use actual
  // glyph boxes and reserve room for the full excursion of both neighbours.
  function layout() {
    const width = cloud!.clientWidth;
    if (!width) return;
    const gap = Math.min(28, Math.max(16, width / 28));
    const boxes = tags.map((tag) => ({
      w: tag.offsetWidth,
      h: tag.offsetHeight,
      x: 0,
      y: 0,
    }));
    const area = boxes.reduce(
      (sum, box) => sum + (box.w + gap) * (box.h + 13),
      0,
    );
    const aspect = Math.min(2.3, Math.max(0.4, width ** 2 / (area * 1.8)));
    let top = 0,
      bottom = 0;
    boxes.forEach((box, i) => {
      // Golden angle spreads successive candidates around the center without
      // lining the words up on spokes. Fall back to a free row for long text.
      box.y = bottom + box.h / 2 + 14;
      for (let n = 0; n < 9000; n++) {
        const angle = n * 2.399963 + i * 1.7;
        const radius = Math.sqrt(n) * 6;
        const x = Math.round(Math.cos(angle) * radius * Math.sqrt(aspect));
        const y = Math.round((Math.sin(angle) * radius) / Math.sqrt(aspect));
        if (2 * Math.abs(x) + box.w > width - 12) continue;
        let free = true;
        for (let j = 0; j < i; j++) {
          const other = boxes[j]!;
          if (
            Math.abs(x - other.x) < (box.w + other.w) / 2 + gap &&
            Math.abs(y - other.y) < (box.h + other.h) / 2 + 13
          ) {
            free = false;
            break;
          }
        }
        if (free) {
          box.x = x;
          box.y = y;
          break;
        }
      }
      top = Math.min(top, box.y - box.h / 2);
      bottom = Math.max(bottom, box.y + box.h / 2);
    });
    boxes.forEach((box, i) => {
      const tag = tags[i]!;
      tag.style.left = Math.round((width - box.w) / 2 + box.x) + "px";
      tag.style.top = Math.round(box.y - box.h / 2 - top + 6) + "px";
    });
    cloud!.style.height = Math.ceil(bottom - top + 12) + "px";
  }
  // Width changes, font substitution and zoom can all change the packing.
  // Ignore the height we assign to the container itself.
  let lastWidth = 0;
  const observer = new ResizeObserver((entries) => {
    if (
      lastWidth === cloud.clientWidth &&
      entries.every((e) => e.target === cloud)
    )
      return;
    lastWidth = cloud.clientWidth;
    layout();
  });
  observer.observe(cloud);
  for (const tag of tags) observer.observe(tag);
  layout();
}
