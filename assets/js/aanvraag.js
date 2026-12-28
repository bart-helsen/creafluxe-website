// Atelier (atelier.html): turns the request form into five short steps with a summary at
// the end. main.js still checks and sends the form; without this script the steps simply
// follow each other as one long form.
//   atelier.html?zoals=<id>#aanvraag       starts from a realisation (assets/data/realisaties.json)
//   atelier.html?materiaal=<naam>#aanvraag fills in the material (main.js)
(function () {
  "use strict";

  var form = document.querySelector("form[data-wizard]");
  if (!form || !form.validateRequest) return;

  var steps = Array.prototype.slice.call(form.querySelectorAll(".wizard-step"));
  var progress = form.querySelector(".wizard-progress");
  var count = form.querySelector(".wizard-count");
  var nav = form.querySelector(".wizard-nav");
  var back = form.querySelector("[data-wizard-back]");
  var next = form.querySelector("[data-wizard-next]");
  var submit = form.querySelector('button[type="submit"]');
  var status = form.querySelector(".form-status");
  var summary = form.querySelector(".wizard-summary");
  var done = document.querySelector(".wizard-done");
  var el = form.elements;
  var current = 0;
  var reached = 0;   // furthest step so far: the visitor can jump back and forth up to here

  var PLACEHOLDERS = {
    like: "Wat mag hetzelfde blijven en wat wil je anders? bv. een andere naam, maat of kleur",
    gift: "Voor wie is het, wat is de gelegenheid en wat past bij die persoon?",
    business: "Wat doet je zaak of vereniging, en waar komt het stuk te hangen of te liggen?",
    fit: "Waar moet het in passen en wat moet het vasthouden of verdelen?",
    design: "Wat stelt je ontwerp voor en waarvoor dient het?",
    unsure: "Vertel wat je in gedachten hebt, ook als het nog vaag is."
  };

  // ---- Reading the form ----------------------------------------------------
  function chosen(name) { return form.querySelector('input[name="' + name + '"]:checked'); }
  function labelOf(input) { return input ? input.closest("label").querySelector("strong").textContent : ""; }
  function optionText(select) { return select.value ? select.options[select.selectedIndex].text : ""; }
  function today() {
    var d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  // ---- What shows depends on the first choice ------------------------------
  function syncStart() {
    var start = chosen("start");
    var value = start ? start.value : "";
    form.querySelectorAll("[data-when]").forEach(function (part) {
      part.hidden = part.getAttribute("data-when") !== value;
    });
    el.brief.placeholder = PLACEHOLDERS[value] || "Wat moet het worden, voor wie is het en waarvoor dient het?";
    // A piece only counts as an example while "Iets zoals een realisatie" is chosen.
    form.querySelectorAll('input[name="example"]').forEach(function (r) { r.disabled = value !== "like"; });
  }

  form.extraRules = function (bad) {
    if (!chosen("start")) bad(form.querySelector('input[name="start"]'), "Kies wat het best past.");
    var start = chosen("start");
    if (start && start.value === "like" && !chosen("example")) {
      bad(form.querySelector('input[name="example"]'), "Kies een stuk, of kies hierboven iets anders.");
    }
    var qty = Number(el.quantity.value);
    if (!(qty >= 1 && qty <= 10000 && qty === Math.floor(qty))) bad(el.quantity, "Vul een geheel aantal in, vanaf 1.");
    if (el.needed_by.validity.badInput) bad(el.needed_by, "Vul een volledige datum in, of laat dit leeg.");
    else if (el.needed_by.value && el.needed_by.value < today()) bad(el.needed_by, "Kies een datum die nog moet komen.");
  };

  // ---- Summary on the last step --------------------------------------------
  function buildSummary() {
    var start = chosen("start");
    var example = start && start.value === "like" ? chosen("example") : null;
    var files = Array.prototype.map.call(el["files[]"].files, function (f) { return f.name; }).join(", ");
    var date = el.needed_by.value ? el.needed_by.value.split("-").reverse().map(Number).join("/") : "";
    var rows = [
      [0, "Wat", example ? "Zoals: " + labelOf(example) : labelOf(start)],
      [0, "Beschrijving", el.brief.value.trim()],
      [1, "Afmetingen", el.size.value.trim() || "Nog te bespreken"],
      [1, "Aantal", el.quantity.value],
      [1, "Materiaal", el.material.value.trim() || "Graag advies"],
      [1, "Techniek", el.technique.value === "Weet ik nog niet" ? "Graag advies" : el.technique.value],
      [2, "Tekst", el.personal_text.value.trim() || "Geen"],
      [2, "Bestanden", files || "Geen"],
      [3, "Nodig tegen", date || "Geen vaste datum"],
      [3, "Budget", optionText(el.budget) || "Nog niet bepaald"]
    ];
    summary.textContent = "";
    var last = -1;
    var list = null;
    rows.forEach(function (row) {
      if (row[0] !== last) {
        last = row[0];
        var group = document.createElement("div");
        group.className = "summary-group";
        list = document.createElement("dl");
        var edit = document.createElement("button");
        edit.type = "button";
        edit.className = "summary-edit";
        edit.textContent = "Wijzig";
        edit.setAttribute("aria-label", "Wijzig " + steps[last].getAttribute("data-step").toLowerCase());
        edit.addEventListener("click", show.bind(null, last, true));
        group.appendChild(list);
        group.appendChild(edit);
        summary.appendChild(group);
      }
      var dt = document.createElement("dt");
      var dd = document.createElement("dd");
      dt.textContent = row[1];
      dd.textContent = row[2];
      list.appendChild(dt);
      list.appendChild(dd);
    });
  }

  // ---- Moving between the steps ----------------------------------------------
  function setStatus(text) {
    status.textContent = text || "";
    status.className = "form-status" + (text ? " is-error" : "");
  }

  function show(index, focus) {
    current = index;
    reached = Math.max(reached, index);
    var last = index === steps.length - 1;
    steps.forEach(function (step, i) { step.hidden = i !== index; });
    Array.prototype.forEach.call(nav.children, function (li, i) {
      var b = li.firstChild;
      b.disabled = i > reached;
      li.className = i < index ? "is-done" : "";
      if (i === index) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
    count.textContent = "Stap " + (index + 1) + " van " + steps.length;
    back.hidden = index === 0;
    next.hidden = last;
    submit.hidden = !last;
    if (last) buildSummary();
    setStatus("");
    if (focus) {
      steps[index].querySelector("legend").focus({ preventScroll: true });
      // Only scroll when the top of the form is out of view.
      if (form.getBoundingClientRect().top < 90) form.scrollIntoView({ block: "start" });
    }
  }

  // Going forward needs every step in between to be fine; going back is always allowed.
  function go(target) {
    while (current < target) {
      if (!form.validateRequest(steps[current])) { setStatus("Controleer de gemarkeerde velden."); return; }
      if (current + 1 === target) break;
      show(current + 1, false);
    }
    show(target, true);
  }

  steps.forEach(function (step, i) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = step.getAttribute("data-step");
    b.addEventListener("click", function () { go(i); });
    li.appendChild(b);
    nav.appendChild(li);
  });

  back.addEventListener("click", function () { go(current - 1); });
  next.addEventListener("click", function () { go(current + 1); });

  // Enter in a text field means "next" until the last step. Runs before main.js.
  document.addEventListener("submit", function (e) {
    if (e.target !== form || current === steps.length - 1) return;
    e.preventDefault();
    e.stopPropagation();
    go(current + 1);
  }, true);

  form.addEventListener("request:invalid", function (e) {
    var i = steps.findIndex(function (s) { return s.contains(e.detail.field); });
    if (i !== -1 && i !== current) show(i, false);
  });

  form.querySelectorAll('input[name="start"]').forEach(function (r) { r.addEventListener("change", syncStart); });

  // ---- After sending ---------------------------------------------------------
  form.addEventListener("request:sent", function () {
    form.hidden = true;
    done.hidden = false;
    done.querySelector("h3").focus({ preventScroll: true });
    done.scrollIntoView({ block: "center" });
  });
  done.querySelector("[data-wizard-again]").addEventListener("click", function () {
    done.hidden = true;
    form.hidden = false;
    reached = 0;
    syncStart();
    show(0, true);
  });

  // ---- Start -----------------------------------------------------------------
  el.needed_by.min = today();
  try {
    var wanted = new URLSearchParams(window.location.search).get("zoals");
    var match = wanted && Array.prototype.find.call(form.querySelectorAll('input[name="example"]'), function (r) { return r.value === wanted; });
    if (match) {
      form.querySelector('input[name="start"][value="like"]').checked = true;
      match.checked = true;
    }
  } catch (e) { /* old browser: start with an empty form */ }

  progress.hidden = false;
  summary.hidden = false;
  syncStart();
  show(0, false);
  // The form just became shorter or longer: put the visitor back at its start.
  if (window.location.hash === "#aanvraag") document.getElementById("aanvraag").scrollIntoView();
})();
