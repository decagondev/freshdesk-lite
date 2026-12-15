import { $, api, bind, field, notice, retryKey, showError } from "./common.js";
import { documents } from "./documents.js";
import { staffAccess } from "./staff-access.js";
import { reports } from "./reports.js";
import { feedback } from "./feedback.js";
import { alerts } from "./alerts.js";
import { targets } from "./targets.js";
import { calendar } from "./calendar.js";
import { workflow } from "./workflow.js";
import { groups } from "./groups.js";
import { companyDirectory } from "./companies.js";
import { contacts } from "./contacts.js";
import { calls } from "./calls.js";
import { conversation } from "./conversation.js";
import { subscriptions } from "./subscriptions.js";
import { clients } from "./clients.js";
import { connectors } from "./connectors.js";
import { routing } from "./routing.js";
import { library } from "./library.js";
import { internal } from "./internal.js";
import { editor } from "./editor.js";
import { mail } from "./mail.js";
import { inbox } from "./inbox.js";
import { guidance } from "./guidance.js";
import { intakeFields } from "./intake.js";
import { portal } from "./portal.js";
function loginScreen() {
  const form = $("#login");
  let target;
  bind(form, async ({ workspace, email, code }) => {
    if (!target) {
      await api("login", "POST", { workspace, email });
      target = { workspace, email };
      field(form, "workspace").readOnly = true;
      field(form, "email").readOnly = true;
      $("#verify").hidden = false;
      $("#reset").hidden = false;
      field(form, "code").required = true;
      $("#continue").textContent = "Verify and sign in →";
      requestAnimationFrame(() => field(form, "code").focus());
    } else {
      await api("verify", "POST", { ...target, code });
      location.assign("/");
    }
  });
  $("#reset").onclick = () => location.reload();
}
function newRequest() {
  const fields = intakeFields();
  const key = retryKey();
  bind($("#intake"), async (values) => {
    const body = fields.collect(values);
    let result;
    try {
      result = await api("me/tickets", "POST", body, key(body));
    } catch (error) {
      if (error.status !== 409) throw error;
      await fields.refresh();
      notice(
        "The form changed. Review the updated questions before submitting again.",
      );
      $("#warning").focus();
      return;
    }
    $("#screen").innerHTML =
      `<section class="panel login"><span class="eyebrow">Request #${result.number}</span>
  <h1 tabindex="-1">Request received</h1><p>Your reference is #${result.number}. The team can now review your question.</p>
  <p><a class="button" href="/?requests=${result.id}">View request</a></p><p><a href="/">Open another request</a></p></section>`;
    $("h1").focus();
  });
}
if ($("#inbox") && new URLSearchParams(location.search).has("internal"))
  internal().catch(showError);
else if ($("#inbox"))
  (new URLSearchParams(location.search).has("targets")
    ? targets()
    : new URLSearchParams(location.search).has("feedback")
      ? feedback()
      : new URLSearchParams(location.search).has("reports")
        ? reports()
        : new URLSearchParams(location.search).has("documents")
          ? documents()
          : new URLSearchParams(location.search).has("access")
            ? staffAccess()
            : new URLSearchParams(location.search).has("alerts")
              ? alerts()
              : new URLSearchParams(location.search).has("calendar")
                ? calendar()
                : new URLSearchParams(location.search).has("workflow")
                  ? workflow()
                  : new URLSearchParams(location.search).has("groups")
                    ? groups()
                    : new URLSearchParams(location.search).has("companies")
                      ? companyDirectory()
                      : new URLSearchParams(location.search).has("contacts")
                        ? contacts()
                        : new URLSearchParams(location.search).has("calls")
                          ? calls()
                          : new URLSearchParams(location.search).has(
                                "subscriptions",
                              )
                            ? subscriptions()
                            : new URLSearchParams(location.search).has(
                                  "clients",
                                )
                              ? clients()
                              : new URLSearchParams(location.search).has(
                                    "connectors",
                                  )
                                ? connectors()
                                : new URLSearchParams(location.search).has(
                                      "rules",
                                    )
                                  ? routing()
                                  : new URLSearchParams(location.search).has(
                                        "library",
                                      )
                                    ? library()
                                    : new URLSearchParams(location.search).has(
                                          "editor",
                                        )
                                      ? editor()
                                      : new URLSearchParams(
                                            location.search,
                                          ).has("mail")
                                        ? mail()
                                        : new URLSearchParams(
                                              location.search,
                                            ).has("ticket")
                                          ? conversation()
                                          : inbox()
  ).catch(showError);
if ($("#guidance")) guidance().catch(showError);
if ($("#history")) portal().catch(showError);
if ($("#login")) loginScreen();
if ($("#intake")) newRequest();
if ($("#logout"))
  $("#logout").onclick = async () => {
    try {
      await api("logout", "POST", {});
      location.assign("/");
    } catch {
      notice("Sign out failed. Please retry.");
    }
  };
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-image],[data-document]");
  if (!button) return;
  const doc = button.dataset.document;
  const path = doc ? "documents/" : "screenshots/";
  try {
    const { grant_id } = await api(
      path + (doc || button.dataset.image) + "/grant",
      "POST",
      {},
    );
    const response = await fetch("/v1/" + path + grant_id);
    if (!response.ok) throw Error();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = doc ? button.dataset.name : "screenshot.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  } catch {
    notice(
      (doc ? "Document" : "Screenshot") +
        " unavailable. Refresh or contact your administrator.",
    );
  }
});
