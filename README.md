# EasyTiger Metronome

A metronome for music teachers and their students. It runs in the browser, installs to a phone's Home Screen, and
works offline.

**Try it: [www.easytiger-metronome.com](https://www.easytiger-metronome.com)** (best on a phone)

<p>
  <img src="docs/screenshots/pendulum.png" width="24%" alt="Main screen with the Pendulum animation at 92 BPM">
  <img src="docs/screenshots/karaoke.png" width="24%" alt="Karaoke animation in the dark theme, a ball bouncing along the counted beats">
  <img src="docs/screenshots/train.png" width="24%" alt="Model Train animation at 76 BPM">
  <img src="docs/screenshots/sound.png" width="24%" alt="Sound settings: Count, Subdivision and Click Sound">
</p>

## Why I built it

I have a Bachelor of Music in piano, and over the last five years I've taught piano to more than 60 students. I wanted
a metronome made for lessons: quick to use with one hand or from a music stand, and able to *show* students how tempo,
beats and subdivisions fit together, not just click at them.

Two priorities, in order:

1. **The click has to be rock solid.** Nothing in the interface is allowed to disturb its timing.
2. **It has to feel good to use,** especially the tempo dial, because teachers use it all day.

## What it does

- Tempo dial from 40 to 240 BPM, with -/+ buttons, a keypad and tap tempo
- Counts of 2, 3 or 4, with subdivisions and swing
- Three animations in sync with the sound: Pendulum, Karaoke and Model Train
- Four click sounds and six drum grooves
- Light and dark themes, a choice of colors, and keyboard shortcuts on a computer

## How it was built

I designed and directed this app, and Claude (through Claude Code) wrote nearly all of the code.

**My part:** I decided what to build and for whom, drew the wireframes, wrote specs and set the priorities. I
prototyped the interface and animations extensively in Claude Design before they went into the app. I tested builds on
a real iPhone, tuned the feel and the sounds by hand and by ear, and decided what to keep, change or throw away.

**Claude's part:** writing the code and most of the documentation, investigating bugs, researching how browsers behave,
and running checks and measurements.

**What made it work:**

- **Prototype first.** Animations were tried out as standalone pages with sliders, and only the settled version was
  built into the app. Several of those pages are in [docs/animations](docs/animations).
- **Write the lesson down.** When a bug taught us something, it went into a `CLAUDE.md` file next to the code, so it
  wouldn't happen again.
- **Trust the phone.** Desktop Chrome doesn't behave like an iPhone, so touch and audio decisions came from tests on a
  real device.
- **Cut what doesn't earn its place.** The Grid animation lasted three days before Karaoke replaced it.

**Worth a look:**

- [Audio rules](src/audio/CLAUDE.md): what it takes to keep a click on time in a browser, and the bugs behind each rule
- [Dynamic Island investigation](docs/dynamic-island-investigation.md): days of tests on a phone, and an honest answer
  about what a web app can't control
- [Transitions spec](docs/spec-transitions.md): what should happen, musically, when a setting changes mid-beat
- [Project guide for Claude](CLAUDE.md): the priorities and rules every session starts from

## How it works

React, TypeScript and Vite, with the Web Audio API used directly. Clicks are scheduled ahead of time on the audio
clock, outside React, so a busy screen doesn't delay them. The animations read that same clock, so they follow the
sound rather than the other way around. There is no backend, and settings stay on the device.

## Development

```bash
npm install
npm run dev
```

`npm run build` type-checks and builds. The full feature reference is in [docs/Features.md](docs/Features.md).

## License

The code is under the [MIT License](LICENSE). It does not cover:

- the EasyTiger name and the tiger logo
- the bundled fonts (Bree Serif, Open Sans, Fredoka and Inter), which are under the SIL Open Font License; each has its
  `-OFL.txt` file next to it

The Woodblock and Cowbell click sounds are made from CC0 recordings in the
[Versilian Community Sample Library](https://github.com/sgossner/VCSL); see
[samples-src/SOURCES.md](samples-src/SOURCES.md).
