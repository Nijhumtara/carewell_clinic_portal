// ---------- 1. Data ----------
    // Filled from GET /appointments/mine (needs api.js loaded first)
    const me = requireLogin("patient");
    let appointments = [];
    let currentFilter = "all";

    // Database status -> the names this page uses for badges and CSS classes
    const STATUS = { scheduled: "confirmed", attended: "completed", cancelled: "cancelled", no_show: "no_show" };

    // Turns one API appointment into one table row
    function toRow(a) {
      return {
        id: a._id,
        doctorId: a.doctor?._id,
        initials: a.doctor?.initials || "",
        doctor: a.doctor?.name || "Doctor",
        specialty: a.doctor?.specialty || "",
        visit: a.visitType,
        code: a.code,
        mode: "In person",
        date: a.display.date,
        time: `${a.display.range} (${a.display.zone})`,
        status: STATUS[a.status],
        startsAt: a.appointmentAt,
        canChange: a.canChange, // the server applies the 24-hour rule
      };
    }

    async function load() {
      try {
        const data = await api("/appointments/mine");
        appointments = data.appointments.map(toRow);
      } catch (err) {
        document.getElementById("rows").innerHTML =
          `<tr><td colspan="5" class="empty">${esc(err.message)}</td></tr>`;
        return;
      }
      render();
    }

    // ---------- 2. Helpers ----------
    // Upcoming = still booked and not yet started
    function isUpcoming(a) { return a.status === "confirmed" && new Date(a.startsAt) > new Date(); }

    // Patients can only reschedule or cancel more than 24 hours before the visit
    function canChange(a) { return a.canChange; }

    // Status from the data -> text on the badge
    const statusLabels = {
      confirmed: "Confirmed",
      completed: "Completed",
      cancelled: "Cancelled",
      no_show: "No-show"
    };
 
    function getVisible() {
      if (currentFilter === "upcoming") return appointments.filter(isUpcoming);
      if (currentFilter === "past")     return appointments.filter(a => !isUpcoming(a));
      return appointments;
    }
 
    // Actions column: buttons for upcoming visits, "Archived" text for past ones
    function actionsHTML(a) {
      if (isUpcoming(a) && !canChange(a)) {
        // Inside 24 hours: no buttons, point to the phone line instead
        return `<span class="locked">Less than 24 hours away<br />Call (212) 555-0140 to change</span>`;
      }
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
                <div class="name">${esc(a.doctor)}</div>
                <div class="sub">${esc(a.specialty)}</div>
              </div>
            </div>
          </td>
          <td>
            <div class="visit">${esc(a.visit)}</div>
            <div class="sub">${a.code} · ${a.mode}</div>
          </td>
          <td>
            <div class="date">${a.date}</div>
            <div class="sub">${a.time}</div>
          </td>
          <td><span class="pill ${a.status.replace("_", "-")}">${statusLabels[a.status]}</span></td>
          <td>${actionsHTML(a)}</td>
        </tr>`;
    }
 
    // ---------- 3. Render ----------
    function render() {
      const visible = getVisible();
      const tbody = document.getElementById("rows");
 
      // Empty states: no appointments at all, or none in the chosen tab
      tbody.innerHTML = visible.length
        ? visible.map(rowHTML).join("")
        : appointments.length === 0
          ? `<tr><td colspan="5" class="empty">No appointments yet. <a href="index.html">Book your first visit</a></td></tr>`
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
    document.getElementById("rows").addEventListener("click", async event => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
 
      const appointment = appointments.find(a => a.id === button.dataset.id);
      if (!appointment) return;

      if (button.dataset.action === "cancel") {
        if (!confirm(`Cancel your visit with ${appointment.doctor} on ${appointment.date}?`)) return;
        button.disabled = true;
        try {
          const data = await api(`/appointments/${appointment.id}/cancel`, { method: "PATCH" });
          Object.assign(appointment, toRow(data.appointment));
          render();
        } catch (err) {
          alert(err.message);   // e.g. "Less than 24 hours away..."
          button.disabled = false;
        }
      }

      if (button.dataset.action === "reschedule") {
        // Reuse the booking page with the same doctor already selected
        const query = new URLSearchParams({ reschedule: appointment.id, code: appointment.code, doctor: appointment.doctorId });
        window.location.href = `index.html?${query}`;
      }
    });
 
    if (me) load();
