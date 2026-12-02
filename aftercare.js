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

  let unsubscribe;
  let canSave = false;

  auth.onAuthStateChanged(user => {
    unsubscribe?.();
    stopAttendance?.();
    ready = false;
    content.hidden = true;
    rows.replaceChildren();
    canSave = false;
    if (!user) return;
    unsubscribe = collection.orderBy("lastName").onSnapshot({includeMetadataChanges:true}, snapshot => {
      if (snapshot.metadata.fromCache) return;
      content.hidden = false;
      const firstLoad = !canSave;
      canSave = true;
      if (status.textContent === "Checking access…") status.textContent = "";
      rows.replaceChildren();
      snapshot.forEach(doc => {
        const row = rows.insertRow();
        const person = doc.data();
        for (const field of fields) row.insertCell().textContent = person[field];
        const box = document.createElement("input");
        box.type = "checkbox";
        box.dataset.registration = doc.id;
        box.setAttribute("aria-label", "Present: " + person.firstName + " " + person.lastName);
        row.insertCell().append(box);
      });
      if (firstLoad) loadAttendance();
      else renderAttendance();
    }, () => {
      stopAttendance?.();
      ready = false;
      content.hidden = true;
      rows.replaceChildren();
      canSave = false;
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
      await collection.add(registration);
      form.reset();
      status.textContent = "Registration saved.";
    } catch (error) {
      status.textContent = "Registration could not be saved.";
    } finally {
      button.disabled = false;
    }
  });
})();
