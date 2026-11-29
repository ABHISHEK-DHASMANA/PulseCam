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
| `emotion/` | 52 blendshapes → engineered features → 8-state rules + optional logistic regression | — |

---

## Facial Expression Recognition & Mood and Pulse

PulseCam estimates **eight visible facial-expression patterns** from the 52 MediaPipe FaceLandmarker blendshape scores: Happy, Sad, Angry, Surprised, Fear, Disgust, Contempt, and Neutral. It does not read or verify a person's internal feelings.

### Method

1. **Input:** `FaceLandmarker` runs with `outputFaceBlendshapes: true`. Every frame is converted to a typed 52-category blendshape map.
2. **Feature engineering:** `src/lib/emotion/features.ts` creates paired left/right averages and maxima, asymmetry values (smile, dimple, brow), and five-frame temporal means and changes for eight informative features.
3. **Personal normalization:** The calibration wizard uses the median of Neutral samples as the feature baseline and the 90th percentile of expression samples as each feature's peak. Live values are mapped to `[0, 1]` using the baseline-to-peak range.
4. **Rule classifier:** Eight weighted expression scores are calculated from visible muscle-action cues. Per-expression gains are adjustable. Neutral is selected only when all non-neutral rule scores are below 0.25.
5. **Learned classifier:** A browser-side multinomial logistic regression uses standardized engineered features, softmax, momentum gradient descent, class balancing, L2 regularization, noisy/scaled/mirrored augmentation, and a held-out validation split. No ML library or server is used.
6. **Mode selection:** Rule-based is the default before calibration. Once a trained calibration exists, Hybrid is the default; Rule-based, Learned, and Hybrid can be selected.
7. **Stability:** Probabilities use an EMA (`alpha = 0.3`). A challenger must lead by at least 0.1 for 400 ms before the displayed label changes.
8. **Mood and Pulse:** The timeline records the visible-expression label with BPM and RMSSD. Session summaries report time share and average BPM/RMSSD per expression; CSV exports include all eight states.

### Muscle-cue guide

| Expression | Main visible cues |
|---|---|
| Happy | Symmetric smile, raised cheeks, some eye squint |
| Sad | Frown, inner brows raised, lower-lip/chin action, downward gaze |
| Angry | Brows lowered, narrowed eyes, pressed lips, nose sneer; smile reduces the score |
| Surprised | Outer/inner brows raised, wide eyes, open jaw |
| Fear | Inner brows raised, very wide eyes, sideways mouth stretch, slight jaw opening |
| Disgust | Nose sneer, upper lip raised, brows lowered, mouth lower/upper action |
| Contempt | One-sided smile/dimple asymmetry (a smirk) |
| Neutral | Low activation across the other seven expression scores |

### Guided calibration

1. Start the camera and open **Guided emotion calibration** on the Measure page.
2. Follow the eight expression steps in order (Neutral, Happy, Sad, Angry, Surprised, Fear, Disgust, Contempt).
3. For each expression, perform three repetitions. Each repetition has a 3-second countdown followed by a 3-second recording.
4. The live pose-strength meter shows the target rule score. Frames are retained only when the target score is above 0.35; the wizard prompts **Exaggerate more** when it is low.
5. Use **Retake this emotion** if needed. Adjust per-emotion gains, train the learned model, and inspect accuracy, per-class precision/recall, and the confusion matrix.
6. Use Export/Import profile to move the numeric calibration profile between browsers, or Reset to clear it.

Calibration profiles are kept in browser `localStorage`. They contain numeric blendshape samples and model parameters, not camera frames or video.

### Evaluation

The Vitest suite covers baseline/peak normalization, synthetic rule wins for all eight expressions (including Fear vs. Surprise and Contempt vs. Happy), logistic regression on a separable synthetic dataset, and hysteresis under noisy input. The wizard reports held-out validation accuracy, per-class precision/recall, and a confusion matrix for the user's calibration samples. These are calibration-set metrics, not a guarantee of real-world emotion accuracy.

### Limitations

**Facial expressions do not always match true feelings, and results depend on the individual.** Lighting, camera angle, facial hair, makeup, face shape, culture, voluntary posing, speech, and occlusion can change blendshape scores. Fear, Surprise, Sadness, and Disgust can overlap visually. This is an experimental expression-estimation feature, not a psychological assessment or medical tool.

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

---

## Offline AI Companion (laptop and supported mobile browsers)

PulseCam includes an optional local voice companion. It can accept typed messages or listen to a short microphone recording, reply using a local language model, and speak replies using a local voice model. The assistant is wired through [`@superactive/inbrowser-ai`](https://github.com/Superactive-AI/inbrowser-ai) (MIT), which provides browser-side Whisper speech recognition, Transformers.js text generation, and Kokoro speech synthesis.

### What runs locally

- **Conversation model:** Qwen2.5 0.5B Instruct (lighter option intended for phones) or Qwen2.5 1.5B Instruct (larger option for laptops with more memory).
- **Speech recognition:** Whisper Base, with English or Hindi recognition selected before model setup.
- **Spoken replies:** Kokoro-82M. The included Kokoro voice pack currently speaks English; Hindi recognition is available, but Hindi text replies should be used with spoken replies switched off.
- **Turn-taking:** The user taps the microphone to start and taps Stop & Send when finished. Microphone audio is transcribed on the device.

### First-time setup and offline use

1. Open PulseCam over HTTPS in a browser that provides WebGPU and microphone access.
2. Expand **Talk to PulseCam** and choose the lighter or larger Qwen model and recognition language.
3. Press **Prepare offline AI** while connected to the internet. The model weights are downloaded from their public model repositories and cached in this browser profile. Depending on model choice, the initial download is roughly 1.0–1.3 GB (lighter pack) or 1.7–2.1 GB (larger pack); actual totals can vary with model revisions and browser caching.
4. Once setup succeeds, the models run locally. The PWA app shell is cached by the service worker, and the model files are cached separately by the inference engines. On later launches, the app can work offline while the browser retains those caches.
5. Install PulseCam from the browser's **Install app** / **Add to Home Screen** command to use it like an app on supported laptops and phones.

No cloud chat, hosted inference endpoint, or browser Web Speech fallback is used. If WebGPU is unavailable, the assistant displays an explanatory message and does not send messages to a server. Some mobile browsers or devices may not have enough GPU memory or storage for the selected model; the lighter option is the recommended starting point on phones. Browsers may also evict cached files under storage pressure, so offline persistence cannot be guaranteed on every device.

### Privacy and limitations

Microphone recordings are processed in the browser and discarded after transcription. Chat history remains in component memory and is not uploaded. The assistant receives only the current displayed PulseCam estimates when the user sends a message. Camera-derived pulse/HRV values are approximate and are not medical measurements; facial expressions do not prove someone's internal emotional state. The assistant is not a medical diagnostic service. Kokoro's bundled voice is English-only; Whisper can transcribe English or Hindi.
