(() => {
  'use strict';
  const form = document.getElementById('registrationForm');
  const fields = document.getElementById('registrationFields');
  const save = document.getElementById('saveRegistration');
  const status = document.getElementById('registrationStatus');
  const listStatus = document.getElementById('registrationsStatus');
  const table = document.getElementById('registrationsTable');
  const body = document.getElementById('registrationsBody');
  const registrations = db.collection('kbrhReintegrationRegistrations');
  const fieldNames = ['firstName', 'lastName', 'dateOfBirth', 'contactNumber'];
  let stopWatching;
  let session = 0;
  let saving = false;
  let listReady = false;

  function allowEntry(allowed) {
    fields.disabled = !allowed;
    save.disabled = !allowed;
  }

  function showList(records, message) {
    body.replaceChildren();
    table.hidden = !records.length;
    listStatus.hidden = !message;
    listStatus.textContent = message;
    for (const record of records) {
      const row = body.insertRow();
      for (const name of fieldNames) row.insertCell().textContent = record[name];
    }
  }

  auth.onAuthStateChanged(async user => {
    const currentSession = ++session;
    stopWatching?.();
    stopWatching = undefined;
    saving = false;
    listReady = false;
    form.reset();
    status.textContent = '';
    allowEntry(false);
    showList([], 'Loading registrations…');
    if (!user) return;
    const profile = await loadCurrentStaffProfile();
    if (currentSession !== session) return;
    if (!kbrhPageAllowed('reintegration.html', profile, user) || profile?.active === false || profile?.mustChangePassword) return;

    form.elements.dateOfBirth.max = KBRHDates.today();
    stopWatching = registrations.orderBy('createdAt', 'desc').onSnapshot({ includeMetadataChanges: true }, snapshot => {
      if (currentSession !== session || snapshot.metadata.fromCache) return;
      const records = snapshot.docs.filter(record => !record.metadata.hasPendingWrites).map(record => record.data());
      listReady = true;
      showList(records, records.length ? '' : 'No registrations yet.');
      allowEntry(!saving);
    }, () => {
      if (currentSession !== session) return;
      listReady = false;
      allowEntry(false);
      showList([], 'Could not load registrations. Check your connection and reload this page.');
    });
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || fields.disabled || !auth.currentUser) return;

    const data = Object.fromEntries(fieldNames.map(name => [name, form.elements[name].value.trim()]));
    if (!data.firstName || !data.lastName) {
      status.textContent = 'Enter the applicant’s first and last names.';
      return;
    }
    const birthDate = new Date(data.dateOfBirth + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.dateOfBirth) || Number.isNaN(birthDate.getTime()) ||
        birthDate.toISOString().slice(0, 10) !== data.dateOfBirth || data.dateOfBirth > KBRHDates.today()) {
      status.textContent = 'Enter a valid date of birth that is today or earlier.';
      return;
    }
    if (data.contactNumber.replace(/\D/g, '').length < 7) {
      status.textContent = 'Enter a contact number with at least seven digits.';
      return;
    }

    const currentSession = session;
    saving = true;
    allowEntry(false);
    status.textContent = 'Saving registration…';
    try {
      await registrations.add({ ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (currentSession !== session) return;
      form.reset();
      status.textContent = 'Registration saved.';
    } catch {
      if (currentSession !== session) return;
      status.textContent = 'Could not save the registration. Your entries are still in the form.';
    } finally {
      if (currentSession === session) {
        saving = false;
        allowEntry(listReady);
      }
    }
  });
})();
