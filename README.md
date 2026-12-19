<p align="center">
  <img src="./assets/logo.png" alt="Attendance Master logo" width="96" height="96" />
</p>

<h1 align="center">Attendance Master</h1>

<p align="center">
  A fast, private, zero-dependency classroom attendance web app built with vanilla HTML, CSS, and JavaScript.
</p>

<p align="center">
  <a href="https://kratoshub.github.io/Attendance-Master/"><strong>Live Demo (GitHub Pages)</strong></a>
</p>

---

## Overview

**Attendance Master** helps one person mark classroom attendance in seconds: enter a class name and strength, tap the present student numbers, and copy a clean, sorted list ready to paste anywhere.

No backend, database, login, build step, or external service is required. Everything runs locally in the browser and works seamlessly from a GitHub Pages project URL.

## How It Works

1. **Enter Class Details** — Type the class name and class strength (`1` to `500` students). Inline validation prevents blank names, decimals, or out-of-range values.
2. **Mark Attendance** — Tap or click numbered buttons (`1` through class strength) to toggle each student between **Present** and **Absent**. Use **Select all** and **Clear all** for quick adjustments while watching the live present/absent counters.
3. **Review & Copy** — Click **Done** to view a summary with the class name, date and time recorded, total present count, and only the **present student numbers sorted in ascending order**. Click **Copy numbers** to copy them to your clipboard with instant confirmation feedback.
4. **Manage Saved Records** — Return to edit the current record, start a new one, or open **Saved records** to review, edit, or delete unexpired attendance lists from the last 24 hours.

## Features

- **Light & Dark Mode** — Header toggle adapts to your OS preference (`prefers-color-scheme`) by default and remembers your choice locally.
- **Fast, Touch-Friendly Grid** — Responsive numbered cards sized for mobile, tablet, and desktop.
- **Accessible & Keyboard-Friendly** — Semantic HTML, focus rings, screen-reader labels, ARIA live regions, and `prefers-reduced-motion` support.
- **Clipboard Fallback** — Uses the Clipboard API on HTTPS and falls back safely if unavailable.
- **Unsaved Change Guard** — Prompts for confirmation before discarding an in-progress attendance selection.
- **Zero-Present Handling** — Clearly warns when no students are marked present and disables the copy button.

## Local Storage & 24-Hour Expiration

- All attendance records are stored **only in `localStorage` in your current browser on your device**. Nothing is uploaded or synced across browsers or devices, and clearing browser storage will remove saved records.
- Each record expires **24 hours** after it is saved.
- Expiration is checked on page load and before displaying or opening saved records. Because this is a static website, it cannot run in the background to delete data at the exact 24-hour mark.
- If `localStorage` is blocked, full, or contains invalid data, the app explains the issue clearly and continues working for the current session.

## Project Structure

```text
Attendance-Master/
├── assets/
│   ├── favicon.png   # 64×64 cropped app favicon
│   └── logo.png      # 512×512 cropped app logo (transparent corners)
├── app.js            # Attendance workflow, validation, copy & localStorage logic
├── index.html        # Semantic HTML structure and theme initializer
├── styles.css        # Light/dark themes, responsive layout & accessible states
└── README.md         # Documentation and deployment guide
```

All asset paths are relative (`./assets/logo.png`, `./styles.css`, `./app.js`), so the site works cleanly on both custom domains and GitHub Pages project URLs.

## Running Locally

Open `index.html` directly in a modern browser, or serve the folder with any static server:

```bash
python -m http.server 8765
```

Then visit `http://127.0.0.1:8765/`.

## Publishing to GitHub Pages

1. Push the repository files to the `main` branch on GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose **`main`** and the **`/ (root)`** folder, then click **Save**.
5. Once deployed, open `https://kratoshub.github.io/Attendance-Master/`.
