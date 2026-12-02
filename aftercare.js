(() => {
  const collection = db.collection("kbrhAftercareRegistrations");
  const fields = ["firstName", "lastName", "dob", "contact"];
  const form = document.getElementById("aftercareForm");
  const content = document.getElementById("aftercareContent");
  const status = document.getElementById("registrationStatus");
  const rows = document.getElementById("aftercareRows");
  let unsubscribe;
  let canSave = false;

  auth.onAuthStateChanged(user => {
    unsubscribe?.();
    content.hidden = true;
    rows.replaceChildren();
    canSave = false;
    if (!user) return;
    unsubscribe = collection.orderBy("lastName").onSnapshot({includeMetadataChanges:true}, snapshot => {
      if (snapshot.metadata.fromCache) return;
      content.hidden = false;
      canSave = true;
      if (status.textContent === "Checking access…") status.textContent = "";
      rows.replaceChildren();
      snapshot.forEach(doc => {
        const row = rows.insertRow();
        for (const field of fields) row.insertCell().textContent = doc.data()[field];
      });
    }, () => {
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
