/* =========================================================
   auth.js — accounts, roles and sessions
   PROTOTYPE ONLY: accounts are stored in this browser's
   localStorage. For a real deployment, move sign-up / login
   to a backend (e.g. FastAPI + a database) — see README.md.
   ========================================================= */
const Auth = (() => {
  const USERS_KEY = "paradox_users";
  const SESSION_KEY = "paradox_session";
  const SESSION_DAYS = 7;

  /* Roles shown on the sign-up form and used on the dashboard */
  const ROLES = {
    neuroscientist: {
      label: "Neuroscientist",
      desc: "Studies how organoid neurons grow and recover.",
      can: ["Measure every neuron", "Explore the 3D model", "Fix wrong calls by clicking a cell"],
      focus: ["Check how many neurons are healthy", "Look at the damage in 3D", "Correct any neuron the software got wrong"],
      star: "analyze",
    },
    drug_discovery: {
      label: "Drug Scientist",
      desc: "Tests drugs to see which one helps the organoid recover.",
      can: ["Compare many drugs at once", "See shape + activity scores", "Find the winning drug"],
      focus: ["Analyse the untreated organoid first", "Add each drug with its picture and MEA numbers", "Pick the drug that heals best"],
      star: "drugs",
    },
    toxicologist: {
      label: "Toxicologist",
      desc: "Checks that drugs do not harm brain cells.",
      can: ["Safety alerts for harmful drugs", "Track damage after exposure", "Compare doses"],
      focus: ["Watch the Safety column in the Drug Lab", "Red alerts mean a drug made things worse", "Check damage levels before and after"],
      star: "drugs",
    },
    student: {
      label: "Student / Small Lab",
      desc: "Learning organoid analysis step by step.",
      can: ["Simple explanations everywhere", "Sample images to practise", "A glossary of every word"],
      focus: ["Explain mode is ON: blue notes explain each result", "Start with a sample image", "Open Learn to read what each word means"],
      star: "learn",
    },
  };

  /* small pictures for each role (used on the sign-up page and the dashboard menu) */
  const ROLE_ICONS = {
    neuroscientist: '<path d="M12 3a5 5 0 0 0-5 5c-2 .5-3 2-3 4s1.3 3.4 3 3.8V19a2 2 0 0 0 2 2h1v-5M12 3a5 5 0 0 1 5 5c2 .5 3 2 3 4s-1.3 3.4-3 3.8V19a2 2 0 0 1-2 2h-1v-5M12 3v18"/>',
    drug_discovery: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7 15h10"/>',
    toxicologist: '<path d="M12 3 2.5 20h19L12 3zM12 10v4M12 17.2v.3"/>',
    student: '<path d="M2 9l10-5 10 5-10 5L2 9zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 9v6"/>',
  };

  /* ---------- storage helpers ---------- */
  // which = "local" (stays after closing the browser) or "session" (this tab only).
  // Every access is inside try/catch: some browsers and embedded viewers block storage.
  const box = (which) => (which === "session" ? sessionStorage : localStorage);
  function read(key, which = "local") {
    try { return JSON.parse(box(which).getItem(key)); } catch { return null; }
  }
  function write(key, value, which = "local") {
    try { box(which).setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
  function remove(key) {
    try { localStorage.removeItem(key); } catch {}
    try { sessionStorage.removeItem(key); } catch {}
  }
  const users = () => read(USERS_KEY) || [];
  const saveUsers = (list) => write(USERS_KEY, list);

  /* ---------- password hashing (salted SHA-256) ---------- */
  function randomHex(bytes = 16) {
    const a = new Uint8Array(bytes);
    crypto.getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function hashPassword(password, salt) {
    const data = new TextEncoder().encode(salt + ":" + password);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", data);
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    // Fallback for browsers that block crypto.subtle on file:// (weaker, prototype only)
    let h = 0x811c9dc5;
    for (const b of data) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return "fnv" + h.toString(16);
  }

  const normEmail = (e) => String(e || "").trim().toLowerCase();
  const findUser = (email) => users().find((u) => u.email === normEmail(email));

  /* ---------- public API ---------- */
  async function signUp({ name, email, institution, role, password }) {
    email = normEmail(email);
    if (findUser(email)) throw new Error("An account with this email already exists. Log in instead.");
    if (!ROLES[role]) throw new Error("Choose a role.");
    const salt = randomHex();
    const user = {
      id: "u_" + randomHex(6),
      name: name.trim(),
      email,
      institution: (institution || "").trim(),
      role,
      salt,
      passHash: await hashPassword(password, salt),
      createdAt: new Date().toISOString(),
    };
    saveUsers([...users(), user]);
    return user;
  }

  async function logIn(email, password, remember = false) {
    const user = findUser(email);
    if (!user) throw new Error("No account found for this email. Sign up first.");
    const hash = await hashPassword(password, user.salt);
    if (hash !== user.passHash) throw new Error("Incorrect password. Try again.");
    startSession(user, remember);
    return user;
  }

  function startSession(user, remember) {
    const session = { userId: user.id, expires: Date.now() + SESSION_DAYS * 864e5 };
    remove(SESSION_KEY);
    write(SESSION_KEY, session, remember ? "local" : "session");
  }

  function currentUser() {
    let s = null;
    s = read(SESSION_KEY, "session") || read(SESSION_KEY, "local");
    if (!s || s.expires < Date.now()) return null;
    return users().find((u) => u.id === s.userId) || null;
  }

  function requireUser() {
    const u = currentUser();
    if (!u) window.location.replace("index.html");
    return u;
  }

  function logOut() {
    remove(SESSION_KEY);
    window.location.replace("index.html");
  }

  /* change the role of the person who is logged in */
  function setRole(role) {
    if (!ROLES[role]) throw new Error("Unknown role.");
    const me = currentUser();
    if (!me) throw new Error("Not logged in.");
    const list = users().map((u) => (u.id === me.id ? { ...u, role } : u));
    saveUsers(list);
    return list.find((u) => u.id === me.id);
  }

  /* A ready-made account so judges can try the site. The role is chosen on the login page. */
  async function demoLogin(role = "neuroscientist") {
    if (!ROLES[role]) role = "neuroscientist";
    const email = "demo@paradox.lab";
    let user = findUser(email);
    if (!user) {
      user = await signUp({
        name: "Demo Researcher", email, institution: "Siksha 'O' Anusandhan",
        role, password: "Demo@1234",
      });
    }
    // save the chosen role on the demo account
    const list = users().map((u) => (u.id === user.id ? { ...u, role } : u));
    saveUsers(list);
    user = list.find((u) => u.id === user.id);
    startSession(user, false);
    return user;
  }

  return { ROLES, ROLE_ICONS, signUp, logIn, logOut, currentUser, requireUser, demoLogin, setRole, findUser };
})();
