// Shared by register.html and login.html

// ---------- 1. Show / hide password (the eye button) ----------
document.querySelectorAll(".toggle-password").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = btn.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.querySelector("i").className = show ? "fa-regular fa-eye" : "fa-regular fa-eye-slash";
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
});

// ---------- 2. Register: phone + date of birth only for patients ----------
const roleInputs = document.querySelectorAll('input[name="role"]');

function updateRoleFields() {
  const role = document.querySelector('input[name="role"]:checked').value;
  document.querySelectorAll(".patient-only").forEach((el) => {
    el.hidden = role !== "patient";
  });
}

if (roleInputs.length) {
  roleInputs.forEach((input) => input.addEventListener("change", updateRoleFields));
  updateRoleFields();
}

// ---------- 3. Login: message after the email verification link ----------
// The backend redirects to login.html?verified=1 (success) or ?verified=0 (expired link)
const loginMessage = document.getElementById("login-message");
if (loginMessage) {
  const verified = new URLSearchParams(window.location.search).get("verified");
  if (verified === "1") {
    loginMessage.textContent = "Your email is verified. You can log in now.";
    loginMessage.className = "message success";
    loginMessage.hidden = false;
  } else if (verified === "0") {
    loginMessage.textContent = "That verification link is invalid or has expired. Please register again.";
    loginMessage.className = "message error";
    loginMessage.hidden = false;
  }
}

// ---------- 4. Messages and field errors ----------
function showMessage(el, text, type = "error") {
  el.textContent = text;
  el.className = `message ${type}`;
  el.hidden = false;
}

// Server field names -> input ids on the register page
const FIELD_IDS = {
  firstName: "first-name", lastName: "last-name", email: "email", phone: "phone",
  dateOfBirth: "date-of-birth", password: "password", confirmPassword: "confirm-password",
};

function clearFieldErrors(form) {
  form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
  form.querySelectorAll(".error-text").forEach((el) => el.remove());
  form.querySelectorAll(".field .hint").forEach((el) => (el.hidden = false));
}

function showFieldErrors(fields) {
  Object.entries(fields).forEach(([name, text]) => {
    const input = document.getElementById(FIELD_IDS[name]);
    if (!input) return;
    input.classList.add("invalid");
    const field = input.closest(".field");
    // The red error replaces the grey hint
    const hint = field.querySelector(".hint");
    if (hint) hint.hidden = true;
    const p = document.createElement("p");
    p.className = "error-text";
    p.textContent = text;
    field.appendChild(p);
  });
}

function setBusy(form, busy) {
  form.querySelector('button[type="submit"]').disabled = busy;
}

// ---------- 5. Register -> POST /auth/register ----------
const registerForm = document.getElementById("register-form");
if (registerForm) {
  const message = document.getElementById("register-message");

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(registerForm);
    message.hidden = true;

    const value = (id) => document.getElementById(id).value.trim();
    const role = document.querySelector('input[name="role"]:checked').value;
    const body = {
      firstName: value("first-name"),
      lastName: value("last-name"),
      email: value("email"),
      password: document.getElementById("password").value,
      role,
      acceptTerms: document.getElementById("agreement").checked,
    };
    if (role === "patient") {
      if (value("phone")) body.phone = value("phone");
      if (value("date-of-birth")) body.dateOfBirth = value("date-of-birth");
    }

    // Checked here only: the server never sees the second password
    if (body.password !== document.getElementById("confirm-password").value) {
      showFieldErrors({ confirmPassword: "Passwords do not match" });
      return;
    }

    setBusy(registerForm, true);
    try {
      const data = await api("/auth/register", { method: "POST", body });
      if (data.requiresVerification) {
        // Staff: must click the link in their clinic email first
        registerForm.hidden = true;
        document.getElementById("check-email").hidden = false;
        return;
      }
      session.save(data.token, data.user, false);
      window.location.href = homeFor(data.role);
    } catch (err) {
      showFieldErrors(err.fields || {});
      const termsError = err.fields?.acceptTerms;
      showMessage(message, termsError || err.message);
    } finally {
      setBusy(registerForm, false);
    }
  });
}

// ---------- 6. Login -> POST /auth/login ----------
const loginForm = document.getElementById("login-form");
if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const rememberMe = document.getElementById("remember-me").checked;
    const body = {
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value,
      rememberMe,
    };
    if (!body.email || !body.password) {
      showMessage(loginMessage, "Enter your email and password.");
      return;
    }

    setBusy(loginForm, true);
    try {
      const data = await api("/auth/login", { method: "POST", body });
      session.save(data.token, data.user, rememberMe);
      window.location.href = homeFor(data.role); // staff -> dashboard, patient -> booking
    } catch (err) {
      showMessage(loginMessage, err.message);
    } finally {
      setBusy(loginForm, false);
    }
  });
}
