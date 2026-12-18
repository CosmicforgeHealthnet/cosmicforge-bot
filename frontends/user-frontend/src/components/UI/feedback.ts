// Use the browser top layer so background actions cannot be triggered behind a confirmation.
export function ask(message: string, action = "Confirm"): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "jump";
    const text = document.createElement("p");
    text.textContent = message;
    dialog.setAttribute("aria-label", message);
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.className = "p-3 mr-3 mt-4";
    cancel.onclick = () => dialog.close();
    const accept = document.createElement("button");
    accept.className = "cx-action";
    accept.textContent = action;
    accept.onclick = () => dialog.close("yes");
    dialog.append(text, cancel, accept);
    document.body.append(dialog);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes");
    };
    dialog.showModal();
  });
}
export function notify(message: string) {
  const status = document.createElement("div");
  status.className = "notice";
  status.setAttribute("role", "status");
  status.textContent = message;
  const close = document.createElement("button");
  close.textContent = "Dismiss";
  close.onclick = () => status.remove();
  status.append(close);
  document.body.append(status);
  window.setTimeout(() => status.remove(), 10000);
}
