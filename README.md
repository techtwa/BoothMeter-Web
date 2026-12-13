# BoothMeter™ Web (PWA)

Cross-platform live sound dB SPL meter, 4-lamp Stoplight, RTA Spectrum Analyzer, Reference Chart, and persistent per-mic calibration built with pure Web Audio API & Canvas (zero external dependencies).

## Features
- **Works across browsers & OSes:** iPhone/iPad Safari, Android Chrome, Windows/Mac Chrome, Edge, and Firefox (installable as a full-screen PWA).
- **4 Tabs:** `REF Chart` (non-scrolling 22-row scaled chart), `dB Meter`, `RTA` (`1/1`, `1/3`, `1/6`, `FFT`), and `Calibrate` + **About BoothMeter™**.
- **Meter & Stoplight:** `40–120 dB` default scale, Speaking Blue (`65–75 dB`) & dynamic Target (`targetDb - 5 .. targetDb`) boxes, 4-lamp Stoplight (`Red / Amber / Blue / Green`), Screen Wake Lock keep-awake.
- **DSP:** Dynamic `A / B / C / Z` IEC 61672-1 weighting, `2048–16384` FFT, 5 windows (`Hann`, `Hamming`, `Blackman-H`, `Flat-Top`, `Rect`), Peak Hold, interactive tap/drag frequency cursor, `AudioWorklet` with `ScriptProcessor` fallback.

## Local Preview (Windows / macOS / Linux)
Browsers require either `http://localhost` or `https://` for microphone access:
```powershell
python -m http.server 8421
```
Then open `http://localhost:8421/` (or `http://localhost:8421/tests/test.html` for unit tests).

## Private Hosting on Cloudflare Pages ($0 + Server-Side Protection)
- **GitHub Repository:** Kept `Private` (`techtwa/BoothMeter-Web`).
- **Cloudflare Pages Edge Protection (`functions/_middleware.js`):**
  1. If **Cloudflare Zero Trust Access** is enabled on the Pages app, Cloudflare enforces email one-time codes at the edge (`Cf-Access-Jwt-Assertion`).
  2. Otherwise, add an encrypted secret named `ACCESS_CODE` in Cloudflare Pages **Settings → Variables and Secrets**—no HTML, CSS, or DSP/app JavaScript is ever returned by Cloudflare's servers until the visitor submits the matching code and receives an `HttpOnly` HMAC cookie.

## License & Trademark
Code and documentation are licensed under **Creative Commons Attribution 4.0 International (`CC BY 4.0`)** — see [LICENSE](./LICENSE). **BoothMeter™** branding and the Iteration B icon belong to the project creator.
