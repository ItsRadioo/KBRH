(() => {
  const groups = Object.fromEntries(["phase1", "phase2"].map(phase => {
    const section = document.getElementById(phase + "Birthdays");
    return [phase, {section, rows:section.querySelector("tbody")}];
  }));
  const status = document.getElementById("birthdayStatus");
  const formatter = new Intl.DateTimeFormat("en-CA", {month:"long", day:"numeric", timeZone:"UTC"});
  let unsubscribe;

  auth.onAuthStateChanged(async user => {
    unsubscribe?.();
    for (const {section, rows} of Object.values(groups)) {
      section.hidden = true;
      rows.replaceChildren();
    }
    if (!user) return;
    const profile = await loadCurrentStaffProfile();
    if (auth.currentUser?.uid !== user.uid || profile?.lookupFailed ||
        profile?.active === false || profile?.mustChangePassword) return;
    const allowed = {
      phase1:kbrhPageAllowed("roster.html",profile,user),
      phase2:kbrhPageAllowed("phase2.html",profile,user)
    };
    if (!allowed.phase1 && !allowed.phase2) return;

    unsubscribe = listenToAppState(state => {
      const today = KBRHDates.today().slice(5);
      const birthdays = (state.roster || []).flatMap(resident => {
        const phase = resident?.phase || "phase1";
        if (!resident || resident === "temp" || resident.archived || !Object.hasOwn(allowed,phase) || !allowed[phase]) return [];
        const dob = String(resident.dob || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return [];
        const date = new Date(dob + "T00:00:00Z");
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== dob) return [];
        const name = [resident.firstName,resident.lastName].filter(Boolean).join(" ").trim() || "Unnamed resident";
        const day = dob.slice(5);
        return [{name,phase,date,day,order:(day < today ? "1" : "0") + day}];
      }).sort((a,b) => a.order.localeCompare(b.order) || a.name.localeCompare(b.name,"en-CA"));
      for (const [phase, {section, rows}] of Object.entries(groups)) {
        section.hidden = !allowed[phase];
        rows.replaceChildren();
        if (!allowed[phase]) continue;
        const entries = birthdays.filter(item => item.phase === phase);
        for (const item of entries) {
          const row = rows.insertRow();
          row.insertCell().textContent = item.name;
          row.insertCell().textContent = formatter.format(item.date) + (item.day === today ? " · Today" : "");
        }
        if (!entries.length) {
          const cell = rows.insertRow().insertCell();
          cell.colSpan = 2;
          cell.textContent = "No birthdays on file for current residents.";
        }
      }
      status.textContent = "Upcoming birthdays first in each phase.";
    });
  });
})();