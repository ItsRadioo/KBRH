(() => {
  const rows = document.getElementById("birthdayRows");
  const status = document.getElementById("birthdayStatus");
  const formatter = new Intl.DateTimeFormat("en-CA", {month:"long", day:"numeric", timeZone:"UTC"});
  let unsubscribe;

  auth.onAuthStateChanged(async user => {
    unsubscribe?.();
    rows.replaceChildren();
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
      rows.replaceChildren();
      for (const item of birthdays) {
        const row = rows.insertRow();
        row.insertCell().textContent = item.name;
        row.insertCell().textContent = formatter.format(item.date) + (item.day === today ? " · Today" : "");
        row.insertCell().textContent = item.phase === "phase2" ? "Phase 2" : "Phase 1";
      }
      status.textContent = birthdays.length ? "Upcoming birthdays first." : "No birthdays on file for your active rosters.";
    });
  });
})();