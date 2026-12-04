/* login.js — behaviour of the log in / sign up page */
(() => {
  // Already logged in? Go straight to the dashboard.
  if (Auth.currentUser()) { window.location.replace("dashboard.html"); return; }

  const $ = (id) => document.getElementById(id);
  const loginForm = $("loginForm");
  const signupForm = $("signupForm");
  let selectedRole = null;

  /* ---------- tabs ---------- */
  function showTab(name) {
    document.querySelectorAll(".tab").forEach((t) => {
      const on = t.dataset.tab === name;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on);
    });
    loginForm.classList.toggle("hidden", name !== "login");
    signupForm.classList.toggle("hidden", name !== "signup");
    $("loginError").textContent = "";
    $("signupError").textContent = "";
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  document.querySelectorAll("[data-goto]").forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); showTab(a.dataset.goto); }));
  if (location.hash === "#signup") showTab("signup");

  /* ---------- show / hide password ---------- */
  document.querySelectorAll(".pw-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = btn.previousElementSibling;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  /* ---------- role cards ----------
     One function builds the 4 role cards. We use it twice:
     on the sign-up form and in the demo-account chooser. */
  function buildRoleCards(grid, infoBox, groupName, onPick) {
    Object.entries(Auth.ROLES).forEach(([key, r]) => {
      const card = document.createElement("label");
      card.className = "role-card";
      card.innerHTML = `
        <input type="radio" name="${groupName}" value="${key}" />
        <svg viewBox="0 0 24 24" aria-hidden="true">${Auth.ROLE_ICONS[key]}</svg>
        <span class="role-name">${r.label}</span>
        <span class="role-desc">${r.desc}</span>`;
      card.querySelector("input").addEventListener("change", () => {
        grid.querySelectorAll(".role-card").forEach((c) =>
          c.classList.toggle("selected", c.querySelector("input").value === key));
        infoBox.innerHTML = `<b>As a ${r.label} you can:</b><ul>${r.can.map((c) => `<li>${c}</li>`).join("")}</ul>`;
        infoBox.classList.add("show");
        onPick(key);
      });
      grid.appendChild(card);
    });
  }
  buildRoleCards($("roleGrid"), $("roleInfo"), "role", (key) => { selectedRole = key; });

  /* ---------- password strength ---------- */
  function strength(pw) {
    let s = 0;
    if (pw.length >= 8) s++;
    if (pw.length >= 12) s++;
    if (/[a-z]/i.test(pw) && /\d/.test(pw)) s++;
    if (/[^a-z0-9]/i.test(pw)) s++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
    return Math.min(s, 4);
  }
  $("suPassword").addEventListener("input", (e) => {
    const s = strength(e.target.value);
    const labels = ["Too weak", "Weak", "Okay", "Good", "Strong"];
    const colors = ["#d23b3b", "#d23b3b", "#d98b00", "#14935a", "#14935a"];
    $("strengthBar").style.width = (e.target.value ? (s + 1) * 20 : 0) + "%";
    $("strengthBar").style.background = colors[s];
    $("strengthText").textContent = e.target.value ? labels[s] : "Use 8+ characters with a letter and a number.";
  });

  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  function setBusy(form, busy) {
    const b = form.querySelector('button[type="submit"]');
    b.disabled = busy;
    b.dataset.label = b.dataset.label || b.textContent;
    b.textContent = busy ? "Please wait…" : b.dataset.label;
  }

  /* ---------- log in ---------- */
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("loginError");
    const email = $("loginEmail").value, pw = $("loginPassword").value;
    if (!emailOk(email)) return (err.textContent = "Enter a valid email address.");
    if (!pw) return (err.textContent = "Enter your password.");
    setBusy(loginForm, true);
    try {
      await Auth.logIn(email, pw, $("remember").checked);
      window.location.href = "dashboard.html";
    } catch (ex) {
      err.textContent = ex.message;
      if (ex.message.startsWith("No account")) $("suEmail").value = email.trim();
    } finally { setBusy(loginForm, false); }
  });

  /* ---------- demo account: pick a role first ---------- */
  let demoRole = null;
  buildRoleCards($("demoRoleGrid"), $("demoRoleInfo"), "demoRole", (key) => {
    demoRole = key;
    $("demoGo").disabled = false;
    $("demoGo").textContent = "Enter demo as " + Auth.ROLES[key].label;
  });
  $("demoBtn").addEventListener("click", () => {
    const panel = $("demoPanel");
    const open = panel.classList.toggle("hidden") === false;
    $("demoBtn").setAttribute("aria-expanded", open);
    if (open) panel.querySelector("input").focus();
  });
  $("demoGo").addEventListener("click", async () => {
    if (!demoRole) return;
    $("demoGo").disabled = true;
    await Auth.demoLogin(demoRole);
    window.location.href = "dashboard.html";
  });

  /* ---------- sign up ---------- */
  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("signupError");
    const name = $("suName").value.trim();
    const email = $("suEmail").value;
    const pw = $("suPassword").value, pw2 = $("suConfirm").value;

    if (name.length < 2) return (err.textContent = "Enter your full name.");
    if (!emailOk(email)) return (err.textContent = "Enter a valid email address.");
    if (!selectedRole) return (err.textContent = "Choose your role.");
    if (pw.length < 8 || !/[a-z]/i.test(pw) || !/\d/.test(pw))
      return (err.textContent = "Password needs 8+ characters, including a letter and a number.");
    if (pw !== pw2) return (err.textContent = "Passwords do not match.");

    setBusy(signupForm, true);
    try {
      await Auth.signUp({ name, email, institution: $("suInst").value, role: selectedRole, password: pw });
      await Auth.logIn(email, pw, false);
      window.location.href = "dashboard.html";
    } catch (ex) {
      err.textContent = ex.message;
    } finally { setBusy(signupForm, false); }
  });
})();
