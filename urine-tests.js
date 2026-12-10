(() => {
  "use strict";

  const substances = ["COC", "MET", "THC", "AMP", "MOR", "OXY", "FYL", "BUP", "BZD", "EDDP"];
  const fieldLabels = {
    done: "Done status",
    result: "Test result",
    testedFor: "Tested-for field",
    expectedSubstances: "Expected substances"
  };
  const byId = id => document.getElementById(id);
  const testDate = byId("testDate");
  const savedDate = byId("savedTestDate");
  const tableBody = byId("testRows");
  const printButton = byId("printTests");
  const ref = () => db.collection("kbrh").doc("houseUrineTests");

  let roster = [];
  let days = {};
  let rosterReady = false;
  let historyReady = false;
  let pending = 0;
  let expectedDialog = null;
  let chain = Promise.resolve();

  testDate.value = KBRHDates.today();

  function escape(value) {
    const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
    return String(value ?? "").replace(/[&<>"']/g, char => entities[char]);
  }

  function status(text, error = false) {
    const message = byId("testStatus");
    message.textContent = text;
    const modalStatus = expectedDialog?.querySelector(".expected-status");
    if (modalStatus) modalStatus.textContent = text;
    message.classList.toggle("error", error);
  }

  function calendarDate(value) {
    try {
      return KBRHDates.dateOnly(value?.toDate?.() ?? value);
    } catch {
      return "";
    }
  }

  function wasInPhaseOne(resident, day, today) {
    if (!resident?.id) return false;
    const phase = resident.phase || "phase1";
    if (day >= today) return !resident.archived && phase === "phase1";

    const entryDate = calendarDate(resident.entryDate);
    const phaseTwoDate = calendarDate(resident.phase2AdmissionDate || resident.phase2EntryDate);
    const dischargedDate = calendarDate(resident.dischargedAt || resident.archivedAt);
    return Boolean(entryDate && day >= entryDate &&
      (!resident.archived || (dischargedDate && day <= dischargedDate)) &&
      ((phase === "phase1" && !phaseTwoDate) || (phaseTwoDate && day < phaseTwoDate)));
  }

  function residentName(resident) {
    return [resident.firstName, resident.lastName].filter(Boolean).join(" ");
  }

  function residentsForDate(day) {
    const today = KBRHDates.today();
    const result = new Map(roster.filter(resident => wasInPhaseOne(resident, day, today))
      .map(resident => [resident.id, {id: resident.id, name: residentName(resident)}]));
    for (const [id, saved] of Object.entries(days[day] || {})) {
      if (saved) result.set(id, {id, name: saved.name || result.get(id)?.name || "Unnamed resident"});
    }
    return [...result.values()].sort((a, b) => a.name.localeCompare(b.name, "en-CA"));
  }

  function expectedForDate(history, day, residentId) {
    let latest = "";
    let expected = [];
    for (const [date, rows] of Object.entries(history)) {
      const selection = rows?.[residentId]?.expectedSubstances;
      if (date <= day && date > latest && Array.isArray(selection)) {
        latest = date;
        expected = selection;
      }
    }
    return expected;
  }

  function worksheetRow(name, entry) {
    const expected = Array.isArray(entry.expectedSubstances) ? entry.expectedSubstances.join(", ") : "";
    const result = entry.result === "-" ? "−" : entry.result || "";
    const cells = [name, entry.done ? "✓" : "", result, entry.testedFor, expected];
    return "<tr>" + cells.map(value => `<td>${escape(value)}</td>`).join("") + "</tr>";
  }

  function preparePrint() {
    const landscape = byId("printOrientation").value === "landscape";
    document.body.dataset.urinePrintOrientation = landscape ? "landscape" : "portrait";
    byId("printTestDate").textContent = testDate.value;
    const rows = [...tableBody.querySelectorAll("tr[data-id]")];
    const sheet = byId("urineTestPrint");
    // Letter paper with half-inch margins, reserving space for the heading and table header.
    const rowBudget = landscape ? 480 : 660;
    const rowHeight = Math.max(20, Math.min(58, Math.floor(rowBudget / Math.max(1, rows.length))));
    sheet.style.setProperty("--urine-print-row-height", rowHeight + "pt");

    const printRows = byId("printTestRows");
    printRows.innerHTML = rows.map(row => worksheetRow(row.cells[0].textContent, {
      done: row.querySelector('[data-field="done"]').checked,
      result: row.querySelector('[data-field="result"]').value,
      testedFor: row.querySelector('[data-field="testedFor"]').value,
      expectedSubstances: [...(expectedDialog?.dataset.residentId === row.dataset.id ? expectedDialog : row).querySelectorAll('[data-field="expectedSubstances"]:checked')].map(input => input.value)
    })).join("") || worksheetRow("", {});

    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const fontSize = landscape ? 10 : 11;
    // The name column uses 19% of the printable letter width. Allow for cell padding.
    const usableWidth = ((landscape ? 720 : 540) * 0.19 - 12) / 0.75;
    context.font = fontSize + "pt Arial";
    for (const row of printRows.rows) {
      const cell = row.cells[0];
      const measured = context.measureText(cell.textContent).width;
      if (measured > usableWidth) cell.style.fontSize = (fontSize * usableWidth / measured).toFixed(2) + "pt";
    }
  }

  function render() {
    if (pending || expectedDialog) return;

    savedDate.innerHTML = '<option value="">Choose a saved date…</option>' +
      Object.keys(days).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().reverse()
        .map(day => `<option value="${day}">${day}</option>`).join("");
    savedDate.value = Object.hasOwn(days, testDate.value) ? testDate.value : "";
    savedDate.disabled = !historyReady || savedDate.options.length === 1;
    printButton.disabled = !(historyReady && rosterReady && testDate.value);
    if (printButton.disabled) return;

    const day = testDate.value;
    const saved = days[day] || {};
    const residents = residentsForDate(day);
    const active = document.activeElement;
    if (active?.matches("#testRows input[type=text]")) return;
    tableBody.innerHTML = residents.map(resident => {
      const entry = saved[resident.id] || {};
      const expected = expectedForDate(days, day, resident.id);
      const name = escape(resident.name);
      return `<tr data-id="${escape(resident.id)}">
        <td>${name}</td>
        <td><input type="checkbox" data-field="done" aria-label="Done for ${name}" ${entry.done ? "checked" : ""}></td>
        <td><select data-field="result" class="${entry.result === "+" ? "positive" : entry.result === "-" ? "negative" : ""}" aria-label="Result for ${name}">
          <option value="">Select…</option>
          <option value="+" ${entry.result === "+" ? "selected" : ""}>+</option>
          <option value="-" ${entry.result === "-" ? "selected" : ""}>−</option>
        </select></td>
        <td><input type="text" maxlength="200" data-field="testedFor" aria-label="Tested for ${name}" value="${escape(entry.testedFor)}" placeholder="e.g. COC, THC"></td>
        <td><button type="button" class="expected-trigger" aria-haspopup="dialog" aria-label="Edit expected substances for ${name}">${escape(expected.join(", ") || "Select expected")}</button>
          <dialog class="expected-dialog" aria-label="Expected substances for ${name}"><h2>Expected substances</h2><p>${name}</p><div class="expected-options">
            ${substances.map(code => `<label class="expected-option"><input type="checkbox" data-field="expectedSubstances" value="${code}" ${expected.includes(code) ? "checked" : ""}><span class="expected-option-code">${code}</span></label>`).join("")}
          </div>
        <p role="status" class="expected-status"></p><button type="button" class="expected-close">Done</button></dialog></td>
      </tr>`;
    }).join("") || '<tr><td colspan="5">No Phase 1 residents to display for this date.</td></tr>';

  }

  tableBody.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button?.matches(".expected-trigger")) return;
    const dialog = button.nextElementSibling;
    const id = button.closest("tr").dataset.id;
    dialog.dataset.residentId = id;
    expectedDialog = dialog;
    document.body.append(dialog);
    const saveSelection = event => saveInput(event, id);
    dialog.addEventListener("change", saveSelection);
    dialog.querySelector(".expected-close").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      dialog.removeEventListener("change", saveSelection);
      button.after(dialog);
      expectedDialog = null;
      render();
      [...tableBody.rows].find(row => row.dataset.id === id)?.querySelector(".expected-trigger")?.focus();
    }, {once: true});
    dialog.showModal();
  });

  async function saveField(day, resident, field, value) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("Sign in again to save.");
    const guard = await kbrhCMSReadGuard();
    const today = KBRHDates.today();
    const updatedAt = new Date().toISOString();

    const result = await db.runTransaction(async tx => {
      const document = ref();
      await guard.check(tx);
      const snapshot = await tx.get(document);
      const history = snapshot.data()?.days || {};
      const previous = history[day]?.[resident.id];
      const rosterRecord = (guard.data.roster || []).find(row => row?.id === resident.id);
      if (!previous && !wasInPhaseOne(rosterRecord, day, today)) {
        throw new Error("This resident has no Phase 1 roster record for the selected date.");
      }

      let next = value;
      if (field === "expectedSubstances") {
        const checked = new Set(expectedForDate(history, day, resident.id));
        if (checked.has(value.code) === value.checked) return null;
        if (value.checked) checked.add(value.code);
        else checked.delete(value.code);
        next = substances.filter(code => checked.has(code));
      }
      const unchanged = previous?.[field] === next;
      if (unchanged) return null;

      const entry = {
        ...previous,
        name: previous?.name || (rosterRecord ? residentName(rosterRecord) : resident.name),
        phase: "phase1",
        [field]: next,
        updatedAt,
        updatedByUid: uid
      };
      tx.set(document, {days: {[day]: {[resident.id]: entry}}}, {merge: true});
      return entry;
    });
    if (!result) return;

    const current = days[day]?.[resident.id];
    if (!current?.updatedAt || current.updatedAt <= result.updatedAt) {
      days = {...days, [day]: {...days[day], [resident.id]: result}};
    }
    try {
      const identity = typeof getCurrentStaffIdentity === "function" ? await getCurrentStaffIdentity() : {};
      await db.collection("kbrhAudit").add({
        page: "urine-tests.html",
        residentId: resident.id,
        summary: `House-wide urine test updated: ${resident.name}`,
        changes: [`Test date: ${day}`, `${fieldLabels[field]} updated`],
        staffUid: uid,
        staffName: identity.name || identity.email || "Staff",
        staffEmail: identity.email || "",
        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
        timestampIso: updatedAt
      });
    } catch (error) {
      console.warn("Urine test saved; audit logging failed", error);
    }
  }

  function saveInput(event, residentId = event.target.closest("tr")?.dataset.id) {
    const input = event.target;
    const field = input.dataset.field;
    const day = testDate.value;
    if (!Object.hasOwn(fieldLabels, field) || !day || !rosterReady || !historyReady) return;

    const resident = residentsForDate(day).find(person => person.id === residentId);
    if (!resident) return;

    let value = input.value;
    if (field === "done") value = input.checked;
    if (field === "expectedSubstances") {
      if (!substances.includes(input.value)) return;
      value = {code: input.value, checked: input.checked};
    }
    if (field === "result" && !["", "+", "-"].includes(value)) return;

    pending++;
    status("Saving…");
    testDate.disabled = savedDate.disabled = printButton.disabled = true;
    chain = chain.then(() => saveField(day, resident, field, value))
      .then(() => status("Saved"))
      .catch(error => {
        console.error(error);
        status("Save failed. Change the field again to retry: " + (error.message || error), true);
      })
      .finally(() => {
        pending--;
        if (!pending) {
          testDate.disabled = false;
          render();
        }
      });
  }
  tableBody.addEventListener("change", event => saveInput(event));

  testDate.addEventListener("change", render);
  savedDate.addEventListener("change", () => {
    if (savedDate.value) {
      testDate.value = savedDate.value;
      render();
    }
  });
  window.addEventListener("beforeprint", preparePrint);
  printButton.addEventListener("click", () => { preparePrint(); window.print(); });

  auth.onAuthStateChanged(user => {
    if (!user) return;
    listenToAppState(state => {
      roster = state.roster || [];
      rosterReady = true;
      render();
    });
    ref().onSnapshot(snapshot => {
      days = snapshot.data()?.days || {};
      historyReady = true;
      status(pending ? "Saving…" : "Changes save automatically.");
      render();
    }, error => {
      console.error(error);
      historyReady = false;
      render();
      status("Could not load saved tests: " + error.message, true);
    });
  });
})();
