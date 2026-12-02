(() => {
  const collection = db.collection("kbrhAftercareRegistrations");
  const fields = ["firstName", "lastName", "dob", "contact"];
  const form = document.getElementById("aftercareForm");
  const content = document.getElementById("aftercareContent");
  const status = document.getElementById("registrationStatus");
  const rows = document.getElementById("aftercareRows");
  const date = document.getElementById("attendanceDate");
  const attendanceStatus = document.getElementById("attendanceStatus");
  let present = new Set();
  let ready = false;
  let stopAttendance;
  let pending = 0;
  date.value = KBRHDates.today();
  const session = () => db.collection("kbrhAftercareAttendance").doc(date.value).collection("present");

  function renderAttendance() {
    for (const box of rows.querySelectorAll("[data-registration]")) {
      box.checked = present.has(box.dataset.registration);
      box.disabled = !ready || pending > 0;
    }
    if (ready) attendanceStatus.textContent = present.size + " present";
  }

  function loadAttendance() {
    stopAttendance?.();
    present = new Set();
    ready = false;
    renderAttendance();
    attendanceStatus.textContent = date.value ? "Loading attendance…" : "Choose a session date.";
    if (!canSave || !date.value) return;
    stopAttendance = session().onSnapshot({includeMetadataChanges:true}, snapshot => {
      if (snapshot.metadata.fromCache) return;
      present = new Set(snapshot.docs.map(doc => doc.id));
      ready = true;
      renderAttendance();
    }, () => {
      ready = false;
      renderAttendance();
      attendanceStatus.textContent = "Attendance could not be loaded.";
    });
  }

  date.addEventListener("change", loadAttendance);
  rows.addEventListener("change", async event => {
    const box = event.target;
    if (!box.dataset.registration || !ready || pending) return;
    const ref = session().doc(box.dataset.registration);
    const checked = box.checked;
    pending++;
    date.disabled = true;
    for (const input of rows.querySelectorAll("[data-registration]")) input.disabled = true;
    let failed = false;
    try {
      if (checked) await ref.set({present:true});
      else await ref.delete();
    } catch (_) {
      failed = true;
    } finally {
      pending--;
      date.disabled = false;
      renderAttendance();
      if (failed) attendanceStatus.textContent = "Attendance could not be saved. Try again.";
    }
  });

  const intakeDialog = document.getElementById("intakeDialog");
  const intakeCycle = document.getElementById("intakeCycle");
  const intakeForm = document.getElementById("intakeForm");
  const intakeFields = document.getElementById("intakeFields");
  const intakeStatus = document.getElementById("intakeStatus");
  const intakeKeys = ["housing","food","income","transportation","accessibility","contact","followUp"];
  let intakeRegistration = "";
  let loadVersion = 0;
  const intakeRef = () => collection.doc(intakeRegistration).collection("intakes").doc(intakeCycle.value);

  document.getElementById("closeIntake").onclick = () => intakeDialog.close();
  intakeDialog.addEventListener("close", () => {
    loadVersion++;
    intakeForm.reset();
  });
  intakeCycle.addEventListener("change", async () => {
    const version = ++loadVersion;
    intakeForm.reset();
    intakeFields.disabled = true;
    intakeStatus.textContent = "Choose the start date of the program cycle.";
    if (!intakeCycle.value || !intakeRegistration) return;
    intakeStatus.textContent = "Loading intake…";
    try {
      const snapshot = await intakeRef().get({source:"server"});
      if (version !== loadVersion) return;
      const answers = snapshot.data() || {};
      for (const key of intakeKeys) intakeForm.elements[key].value = answers[key] || "";
      intakeStatus.textContent = snapshot.exists ? "Saved intake loaded." : "New intake for this cycle.";
      intakeFields.disabled = false;
    } catch (_) {
      if (version === loadVersion) intakeStatus.textContent = "Intake could not be loaded.";
    }
  });
  intakeForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!canSave || !intakeCycle.value || intakeFields.disabled) return;
    const ref = intakeRef();
    const version = loadVersion;
    const answers = Object.fromEntries(intakeKeys.map(key => [key, intakeForm.elements[key].value.trim()]));
    intakeFields.disabled = intakeCycle.disabled = true;
    try {
      await ref.set(answers);
      if (version === loadVersion) intakeStatus.textContent = "Intake saved.";
    } catch (_) {
      if (version === loadVersion) intakeStatus.textContent = "Intake could not be saved. Try again.";
    } finally {
      intakeCycle.disabled = false;
      if (version === loadVersion) intakeFields.disabled = false;
    }
  });

  const showArchived = document.getElementById("showArchived");
  const actionStatus = document.getElementById("applicantActionStatus");
  const heading = document.getElementById("registrationHeading");
  const cancelEdit = document.getElementById("cancelRegistrationEdit");
  const submit = form.querySelector('[type="submit"]');
  let registrations = [];
  let editId = "";

  function resetEdit() {
    editId = "";
    form.reset();
    heading.textContent = "New registration";
    submit.textContent = "Register";
    cancelEdit.hidden = true;
  }

  async function changeStatus(doc, next) {
    try {
      await doc.ref.update({status: next});
      if (editId === doc.id && next === "deleted") resetEdit();
      actionStatus.textContent = {archived:"Applicant archived.", active:"Applicant restored.", deleted:"Applicant deleted from the lists."}[next];
    } catch (_) {
      actionStatus.textContent = "Could not update the applicant. Try again.";
    }
  }

  function renderRegistrations() {
      rows.replaceChildren();
      registrations.forEach(doc => {
        const person = doc.data();
        if (person.status === "deleted" || (person.status === "archived") !== showArchived.checked) return;
        const row = rows.insertRow();
        for (const field of fields) row.insertCell().textContent = person[field];
        const box = document.createElement("input");
        box.type = "checkbox";
        box.dataset.registration = doc.id;
        box.setAttribute("aria-label", "Present: " + person.firstName + " " + person.lastName);
        row.insertCell().append(box);
        const intake = document.createElement("button");
        intake.type = "button";
        intake.textContent = "Intake";
        intake.onclick = () => {
          intakeRegistration = doc.id;
          intakeCycle.value = "";
          intakeFields.disabled = true;
          intakeStatus.textContent = "Choose the start date of the program cycle.";
          document.getElementById("intakeParticipant").textContent = person.firstName + " " + person.lastName;
          intakeDialog.showModal();
        };
        row.insertCell().append(intake);
        const actions = row.insertCell();
        const addAction = (label, action) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.onclick = action;
          actions.append(button);
        };
        addAction("Edit", () => {
          editId = doc.id;
          for (const field of fields) form.elements[field].value = person[field];
          heading.textContent = "Edit registration";
          submit.textContent = "Save changes";
          cancelEdit.hidden = false;
          form.elements.firstName.focus();
        });
        const archived = person.status === "archived";
        addAction(archived ? "Restore" : "Archive", () => changeStatus(doc, archived ? "active" : "archived"));
        addAction("Delete", () => {
          if (confirm("Delete " + person.firstName + " " + person.lastName + " from the applicant lists? Existing intake and attendance records will be retained.")) {
            changeStatus(doc, "deleted");
          }
        });
      });

    renderAttendance();
  }

  cancelEdit.onclick = resetEdit;
  showArchived.onchange = renderRegistrations;

  let unsubscribe;
  let canSave = false;

  auth.onAuthStateChanged(user => {
    unsubscribe?.();
    stopAttendance?.();
    ready = false;
    content.hidden = true;
    rows.replaceChildren();
    registrations = [];
    resetEdit();
    canSave = false;
    if (intakeDialog.open) intakeDialog.close();
    if (!user) return;
    unsubscribe = collection.orderBy("lastName").onSnapshot({includeMetadataChanges:true}, snapshot => {
      if (snapshot.metadata.fromCache) return;
      content.hidden = false;
      const firstLoad = !canSave;
      canSave = true;
      if (status.textContent === "Checking access…") status.textContent = "";
      registrations = snapshot.docs;
      renderRegistrations();
      if (firstLoad) loadAttendance();
      else renderAttendance();
    }, () => {
      stopAttendance?.();
      ready = false;
      content.hidden = true;
      rows.replaceChildren();
      canSave = false;
    if (intakeDialog.open) intakeDialog.close();
      status.textContent = "Aftercare registrations are unavailable for this account.";
    });
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!canSave) return;
    const registration = Object.fromEntries(fields.map(field => [field, form.elements[field].value.trim()]));
    if (fields.some(field => !registration[field])) {
      status.textContent = "Complete all four fields.";
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      if (editId) await collection.doc(editId).update(registration);
      else await collection.add(registration);
      resetEdit();
      status.textContent = "Registration saved.";
    } catch (error) {
      status.textContent = "Registration could not be saved.";
    } finally {
      button.disabled = false;
    }
  });
})();
