(() => {
  const script = document.currentScript;
  const origin = new URL(script.src).origin;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = origin + "/assets/embed.css";
  document.head.append(css);
  const open = document.createElement("button");
  open.textContent = "Get help";
  open.type = "button";
  const dialog = document.createElement("dialog");
  dialog.className = "desk-widget";
  dialog.setAttribute("aria-label", "Support");
  const close = document.createElement("button");
  close.textContent = "Close support";
  close.type = "button";
  close.onclick = () => dialog.close();
  const portal = document.createElement("a");
  portal.href = origin + "/";
  portal.target = "_blank";
  portal.rel = "noopener";
  portal.textContent = "Use portal instead";
  const frame = document.createElement("iframe");
  frame.title = "Support widget";
  dialog.append(close, portal);
  script.before(open, dialog);
  open.onclick = () => {
    frame.src =
      origin +
      "/support/widget?" +
      new URLSearchParams({
        workspace: script.dataset.workspace,
        parent: location.origin,
      });
    dialog.append(frame);
    dialog.showModal();
    close.focus();
  };
  dialog.onclose = () => {
    frame.remove();
    open.focus();
  };
  window.addEventListener("message", (event) => {
    if (
      dialog.open &&
      event.source === frame.contentWindow &&
      event.origin === origin &&
      event.data === "support.close"
    )
      dialog.close();
  });
})();
