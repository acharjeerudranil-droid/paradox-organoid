# PARADOX · Organoid Recovery Analyzer (version 2)

Team PARADOX · TechXpress Hackathon · Siksha 'O' Anusandhan
Problem statement: *Structural vs. functional recovery in brain organoids*

## How to open it

- **Easiest:** double-click `index.html`.
- **With Python:** open a terminal in this folder and type `python python/run_website.py`. The site opens at http://localhost:8000.
- **Online:** drag this whole folder onto app.netlify.com/drop. Sign up first so the site stays online.

**Demo for judges:**
1. Click **Log in**, then **Try the demo account**. Pick a role, then click **Enter demo**.
   You can switch roles any time by clicking your name at the top right.
2. Press **Play guided demo**. It runs the whole project by itself in about 70 seconds.

## Pages

| Page | What it does |
|---|---|
| `index.html` | Home page: 3D brain, 30-second animated video, how it works, our idea, roles, team |
| `login.html` | Log in / sign up with 4 roles |
| `dashboard.html` | Welcome · Analyze (2D + 3D) · Drug Lab · Report · History · Learn |

## Files

| File | Language | What it does |
|---|---|---|
| `css/style.css` | CSS | All colours, layout and CSS animations |
| `js/bg.js` | JavaScript | Moving network background |
| `js/viewer3d.js` | JavaScript | Our own 3D engine (rotate, zoom, glow, sparks) |
| `js/models3d.js` | JavaScript | Builds the 3D brain and the 3D organoid from the analysis numbers |
| `js/explainer.js` | JavaScript | The animated explainer "video" |
| `js/landing.js` | JavaScript | Home page logic |
| `js/auth.js`, `js/login.js` | JavaScript | Accounts, roles, sign up / log in |
| `js/imageAnalysis.js` | JavaScript | Finds and measures every neuron in the picture |
| `js/phenotype.js` | JavaScript | Disease guess (simple rules) |
| `js/drugs.js` | JavaScript | Drug scores: shape + 6 MEA activity numbers |
| `js/charts.js` | JavaScript | Bar charts |
| `js/glossary.js` | JavaScript | Word meanings for the Learn page |
| `js/dashboard.js` | JavaScript | All dashboard buttons and screens |
| `js/tour.js` | JavaScript | The "Play guided demo" button |
| `js/sampleImages.js` | JavaScript | Makes the sample organoid pictures |
| `python/run_website.py` | Python | Starts the website on your computer (built-in modules only) |
| `python/organoid_analysis.py` | Python | The same neuron analysis in Python (needs `pip install pillow numpy`) |
| `samples/*.png` | images | Sample pictures you can upload (baseline + 4 drugs) |

No external API, no library and no internet connection is needed.

## What is real and what is a demo

- **Real:** the neuron finding, counting and damage checks are measured from the picture's pixels. The Python script gives the same numbers.
- **Demo:** the disease guess uses rules we wrote, not a trained AI model.
- **Demo:** the sample pictures and "Compound A–D" are generated to show the workflow. They are not real lab results.
- **Built from the numbers:** the 3D model is made from the measured numbers. It is not a real 3D scan, which would need pictures at many depths.
- **Prototype only:** accounts are saved only in your browser.

See `How_The_Animations_Work.txt` for how every animation works.
