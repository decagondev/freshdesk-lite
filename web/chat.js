import { $, api, h, notice } from "./common.js";
export function availability(root, ticket) {
  let busy = false;
  async function refresh() {
    if (!root.isConnected) return;
    try {
      const { available, active, intake } = await api("agent/chat");
      if (!root.isConnected) return;
      if (ticket) {
        const current = active?.find((x) => x.id === ticket.id);
        root.textContent = !current
          ? "Chat ended · follow up in the portal."
          : current.version > ticket.version
            ? "New chat activity. Refresh before replying."
            : "Live chat · visitor can see public replies.";
        if (current && current.version > ticket.version) {
          const link = document.createElement("a");
          link.href = location.href;
          link.textContent = " Refresh conversation";
          root.append(link);
        }
      } else {
        const list =
          active
            ?.map((t) => `<a href="/?ticket=${t.id}">Chat #${t.number}</a>`)
            .join(" ") || "";
        const html = !intake
          ? list
          : `<button type="button" class="secondary">${available ? "Go offline" : "Take chats for 15 minutes"}</button> ${list}`;
        if (root.dataset.view !== html) {
          root.innerHTML = html;
          root.dataset.view = html;
        }
      }
    } catch {
      root.textContent = "Chat status unavailable";
      delete root.dataset.view;
    }
    if (root.isConnected) setTimeout(refresh, 4000);
  }
  if (!ticket)
    root.onclick = async (e) => {
      const button = e.target.closest("button");
      if (!button || busy) return;
      busy = true;
      try {
        const available = button.textContent !== "Go offline";
        await api(
          "agent/chat",
          "POST",
          { available },
          { "idempotency-key": crypto.randomUUID() },
        );
        if (root.isConnected) {
          button.textContent = available
            ? "Go offline"
            : "Take chats for 15 minutes";
          delete root.dataset.view;
        }
      } catch (err) {
        notice(err.message);
      } finally {
        busy = false;
      }
    };
  refresh();
}
export function liveChat(session, number, request) {
  const root = $("#offline");
  root.innerHTML = `<h2 tabindex="-1">Chat · request #${number}</h2>
 <p id="chat-status" role="status">Connecting…</p><div role="log" aria-label="Messages"></div>
 <form><label>Chat message<textarea required maxlength="10000" rows="2"></textarea></label><button>Send message</button></form>
 <button class="secondary spaced" type="button" id="end-chat">End chat</button>`;
  root.querySelector("h2").focus();
  const status = $("#chat-status"),
    form = root.querySelector("form"),
    body = form.querySelector("textarea"),
    send = form.querySelector("button"),
    log = root.querySelector("[role=log]");
  let cursor = 0,
    attempt,
    reading = false,
    ended = false,
    timer;
  const post = (input) => request("widget/chat", { session, ...input });
  function finish() {
    ended = true;
    clearTimeout(timer);
    session = null;
    root.innerHTML = `<h2 tabindex="-1">Chat ended</h2><p>Continue request #${number} in the portal.</p>`;
    root.querySelector("h2").focus();
  }
  async function read() {
    if (reading || ended) return;
    clearTimeout(timer);
    reading = true;
    try {
      const page = await post({ action: "read", after: cursor });
      if (ended) return;
      for (const m of page.messages)
        log.insertAdjacentHTML(
          "beforeend",
          `<p><strong>${h(m.author)}</strong> · ${h(m.body)}</p>`,
        );
      cursor = page.cursor;
      status.textContent = page.staffed
        ? "Connected"
        : "Agents are away. Leave a follow-up on this request.";
      send.textContent = page.staffed ? "Send message" : "Leave follow-up";
    } catch (err) {
      if (err.status === 410) return finish();
      status.textContent = "Connection lost. Reconnecting…";
    } finally {
      reading = false;
      if (!ended) timer = setTimeout(read, 2000);
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.inert || ended) return;
    if (attempt?.body !== body.value)
      attempt = {
        action: "send",
        client: crypto.randomUUID(),
        body: body.value,
      };
    form.inert = true;
    notice();
    try {
      const { ack } = await post(attempt);
      if (ack) {
        attempt = null;
        body.value = "";
        await read();
      }
    } catch (err) {
      if (err.status === 410) return finish();
      notice("Delivery unconfirmed. Retry the same message.");
    } finally {
      form.inert = false;
    }
  };
  $("#end-chat").onclick = async () => {
    try {
      await post({ action: "end" });
      finish();
    } catch (err) {
      if (err.status === 410) return finish();
      notice("Unable to confirm the end of the chat. Try again.");
    }
  };
  read();
}
