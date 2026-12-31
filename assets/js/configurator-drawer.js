// Drawer organizer (ladeverdeler.html): sends the request.
//
// The layout itself (planner, drawing, changes by hand) is in assets/js/drawer/. Those five files are copies of
// product-tools/drawer-organizer/configurator: change them there, so the website and the generator keep the same rules.
// php/drawer-organizer.php checks the configuration again.
(function () {
  "use strict";

  var form = document.getElementById("drawer-form");
  if (!form || !window.CreafluxeDrawer) return;
  var $ = function (id) { return document.getElementById(id); };
  var statusEl = $("form-status"), submitBtn = form.querySelector('button[type="submit"]');
  form.querySelector('input[name="started"]').value = String(Math.floor(Date.now() / 1000));

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = "form-status" + (kind ? " is-" + kind : "");
  }

  // Enter in a size field uses the number; it must not send the request.
  form.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT" || e.target.closest("[data-contact]") || e.target.type === "checkbox") return;
    e.preventDefault();
    e.target.blur();
  });

  function markError(input, message) {
    var f = input.closest(".field"), msg = document.createElement("p");
    f.classList.add("has-error");
    msg.className = "field-error";
    msg.id = input.id + "-error";
    msg.textContent = message;
    f.appendChild(msg);
    input.setAttribute("aria-describedby", msg.id);
  }

  function validateContact() {
    form.querySelectorAll(".has-error").forEach(function (f) { f.classList.remove("has-error"); });
    form.querySelectorAll(".field-error").forEach(function (m) { m.remove(); });
    var bad = null, name = $("f-name"), email = $("f-email"), privacy = $("f-privacy");
    if (!name.value.trim()) { markError(name, "Vul je naam in."); bad = bad || name; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { markError(email, "Vul een geldig e-mailadres in, bv. naam@voorbeeld.be."); bad = bad || email; }
    if (!privacy.checked) { markError(privacy, "Vink aan dat je akkoord gaat."); bad = bad || privacy; }
    if (bad) bad.focus();
    return !bad;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var problem = window.CreafluxeDrawer.problem();
    if (problem) { setStatus(problem, "error"); return; }
    if (!validateContact()) { setStatus("Controleer de gemarkeerde velden.", "error"); return; }
    $("c-configuration").value = JSON.stringify(window.CreafluxeDrawer.config());

    submitBtn.disabled = true;
    setStatus("Bezig met versturen…");
    fetch(form.action, { method: "POST", body: new FormData(form), headers: { "Accept": "application/json" } })
      .then(function (res) { return res.json().catch(function () { return { ok: false }; }); })
      .then(function (data) {
        if (data.ok) {
          setStatus("Bedankt! Je aanvraag is verstuurd. Je krijgt zo dadelijk een bevestiging per e-mail, en binnen twee werkdagen een richtprijs.", "success");
        } else {
          submitBtn.disabled = false;
          setStatus(data.error || "Versturen is niet gelukt. Probeer het opnieuw of mail naar offerte@creafluxe.be.", "error");
        }
      })
      .catch(function () {
        submitBtn.disabled = false;
        setStatus("Geen verbinding. Controleer je internet en probeer het opnieuw, of mail naar offerte@creafluxe.be.", "error");
      });
  });
})();
