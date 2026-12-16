<div align="center">

<img src="og-image.png" alt="AV-StudyTracker" width="720" />

# AV-StudyTracker

**A Persian (RTL) study tracker PWA with a Pomodoro timer, Jalali calendar, weekly planner and on-device study analytics.**

[**Live Demo**](https://atousavahid.github.io/AV-StudyTracker/) · [GitHub](https://github.com/atousavahid)

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?style=flat-square&logo=pwa&logoColor=white)

</div>

## Overview

AV-StudyTracker helps students log, plan and analyze their study time. It needs no account, backend or third-party scripts, and all data stays on your device. The interface is in Persian (RTL).

## Features

### Study timer
- 25, 45, 60 and 90 minute presets, plus custom durations up to 600 minutes
- Pomodoro mode with automatic 5-minute breaks and a 15-minute break after every fourth round
- Timer state survives page reloads
- Sound, vibration and notification alerts

### Study log
- Quick entry from a single sentence in Persian or English, such as `Math 2 hours` or `Physics 45 min`
- Manual entries with editing, deletion and notes
- Logging for today or any of the last 60 days

### Statistics and reports
- Daily goal, progress, streak and best day
- Weekly report and per-subject totals
- Monthly heatmap on the Jalali (Persian) calendar
- Daily and weekly PDF export through the browser's print dialog

### Planning
- Weekly study plan with progress per item
- Exam countdown with review suggestions

### Smart coach
All analysis runs locally in the browser:
- Forecast for today using linear regression over the last 14 days
- Suggested daily goal based on the median of active days in the past week
- Review queue based on a simple forgetting-curve model
- Detection of your most productive time of day

## Privacy and backup

Data is stored in the browser's `localStorage` and is never sent anywhere. Clearing browser data deletes it, so use the backup button to export a JSON file you can restore later.

## Run locally

There is no build step and nothing to install beyond a static server (Python 3 in this example):

```bash
git clone https://github.com/atousavahid/AV-StudyTracker.git
cd AV-StudyTracker
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Deployment

The demo is served by GitHub Pages, and any static host works. PWA installation and offline support require HTTPS. After changing assets, bump the `?v=` query and the `CACHE` name in `sw.js`.

## Project structure

```text
AV-StudyTracker/
├── index.html             # Page markup and SEO metadata
├── style.css              # Responsive and print styles
├── app.js                 # Core logic, timer, reports and backup
├── analytics.js           # Local analytics and sentence parser
├── extras.js              # Weekly plan, exams, heatmap and Pomodoro
├── sw.js                  # Service worker
├── manifest.webmanifest   # PWA manifest
├── fonts/                 # Baloo Bhaijaan 2
├── icon.svg
├── icon-192.png
├── icon-512.png
└── og-image.png
```

## Author

**Atousa Vahid** · [@atousavahid](https://github.com/atousavahid)
