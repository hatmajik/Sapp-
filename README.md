# Open Vocal Trainer

A free, open-source vocal training app that runs entirely on your phone. Find your range, test your tuning, watch your pitch live, and work through warm-ups and drills that fit your voice. There's no account, no subscription and no server. Your singing never leaves the device.

It's a web app you add to your iPhone's Home Screen. After the first visit it works offline, like any other app.

<p>
  <img src="docs/screenshots/today.png" width="200" alt="Today: daily plan, goal ring and streak">
  <img src="docs/screenshots/drill.png" width="200" alt="A drill: target notes and your pitch line">
  <img src="docs/screenshots/monitor.png" width="200" alt="Pitch monitor">
  <img src="docs/screenshots/train.png" width="200" alt="Drill library">
</p>

## What's in it

**Today.** A coach plans each session from your history, fitted to your daily goal (15 minutes by default). It starts with a warm-up, then picks your weakest drills and the ones you haven't done lately, and adds a range builder when your top and bottom notes are steady. It finishes with a sustain exercise and a cool-down, and asks for a range test every two weeks and a pitch test every week. It also shows plain-language notes from your recent singing, such as "High notes (E4 and up) averaged 22 cents flat this week".

**Train.** 21 drills in five groups:

- **Warm-ups:** glides, siren, cool-down glide, five-tone scale, descending five
- **Scales:** major scale, nine-tone scale, minor five-tone, chromatic steps
- **Arpeggios:** triad, octave arpeggio, minor arpeggio, arpeggio to the 10th, staccato arpeggio
- **Leaps and agility:** fifth leap, octave leap, scale in thirds, fast five-tone run
- **Ear training:** pitch matching, melodic memory, interval singing

Each drill walks up and back down through your range one key at a time and stays inside your range. Every drill has four levels:

- **Practice:** set the tempo, guide sound, metronome, direction, starting key and number of keys yourself
- **Easy:** the melody plays along with you
- **Medium:** you hear it first, then sing it back
- **Hard:** you get one starting note, then nothing plays

Two runs at 80% or more on one level unlock the next. Scoring checks every note for pitch (±35 cents by default, adjustable) and timing.

**Tools.**

- **Pitch monitor:** live note name, a sharp/flat needle, frequency, and a scrolling pitch line over a piano roll. It can play an optional drone.
- **Piano:** a keyboard for reference notes with your range marked. It can light up the key you're singing.
- **Vocal range test:** hold your lowest and highest notes to get your range and closest voice type.
- **Pitch accuracy test:** five short melodies give you a score, your average error, and whether you tend to sing flat or sharp.
- **Sustain training:** hold a note for 5 to 20 seconds and see your longest in-tune hold, drift, vibrato rate and width, and a volume line.
- **Recorder:** keeps takes on the phone. Each one gets a pitch-over-time view, a spectrogram, its range, the notes you sang most, intonation and vibrato. You can share any take as a WAV file.
- **My drills:** make your own drills by tapping notes, typing degrees (`1 3 5 8 5 3 1`) or note names (`C4 E4 G4`), or importing a MIDI file.

**Progress.** Charts of your range over time, pitch test scores and minutes practiced, plus best scores per drill and level, achievements and recent sessions. You can back up to a file and restore.

## Put it on your iPhone

The microphone only works on an `https://` address, so the app needs to be hosted somewhere once. GitHub Pages is free and keeps the code open source.

### From your iPhone only

1. In the Files app, tap `open-vocal-trainer.zip` to unzip it.
2. In Safari, sign in at [github.com](https://github.com) (a free account works). Create a new **public** repository, for example `vocal-trainer`.
3. In the repository, tap **Add file**, then **Upload files**, and choose every file in the top level of the unzipped folder. You can skip the `tests` and `docs` folders, because the app doesn't need them. Then tap **Commit changes**.
4. Open the repository's **Settings**, then **Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then branch `main` and folder `/ (root)`, and tap **Save**.
5. After a minute or two, open `https://YOUR-USERNAME.github.io/vocal-trainer/` in Safari.
6. Tap **Share**, then **Add to Home Screen**. Open the app from the Home Screen and allow the microphone when asked.

### From a computer

Drag the unzipped folder's contents into a new GitHub repository (or push it with git) and turn on Pages as in step 4. Any static host with https also works, such as Netlify or Cloudflare Pages. There's no build step: the files are the app.

### Updating to a new version

Upload the changed files the same way: **Add file**, then **Upload files**. A file with the same name replaces the old one. Commit, wait a minute or two, then open the app. It shows "A new version is ready". Tap **Reload**. If that message doesn't appear, close the app completely (swipe it away) and open it again.

### Trying it on a computer

Run `npm run serve` and open `http://localhost:8123` in Chrome, Edge, Firefox or Safari. `localhost` counts as secure, so the microphone works there. You need Node 18 or later. Your phone can't use the computer's localhost, so host it for the phone as above.

## Check it on your phone

The app is tested automatically in desktop Chrome with a simulated voice and microphone. These things can only be checked on a real iPhone:

1. **Microphone:** open **Tools**, then **Pitch monitor**, then **Start listening**, and sing. The note name should follow you. If you denied access, the app explains how to turn the microphone back on. If the microphone can't start for another reason, the panel shows a **Details** line with iPhone's own error. Include it when you report the problem.
2. **Silent switch:** start a drill with the ringer on silent. You should still hear the guide piano.
3. **Headphones:** wired headphones give the best results. If you sing to the speaker, turn off **Settings**, then **I use headphones**, so the app filters the guide notes out of the microphone.
4. **Bluetooth:** if drills mark you late when you're on the beat, increase **Settings**, then **Timing offset**.
5. **Offline:** open the app once, turn on Airplane Mode, close the app and reopen it from the Home Screen. It should still work.
6. **Updates:** when you upload a new version, the app shows "A new version is ready" with a **Reload** button.

## Privacy

Everything runs on the device. Audio goes from the microphone to the pitch detector in the page and nowhere else. Settings, scores and drills are kept in the browser's local storage, and recordings in IndexedDB. Use **Settings**, then **Back up to a file**, to keep a copy. A Home Screen web app keeps its storage, but removing the app from the Home Screen can delete its data, so back up first.

A private Claude artifact link can't host the app, because that viewer blocks the microphone and offline support.

## How it works

- **Pitch detection:** the McLeod Pitch Method on 2048-sample windows every 1024 samples (about every 21 ms). It uses FFT-based autocorrelation, parabolic peak refinement, a volume gate, a clarity threshold, and outlier and octave-jump guards. On steady synthetic voices from E2 to C6 it reads within 5 cents. See `pitch.js` and `tests/pitch.test.mjs`.
- **Timing:** every reading is stamped with the audio clock, and guide notes are scheduled on the same clock. That keeps scoring in step with what you heard, after taking off the device's reported output delay plus your timing offset.
- **No dependencies:** plain HTML, CSS and JavaScript modules. Web Audio does the input and output, Canvas draws the piano roll and charts, and a service worker provides offline use.

## Development

```sh
npm test        # unit tests (Node's built-in runner): pitch, drills, scoring, coach, storage, MIDI, WAV, analysis
npm run e2e     # end-to-end tests in Chrome with a simulated singer (needs Playwright and Chrome)
npm run serve   # http://localhost:8123
node tests/tools/make-icons.mjs    # re-render the PNG icons from icon.svg (needs sharp)
node tests/tools/screenshots.mjs   # re-take the README screenshots
```

The end-to-end tests look for Chrome at `/usr/bin/google-chrome`; set `CHROME_PATH` to use another browser binary.

**Releasing a change:** bump `VERSION` in `sw.js` and `APP_VERSION` in `main.js` (and `version` in `package.json`). The tests check that all three match. Users then get the "new version" prompt. If you add a file, add it to `ASSETS` in `sw.js`; a test fails if you forget.

### Files

| File | What it does |
|---|---|
| `index.html`, `styles.css`, `main.js`, `router.js`, `ui.js` | App shell, theme, navigation and shared controls |
| `audio.js`, `input-tap.worklet.js`, `listen.js`, `mic-panel.js` | Microphone input, synth, metronome, scheduler, mic permission panel |
| `pitch.js` | Pitch detector and tracker |
| `music.js` | Note maths, names, scale degrees, voice types |
| `drills.js` | Drill library and the run builder (keys, levels, ear training) |
| `scoring.js`, `session.js` | Scoring notes and timing; running a drill |
| `coach.js`, `store.js` | Daily plan, insights, levels; saved state, achievements, backup |
| `analysis.js`, `wav.js`, `midi.js`, `recordings-db.js` | Recording analysis, WAV files, MIDI import, stored takes |
| `pianoroll.js`, `keyboard.js`, `charts.js` | Canvas piano roll, touch keyboard, charts |
| `screen-*.js` | One file per screen |
| `sw.js`, `manifest.webmanifest`, `icon*` | Offline cache, Home Screen install, icons |
| `tests/` | Unit tests, end-to-end tests and tools (not needed on the phone) |
| `docs/` | Design notes, implementation plan and screenshots |

## Limits

- The app measures pitch, timing, steadiness and range. It can't judge tone, breath support or strain, so listen to your body and stop if singing hurts.
- Voice type is estimated from range alone and is only a rough guide.
- It has been tested in Chrome with a simulated singer, not yet on a physical iPhone. Please report anything that behaves differently on your device.

## License

MIT. See [LICENSE](LICENSE).
