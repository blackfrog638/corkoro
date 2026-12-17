// Keep the original image in flow so closing the modal restores the same passage.
function startImageViewer() {
  const dialog = document.querySelector<HTMLDialogElement>(".image-viewer")!;
  if (typeof dialog.showModal !== "function") return;
  const stage = dialog.querySelector<HTMLElement>(".image-stage")!;
  const photo = dialog.querySelector("img")!;
  const zoom = dialog.querySelector<HTMLButtonElement>(".image-zoom")!;
  let source: HTMLImageElement | undefined;

  function fit() {
    photo.classList.remove("zoomed");
    photo.style.removeProperty("width");
    zoom.textContent = "放大";
    stage.scrollTo(0, 0);
  }
  function toggleZoom(event: MouseEvent) {
    if (photo.style.width) return fit();
    const rect = photo.getBoundingClientRect();
    const x =
      event.target === photo ? (event.clientX - rect.left) / rect.width : 0.5;
    const y =
      event.target === photo ? (event.clientY - rect.top) / rect.height : 0.5;
    photo.classList.add("zoomed");
    photo.style.width = Math.max(photo.naturalWidth, rect.width * 2) + "px";
    zoom.textContent = "适应屏幕";
    stage.scrollTo(
      photo.clientWidth * x - stage.clientWidth / 2,
      photo.clientHeight * y - stage.clientHeight / 2,
    );
  }
  zoom.onclick = toggleZoom;
  photo.onclick = toggleZoom;
  dialog
    .querySelector("button[aria-label]")!
    .addEventListener("click", () => dialog.close());
  dialog.onclick = (event) => {
    if (event.target === stage || event.target === dialog) dialog.close();
  };
  dialog.onclose = () => {
    fit();
    photo.removeAttribute("src");
    source?.focus({ preventScroll: true });
  };
  for (const img of document.querySelectorAll<HTMLImageElement>(".prose img")) {
    if (img.closest("a, button")) continue;
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.setAttribute("aria-haspopup", "dialog");
    img.setAttribute(
      "aria-label",
      img.alt ? "查看大图：" + img.alt : "查看大图",
    );
    img.onclick = () => {
      source = img;
      photo.alt = img.alt;
      photo.src = img.currentSrc || img.src;
      dialog.showModal();
    };
    img.onkeydown = (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      img.click();
    };
  }
}

export const imageViewer = `<dialog class="image-viewer" aria-label="图片预览">
  <div class="image-tools">
    <button type="button" class="image-zoom">放大</button>
    <button type="button" aria-label="关闭图片" autofocus>×</button>
  </div>
  <div class="image-stage" tabindex="0" role="region" aria-label="图片区域"><img alt=""></div>
</dialog><script>(${startImageViewer.toString()})()</script>`;
