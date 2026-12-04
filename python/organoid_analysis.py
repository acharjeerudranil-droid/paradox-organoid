"""
organoid_analysis.py — our neuron analysis, written in Python.

It does the SAME steps as the website (js/imageAnalysis.js):
    1. Load the microscope picture
    2. Find the organoid (the big bright ball)
    3. Find every neuron centre (small bright spots)
    4. Measure each neuron (size, brightness, stretch)
    5. Mark damaged neurons (broken, shrinking, swollen, odd shape)
    6. Print a report, save a picture with coloured circles and a CSV file

How to use:
    pip install pillow numpy
    python organoid_analysis.py ../samples/alzheimers_like.png

Made by Team PARADOX for the TechXpress Hackathon.
"""
import csv
import sys
from collections import deque

import numpy as np
from PIL import Image

MAX_SIDE = 900  # make big pictures smaller so it runs fast


# ---------------------------------------------------------------
# Small helper tools
# ---------------------------------------------------------------
def box_blur(img, r):
    """Average of a (2r+1) x (2r+1) square around each pixel (fast, using sums)."""
    pad = np.pad(img, r, mode="edge").astype(np.float64)
    s = pad.cumsum(0).cumsum(1)
    s = np.pad(s, ((1, 0), (1, 0)))
    k = 2 * r + 1
    total = s[k:, k:] - s[:-k, k:] - s[k:, :-k] + s[:-k, :-k]
    return total / (k * k)


def otsu(values):
    """Otsu's method: finds the best brightness to split 'dark' from 'bright'."""
    hist, _ = np.histogram(values, bins=256, range=(0, 256))
    total = values.size
    sum_all = np.dot(np.arange(256), hist)
    w_b = sum_b = 0.0
    best, threshold = 0.0, 128
    for t in range(256):
        w_b += hist[t]
        if w_b == 0:
            continue
        w_f = total - w_b
        if w_f == 0:
            break
        sum_b += t * hist[t]
        m_b, m_f = sum_b / w_b, (sum_all - sum_b) / w_f
        between = w_b * w_f * (m_b - m_f) ** 2
        if between > best:
            best, threshold = between, t
    return threshold


def label_blobs(mask):
    """Give every separate white blob its own number (flood fill)."""
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    count = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if labels[y0, x0]:
            continue
        count += 1
        labels[y0, x0] = count
        queue = deque([(y0, x0)])
        while queue:
            y, x = queue.popleft()
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not labels[ny, nx]:
                        labels[ny, nx] = count
                        queue.append((ny, nx))
    return labels, count


def fill_holes(mask):
    """Fill the holes inside the organoid: anything not reachable from the border is inside."""
    h, w = mask.shape
    outside = np.zeros_like(mask, dtype=bool)
    queue = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not mask[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not mask[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not mask[ny, nx] and not outside[ny, nx]:
                outside[ny, nx] = True
                queue.append((ny, nx))
    return ~outside


def open_mask(mask):
    """Remove single-pixel noise: shrink by 1 pixel, then grow back."""
    m = mask
    eroded = m.copy()
    eroded[1:-1, 1:-1] = m[1:-1, 1:-1] & m[:-2, 1:-1] & m[2:, 1:-1] & m[1:-1, :-2] & m[1:-1, 2:]
    grown = eroded.copy()
    grown[1:-1, 1:-1] = eroded[1:-1, 1:-1] | eroded[:-2, 1:-1] | eroded[2:, 1:-1] | eroded[1:-1, :-2] | eroded[1:-1, 2:]
    return grown


# ---------------------------------------------------------------
# The main analysis
# ---------------------------------------------------------------
def analyse(path, strictness=5):
    picture = Image.open(path).convert("RGB")
    scale = min(1.0, MAX_SIDE / max(picture.size))
    if scale < 1:
        picture = picture.resize((round(picture.width * scale), round(picture.height * scale)))
    rgb = np.asarray(picture).astype(np.float64)
    gray = rgb.max(axis=2)  # brightest colour channel works for any stain colour

    # bright border = brightfield picture → flip it so cells are bright
    border = np.concatenate([gray[0], gray[-1], gray[:, 0], gray[:, -1]])
    picture_type = "brightfield" if border.mean() > 120 else "fluorescence"
    if picture_type == "brightfield":
        gray = 255 - gray

    # 1. find the organoid: blur a lot, then split bright from dark
    big_blur = box_blur(box_blur(gray, 8), 8)
    organoid = big_blur > otsu(big_blur) * 0.75
    labels, count = label_blobs(organoid)
    if count:
        sizes = np.bincount(labels.ravel())
        sizes[0] = 0
        organoid = fill_holes(labels == sizes.argmax())
    area_fraction = organoid.mean()
    if area_fraction > 0.85 or area_fraction < 0.01:
        organoid[:] = True

    # 2. neurons: brighter than their surroundings AND brighter than the tissue
    smooth = box_blur(gray, 1)
    local = box_blur(smooth, 12)
    floor = max(25, otsu(smooth[organoid]) * 0.55)
    neurons_mask = organoid & (smooth > local + 10) & (smooth > floor)
    neurons_mask = open_mask(neurons_mask)
    labels, count = label_blobs(neurons_mask)

    # 3. measure every blob
    cells = []
    ys_all, xs_all = np.nonzero(labels)
    blob_of = labels[ys_all, xs_all]
    order = np.argsort(blob_of, kind="stable")          # group pixels blob by blob
    ys_all, xs_all, blob_of = ys_all[order], xs_all[order], blob_of[order]
    starts = np.searchsorted(blob_of, np.arange(1, count + 2))
    for i in range(1, count + 1):
        ys, xs = ys_all[starts[i - 1]:starts[i]], xs_all[starts[i - 1]:starts[i]]
        if len(ys) < 5:
            continue
        values = gray[ys, xs]
        peak = values.max()
        core = int((values >= peak * 0.5).sum())  # size not fooled by brightness
        cov = np.cov(np.vstack([xs, ys])) if len(xs) > 1 else np.eye(2)
        eig = np.sort(np.linalg.eigvalsh(cov))
        stretch = float(np.sqrt(eig[1] / max(eig[0], 0.05)))
        cells.append({"id": i, "x": xs.mean(), "y": ys.mean(), "area": len(ys), "size": core,
                      "peak": peak, "stretch": stretch, "ys": ys, "xs": xs})

    # 4. the "typical neuron" of this organoid
    sizes = np.sort([c["size"] for c in cells])
    half = sizes.sum() / 2
    typical_size = sizes[np.searchsorted(np.cumsum(sizes), half)]       # size-weighted middle value
    normal = [c["peak"] for c in cells if 0.5 * typical_size < c["size"] < 2 * typical_size]
    typical_bright = float(np.median(normal))

    # 5. decide healthy or damaged (same rules as the website)
    k = (strictness - 5) / 5
    small, large, max_stretch = 0.36 + 0.12 * k, 2.4 - 0.4 * k, 2.6 - 0.4 * k
    for c in cells:
        rel_size, rel_bright = c["size"] / typical_size, c["peak"] / typical_bright
        if rel_size < 0.24 and rel_bright > 1.15:
            c["call"] = "clump"
        elif rel_size > 4:
            c["call"] = "merged"
        elif rel_size < small:
            c["call"] = "shrinking" if rel_bright > 1.12 else "broken"
        elif rel_size > large:
            c["call"] = "swollen"
        elif c["stretch"] > max_stretch:
            c["call"] = "odd shape"
        else:
            c["call"] = "healthy"
    return picture, organoid, cells, picture_type


def report(path):
    picture, organoid, cells, picture_type = analyse(path)
    neurons = [c for c in cells if c["call"] not in ("clump", "merged")]
    damaged = [c for c in neurons if c["call"] != "healthy"]
    percent = 100 * len(damaged) / max(1, len(neurons))

    print("=" * 52)
    print(" PARADOX · Organoid analysis (Python version)")
    print("=" * 52)
    print(f" Picture       : {path} ({picture_type})")
    print(f" Neurons found : {len(neurons)}")
    print(f" Healthy       : {len(neurons) - len(damaged)}")
    print(f" Damaged       : {len(damaged)}  ({percent:.1f}%)")
    for kind in ("broken", "shrinking", "swollen", "odd shape"):
        n = sum(1 for c in neurons if c["call"] == kind)
        print(f"   - {kind:<10}: {n}")
    print(f" Protein-like clumps: {sum(1 for c in cells if c['call'] == 'clump')}")
    print(f" Health score  : {100 - percent:.0f} / 100")
    print("=" * 52)

    # save a picture with coloured outlines
    colours = {"healthy": (52, 211, 153), "broken": (251, 113, 133), "shrinking": (251, 146, 60),
               "swollen": (244, 114, 182), "odd shape": (250, 204, 21), "clump": (232, 121, 249),
               "merged": (148, 163, 184)}
    out = np.asarray(picture).copy()
    for c in cells:
        out[c["ys"], c["xs"]] = (0.5 * out[c["ys"], c["xs"]] + 0.5 * np.array(colours[c["call"]])).astype(np.uint8)
    Image.fromarray(out).save("analysis_result.png")

    with open("analysis_cells.csv", "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "x", "y", "area_px", "peak_brightness", "stretch", "result"])
        for c in cells:
            writer.writerow([c["id"], round(c["x"], 1), round(c["y"], 1), c["area"], int(c["peak"]), round(c["stretch"], 2), c["call"]])
    print(" Saved: analysis_result.png and analysis_cells.csv")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python organoid_analysis.py <picture.png>")
        sys.exit(1)
    report(sys.argv[1])
