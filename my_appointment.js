// ---------- 1. Data ----------
    // Later, this array will come from your API: fetch('/appointments/mine')
    let appointments = [
      { id: 1, initials: "SC", doctor: "Dr. Sarah Chen",  specialty: "General Medicine",
        visit: "Follow-up consultation", code: "CW-1042", mode: "In person",
        date: "Oct 14, 2026", time: "10:30–11:00 AM (ET)", status: "confirmed" },
      { id: 2, initials: "JP", doctor: "Dr. James Patel", specialty: "Dermatology",
        visit: "Skin consultation",       code: "CW-1088", mode: "In person",
        date: "Oct 28, 2026", time: "2:00–2:30 PM (ET)",   status: "pending" },
      { id: 3, initials: "SC", doctor: "Dr. Sarah Chen",  specialty: "General Medicine",
        visit: "General checkup",         code: "CW-0986", mode: "In person",
        date: "Sep 24, 2026", time: "9:00–9:30 AM (ET)",   status: "completed" },
      { id: 4, initials: "JP", doctor: "Dr. James Patel", specialty: "Dermatology",
        visit: "Skin consultation",       code: "CW-0951", mode: "In person",
        date: "Sep 10, 2026", time: "1:30–2:00 PM (ET)",   status: "cancelled" }
    ];
 
    let currentFilter = "all";
 
    // ---------- 2. Helpers ----------
    const upcomingStatuses = ["confirmed", "pending"];
 
    function isUpcoming(a) { return upcomingStatuses.includes(a.status); }
 
    function capitalize(word) { return word.charAt(0).toUpperCase() + word.slice(1); }
 
    function getVisible() {
      if (currentFilter === "upcoming") return appointments.filter(isUpcoming);
      if (currentFilter === "past")     return appointments.filter(a => !isUpcoming(a));
      return appointments;
    }
 
    // Actions column: buttons for upcoming visits, "Archived" text for past ones
    function actionsHTML(a) {
      if (isUpcoming(a)) {
        return `
          <div class="actions">
            <button class="btn-outline" data-action="reschedule" data-id="${a.id}">Reschedule</button>
            <button class="btn-link" data-action="cancel" data-id="${a.id}">Cancel</button>
          </div>`;
      }
      return `<span class="archived">Archived</span>`;
    }
 
    function rowHTML(a) {
      return `
        <tr>
          <td>
            <div class="doctor">
              <div class="avatar" aria-hidden="true">${a.initials}</div>
              <div>
                <div class="name">${a.doctor}</div>
                <div class="sub">${a.specialty}</div>
              </div>
            </div>
          </td>
          <td>
            <div class="visit">${a.visit}</div>
            <div class="sub">${a.code} · ${a.mode}</div>
          </td>
          <td>
            <div class="date">${a.date}</div>
            <div class="sub">${a.time}</div>
          </td>
          <td><span class="pill ${a.status}">${capitalize(a.status)}</span></td>
          <td>${actionsHTML(a)}</td>
        </tr>`;
    }
 
    // ---------- 3. Render ----------
    function render() {
      const visible = getVisible();
      const tbody = document.getElementById("rows");
 
      tbody.innerHTML = visible.length
        ? visible.map(rowHTML).join("")
        : `<tr><td colspan="5" class="empty">No appointments in this view.</td></tr>`;
 
      document.getElementById("count-all").textContent = appointments.length;
      document.getElementById("count-upcoming").textContent = appointments.filter(isUpcoming).length;
      document.getElementById("count-past").textContent = appointments.filter(a => !isUpcoming(a)).length;
 
      document.getElementById("showing").textContent =
        `Showing ${visible.length} appointment${visible.length === 1 ? "" : "s"}`;
    }
 
    // ---------- 4. Events ----------
    // Tabs: change the filter, update aria-selected, redraw
    document.querySelectorAll(".tab").forEach(tab => {
      tab.addEventListener("click", () => {
        currentFilter = tab.dataset.filter;
        document.querySelectorAll(".tab").forEach(t =>
          t.setAttribute("aria-selected", t === tab ? "true" : "false"));
        render();
      });
    });
 
    // Buttons inside the table: one listener on <tbody> (event delegation),
    // so it still works after rows are redrawn.
    document.getElementById("rows").addEventListener("click", event => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
 
      const id = Number(button.dataset.id);
      const appointment = appointments.find(a => a.id === id);
 
      if (button.dataset.action === "cancel") {
        if (confirm(`Cancel your visit with ${appointment.doctor} on ${appointment.date}?`)) {
          appointment.status = "cancelled";   // later: PATCH /appointments/:id/cancel
          render();
        }
      }
 
      if (button.dataset.action === "reschedule") {
        alert("Reschedule: open your date and time picker here.");
      }
    });
 
    render();