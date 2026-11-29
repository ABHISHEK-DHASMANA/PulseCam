# PulseCam 🫀

> **Remote photoplethysmography (rPPG) heart rate, breathing rate, and HRV from your webcam — 100% in the browser. No video is uploaded.**

---

## What It Does

PulseCam measures three biometric signals from a normal webcam using **remote photoplethysmography (rPPG)**:

| Signal | Range | Method |
|--------|-------|--------|
| Heart Rate | 42–180 BPM | POS or Green-channel FFT |
| Breathing Rate | 6–30 br/min | Breathing-band FFT |
| HRV (RMSSD, SDNN) | ms | Inter-beat interval analysis |

All processing is done locally in TypeScript/WebAssembly. No video frames leave your device.

---

## How rPPG Works

1. **Blood changes skin colour.** Every heartbeat pushes oxygenated blood through capillaries under the skin. Haemoglobin absorbs green light strongly, so the skin flickers very slightly greener/redder with each beat.

2. **Camera captures it.** We sample average R, G, B pixel values from three skin ROIs (forehead and both cheeks) tracked by MediaPipe face landmarks. One sample per video frame (~30 fps).

3. **POS algorithm isolates the pulse.** The [Plane-Orthogonal-to-Skin (POS)](https://doi.org/10.1109/TBME.2016.2609282) algorithm (Wang et al. 2017) projects the RGB signal onto a plane orthogonal to the skin-tone direction, cancelling common-mode illumination and motion artefacts.

4. **Signal processing cleans it.** Resampling to a uniform 30 Hz grid → moving-average detrend → 4th-order Butterworth band-pass filter (0.7–4 Hz, zero-phase).

5. **FFT finds the heart frequency.** A Hann-windowed, zero-padded (2048-point) FFT of the last 10 s of signal. Parabolic interpolation gives sub-bin frequency accuracy. BPM = peak\_frequency × 60.

6. **HRV from inter-beat intervals.** R-peaks are detected in the filtered waveform. RMSSD and SDNN are computed from the validated inter-beat intervals.

---

## Algorithms Used

| Module | Algorithm | Reference |
|--------|-----------|-----------|
| `pos.ts` | POS (Plane-Orthogonal-to-Skin) | Wang et al. (2017), IEEE TBME |
| `green.ts` | Green-channel normalisation | Verkruysse et al. (2008), Optics Express |
| `butterworth.ts` | 4th-order Butterworth BP (cascaded biquad, bilinear transform) | Proakis & Manolakis |
| `fft.ts` | Radix-2 Cooley-Tukey FFT, Hann window, parabolic interpolation | Cooley & Tukey (1965) |
| `welch.ts` | Welch PSD estimate | Welch (1967) |
| `peaks.ts` | Local maxima with min-distance and prominence thresholds | — |
| `vitals.ts` | SNR-based Signal Quality Index → confidence & Stress Index | — |
| `emotion.ts` | MediaPipe blendshape action features → 5-emotion classifier | — |

---

## Facial Emotion Recognition & Mood and Pulse

PulseCam extracts 52 facial blendshape scores (`0` to `1`) per frame from MediaPipe's `FaceLandmarker` (`outputFaceBlendshapes: true`) with **no external ML model**:

1. **Feature Extraction** (`src/lib/emotion.ts`): Symmetric blendshapes are averaged into facial action features (`smile`, `frown`, `browDown`, `browUp`, `eyeWide`, `jawOpen`, `noseSneer`, `eyeSquint`, `mouthPress`).
2. **Scoring**: Weighted linear combinations score `Happy`, `Sad`, `Angry`, `Surprised`, and `Neutral` (clamped to `[0, 1]`).
3. **Temporal Smoothing**: Scores are smoothed with an exponential moving average (`alpha = 0.25`) and stabilized with a 1-second sliding majority vote to prevent label flickering.
4. **Per-User Neutral Calibration**: Click **Calibrate neutral face** and relax for 3 seconds. PulseCam averages your resting blendshapes and subtracts that baseline from subsequent frames to remove individual resting-expression bias.
5. **Estimated Stress Index**: Combines low RMSSD, elevated BPM relative to your session baseline, and facial tension (`browDown + mouthPress + jawClench`) into a `0–100` gauge (`Calm` / `Moderate` / `High`). Marked *estimated, not a medical measure*.
6. **Emotion Limitations**: Emotion detection reads **facial expressions**, which do not always match how you actually feel. Talking, chewing, extreme lighting, or partial face occlusion can shift blendshape scores. For education and research only.

### Key References

- **Wang, W., den Brinker, A.C., Stuijk, S., & de Haan, G.** (2017). Algorithmic principles of remote-PPG. *IEEE Transactions on Biomedical Engineering*, 64(7), 1479–1491.
- **Verkruysse, W., Svaasand, L.O., & Nelson, J.S.** (2008). Remote plethysmographic imaging using ambient light. *Optics Express*, 16(26), 21434–21445.
- **de Haan, G., & Jeanne, V.** (2013). Robust pulse rate from chrominance-based rPPG. *IEEE TBME*, 60(10), 2878–2886.

---

## Getting Started

### Prerequisites

- Node.js ≥ 18
- A webcam

### Install & Run

```bash
cd pulsecam
npm install
npm run dev
```

Then open **http://localhost:5173** in Chrome or Firefox.

> **Note:** The first run downloads the MediaPipe face landmark model (~30 MB) from Google's CDN. Subsequent runs use the browser cache.

### Build for Production

```bash
npm run build
npm run preview
```

---

## Running Tests

```bash
npm test
```

The tests are pure Node.js — no browser or camera needed. They verify:

- **FFT:** 1.2 Hz sine → 72 BPM peak within 1 BPM.
- **Butterworth:** in-band signals pass (< 3 dB attenuation); out-of-band signals are attenuated (> 20 dB).
- **Peak detection:** correct count in noisy sine; min-distance enforced.
- **POS:** synthetic RGB with 75 BPM pulse + motion → peak within 3 BPM.
- **End-to-end:** 30 s synthetic signal → correct BPM, breathing range, RMSSD range.

---

## Tips for Accurate Readings

| ✅ Do | ❌ Avoid |
|-------|---------|
| Use bright, even lighting on your face | Strong backlight (window behind you) |
| Face the light source | Chewing or talking during measurement |
| Stay as still as possible | Very bright direct sunlight |
| Fill ≥ 25% of frame with your face | Covering part of your face |
| Allow 10 s warmup before reading | Reading before the signal stabilises |
| Wear a consistent expression | Exaggerated expressions |

---

## Known Limitations

- **Motion sensitivity:** Even small head movements corrupt the signal. The algorithm flags motion with a warning, but it cannot fully compensate for large movements.
- **Skin tone:** POS is designed to be skin-tone-agnostic, but very dark or very light skin tones, or heavy make-up, can reduce SNR.
- **Lighting:** Flickering artificial lights (fluorescent tubes at 50/60 Hz) introduce noise. LED or daylight works best.
- **Webcam quality:** A higher-quality camera with less compression gives a better signal. Heavily compressed streams (e.g. some laptops) reduce accuracy.
- **HRV accuracy:** Webcam HRV is approximate and not suitable for medical use. ECG-based HRV is far more accurate.
- **Breathing rate:** Less reliable than heart rate due to smaller signal amplitude. Requires at least 20 seconds of data.

---

## Validating Against a Smartwatch

1. Start PulseCam and your smartwatch simultaneously.
2. Run the **60-Second Test** (click the button on the Measure page).
3. After the test, enter your smartwatch's reading in the **Compare** panel.
4. The error (absolute and percentage) is displayed and saved with the session.

Typical accuracy for rPPG: **±5–10 BPM** under ideal conditions (still, well-lit face).

---

## Privacy

- No video frames are uploaded. All processing is in-browser.
- Session data (BPM history, HRV) is stored only in your browser's `localStorage`.
- You can clear all data with the **Delete** buttons in the History tab.

---

## ⚕️ Disclaimer

**For education and research only. PulseCam is not a medical device and must not be used for medical diagnosis or treatment decisions. Always consult a qualified healthcare professional.**

---

## Project Structure

```
src/
  main.tsx, App.tsx, index.css
  components/
    MeasurePage.tsx       Main measurement page
    CameraView.tsx        Video + overlay canvas
    HeartAnimation.tsx    Pulsing heart SVG
    VitalsCards.tsx       Breathing, HRV, confidence cards
    PulseWaveform.tsx     Live scrolling waveform
    SpectrumChart.tsx     Frequency spectrum (Recharts)
    SessionSummary.tsx    Post-test results modal
    HistoryChart.tsx      Session history + trend
    HowItWorks.tsx        Visual explanation page
    CompareMode.tsx       Smartwatch comparison
    PrivacyBadge.tsx      On-device badge
    Disclaimer.tsx        Footer disclaimer
  lib/
    camera.ts             getUserMedia wrapper
    faceTracker.ts        MediaPipe FaceLandmarker
    roi.ts                Landmark-based ROI + quality checks
    demoSignal.ts         Synthetic demo signal
    storage.ts            localStorage session history
    signal/
      buffer.ts           Ring buffer
      resample.ts         Linear interpolation to 30 Hz
      detrend.ts          Moving-average detrend
      butterworth.ts      Butterworth BP filter (biquad)
      fft.ts              Radix-2 FFT + peak finding
      welch.ts            Welch PSD
      pos.ts              POS algorithm
      green.ts            Green-channel baseline
      peaks.ts            Peak detection + IBI
      vitals.ts           Full pipeline → BPM/BR/HRV/SQI
  hooks/
    useVitals.ts          Main pipeline React hook
  tests/
    fft.test.ts
    butterworth.test.ts
    peaks.test.ts
    pos.test.ts
    vitals.test.ts
```
