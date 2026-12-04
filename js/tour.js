/* =========================================================
   tour.js — "Play guided demo"
   Runs the whole project by itself, with a caption for each
   step. Great for presenting: press it and talk along.
   ========================================================= */
(() => {
  if (!window.App) return;
  let running = false, stopped = false;

  // wait that can be cancelled by the Stop button
  const wait = (ms) => new Promise((resolve) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (stopped || Date.now() - start >= ms) { clearInterval(timer); resolve(); }
    }, 50);
  });
  const $ = (id) => document.getElementById(id);
  function spotlight(el) {
    document.querySelectorAll(".spot").forEach((x) => x.classList.remove("spot"));
    if (!el) return;
    el.classList.add("spot");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const STEPS = [
    { text: "Hi! This is our Organoid Recovery Analyzer. Let's check a mini-brain together.",
      run: async () => { App.showView("welcome"); await wait(3500); } },
    { text: "Step 1: we pick a microscope picture of an organoid with Alzheimer's-type damage.",
      run: async () => { App.showView("analyze"); App.loadSample("alzheimers"); await wait(400); spotlight($("uploadPanel")); await wait(3200); } },
    { text: "The software reads the picture, finds every neuron and checks each one for damage.",
      run: async () => { await App.runAnalysis(); await wait(1200); } },
    { text: "Health score and counts: green means healthy neurons, red means damaged ones.",
      run: async () => { spotlight($("scoreRow")); await wait(4000); } },
    { text: "Here is the organoid in 3D. You can drag it to turn it and scroll to zoom.",
      run: async () => { App.setMode("3d"); spotlight($("viewerPanel")); await wait(4500); } },
    { text: "Now we visit each part of the mini-brain: neurons, damage, rosettes, ventricles and the MEA chip.",
      run: async () => { App.startPartTour(); await wait(14000); App.stopTour(); } },
    { text: "The 2D view shows the real cells we measured. Clicking a cell fixes a wrong call.",
      run: async () => { App.setMode("2d"); spotlight($("viewerPanel")); await wait(4500); } },
    { text: "The disease guess, with the reasons behind it, in plain words.",
      run: async () => { spotlight($("guessBox").closest(".panel")); await wait(4500); } },
    { text: "Step 2: the Drug Lab. We load 4 test drugs with pictures and 6 brain-activity (MEA) numbers.",
      run: async () => { App.showView("drugs"); await wait(600); await App.loadDemoPanel(); spotlight($("drugList")); await wait(3500); } },
    { text: "Every treated organoid is compared with the untreated one: its shape AND its activity.",
      run: async () => { await App.compareDrugs(); await wait(1500); spotlight($("drugChart").closest(".panel")); await wait(4000); } },
    { text: "Compound A wins: both shape and activity recovered. Compound D is flagged as harmful.",
      run: async () => { spotlight($("winner")); await wait(4500); } },
    { text: "Watch the winning drug heal the organoid in 3D: red neurons turn green and signals speed up.",
      run: async () => { App.seeBestIn3d(); await wait(900); spotlight($("viewerPanel")); await wait(6000); } },
    { text: "Everything ends in one report you can print. Thanks for watching!",
      run: async () => { App.showView("report"); await wait(4500); } },
  ];

  function bar() {
    let el = document.querySelector(".demo-bar");
    if (!el) {
      el = document.createElement("div");
      el.className = "demo-bar";
      el.setAttribute("role", "status");
      el.innerHTML = `<span class="step-n"></span><p></p><button class="btn btn-small" type="button">Stop</button><span class="bar"></span>`;
      el.querySelector("button").addEventListener("click", stop);
      document.body.appendChild(el);
    }
    return el;
  }
  function stop() {
    stopped = true;
    App.stopTour();
    spotlight(null);
    const el = document.querySelector(".demo-bar");
    if (el) el.remove();
  }

  async function play() {
    if (running) return;
    running = true; stopped = false;
    const el = bar();
    for (let i = 0; i < STEPS.length && !stopped; i++) {
      el.querySelector(".step-n").textContent = `${i + 1} / ${STEPS.length}`;
      el.querySelector("p").textContent = STEPS[i].text;
      el.querySelector(".bar").style.width = ((i + 1) / STEPS.length) * 100 + "%";
      await STEPS[i].run();
    }
    running = false;
    if (!stopped) setTimeout(stop, 600);
  }

  document.getElementById("demoBtn").addEventListener("click", play);
  document.getElementById("demoBtn2").addEventListener("click", play);
})();
