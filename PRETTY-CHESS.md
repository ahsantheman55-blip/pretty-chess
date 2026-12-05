Pretty Chess: what is new

Upshot: the Master Game Reader page, with Pretty Chess built on top, kept as one static site that works offline.

There was no separate Pretty Chess interface to start from. Pretty Chess was design notes only, so its interface is built on the Master Game Reader page, following those notes.

Nothing here has been tested on a real iPhone 11 with VoiceOver.

Daniel
- Daniel volume and Speech rate sliders, both remembered on this device.
- The word hoard is on by default, with a switch and a style choice. See LEXICON.md.

Sound
- Everything goes through one master bus with a gentle limiter (js/synth.js, LIMITER), so stacked sounds do not clip. Board sounds keep BOARD_GAIN 2. Sound volume slider, remembered.
- Drum squares: rank drum, then the file drum with a metal ring, or a piano note for the file (C major from middle C, a to h), then a small metal tinkle that rises when a piece goes up the board and falls when it comes down. Gap between rank and file is a slider, 0.5 seconds by default.
- Commentator equipment sounds (off by default): a CC0 walkie-talkie button press before Daniel's commentary and a CC0 end beep after it. See samples/CREDITS.md.
- Tempo clocks now fade in over three seconds, have a wooden knock, and lean towards the square where the last move landed.

Pause gates (data/pause-gates.json, js/pause-gates.js)
- Each kind of pause has its own sound. A gate has an id, a name, a description, a trigger, a sound recipe, a duration or tension, and an enabled flag. Add a gate by adding JSON. Precedence: exceptions win, then the highest specificity, then the gate listed first.
- Calibration timings: the tension block in data/pause-gates.json holds Ahsan's anchor timings. Change them there.
- tools/render-samples.mjs writes samples/gate-<id>.wav for every gate with a sound.

Wisdom (data/little-book.json, js/wisdom.js)
- Play wisdom and Stop wisdom, a mood choice, and Wisdom in quiet positions (off by default). Shuffled, no repeats until all have been read. About two seconds and the wisdom chime between readings.

Hints (js/hints.js)
- Hint climbs one rung per tap on the same position: a sound on the square, its name, what the square says, the region. Tell me the move gives Stockfish's choice, only when asked. Each rung is announced in the Hints status line.

Follow one piece (js/focus.js)
- Choose a piece from the starting position. Its moves are read in full with up to two extra lines: threats it makes or faces, squares it controls, its share of a big swing, and when Stockfish wanted it to move. Other moves are read briefly. Its drums are louder and the others quieter. Its capture gets a dramatic note, and a promoted pawn is followed as its new piece.

Games library (js/pgn-import.js, js/library.js)
- Import PGN from a file (.pgn or .txt, through the Files app on iPhone) or pasted text. Thousands of games are checked with chess.js in batches. Bad games are listed, not fatal. Games are stored in IndexedDB on the device, with search by everything, players, event or tags.

Offline (sw.js, manifest.webmanifest)
- A service worker stores the whole app, Stockfish and its WASM, the games, the wisdom book and the sound samples. Daniel is an on-device voice on iOS, so speech needs no internet.
- Safari can clear a website's stored data after about seven days without a visit. Adding Pretty Chess to the Home Screen from the Share menu keeps the app and the library much more safely, and the app asks for persistent storage.

Tests
- npm test runs the unit tests. npm run test:smoke runs the browser tests on port 8742.


Drum sliders, tempo ticks, the great clock and presets

Drum sliders (no fixed drum presets; a sound preset only moves these):
- Drum size 0 to 1, default 0.5 (medium). Bigger is lower and longer.
- Bass amount 0 to 1, default 0.35 (a little).
- Drum volume 0 to 1.5, default 1 (100 percent), separate from overall sound volume.
- Velocity 0 to 1, default 0.55 (medium). Harder is brighter, with a sharper start.
Applied live to the rank drum, the file drum and the rank tinkle. The master limiter is unchanged.

Tempo clocks are fast, gentle wooden ticks in the same family as the drums. They hover towards the last move, fade in, and duck under Daniel rather than stopping. Tick speed 0 to 1, default 0.7 (about four ticks a second). Tick volume 0 to 1.5, default 0.45. The existing Tempo clocks switch turns them on and off.

The great clock is a slow, solemn, four-second toll, only when the action itself shifts. Triggers combine into a significance score: a big evaluation swing, a change of which side is better, the first capture or check after a quiet stretch, a new phase, a regrouping of pieces, or a jump in pause-gate tension. Cooldown of 4 half-moves. Optional once-per-shift. Volume and sensitivity sliders, plus an on and off switch, all saved. It waits for a gap in Daniel's speech, and ducks if speech starts during the decay.

Engine search depth: 2 to 20 plies, then full strength (the original time-limited search). Saved, and used for commentary, hints, the word hoard check and the great clock.

Sound presets sit on top of the sliders. Flicking one moves every sound slider and switch. Back to my settings puts the listener's own last values back.


Intention nudges (js/nudges.js)

Off by default. Short pulses (vertical) and frequency glides (horizontal) mark the squares a piece can legally reach. Left is a downward glide, right an upward glide. A knight is two pulses then a glide, or two glides then a pulse. Nothing here has been tested on a real iPhone 11 with VoiceOver.

When they fire:
- After a move is announced, once Daniel has finished and the destination drums and rank tinkle have finished, and not over the great clock or a pause chime.
- When you choose a piece in Follow one piece, or tap Where is my piece? on a living piece: a preview of that piece's legal moves, ray by ray.
- Hear intention nudge plays the focused piece's preview, or a practice knight path from e4 to d6.

A diagonal pulse plus glide toggle is a suggestion still to be decided, and is off by default. When it is off, a diagonal is pulses only. Every figure is a slider with a default, a range and a step, remembered on this device. A band clamp, on by default, keeps the tones away from the ticks, the clock, the chime, the tinkle, and the Newspaper corner bands.


Louder square knocking (5 December 2026, local only, not published)

- Square knocks (the rank and file drums, the metal ring or piano note, the rank tinkle and the hint contours) now go through their own bus in js/synth.js (createKnockBus): headroom, a soft tanh saturator and a fast limiter, with no positive makeup gain, so nothing clips.
- Drum volume: default 100 percent became 300 percent, maximum 150 percent became 600 percent, same slider, step 10 percent. The six trippy presets keep their drum volume in the same proportion (three times the old values).
- Measured offline in Chromium with a K-weighted 400 ms window on an e4 knock: old default -17.6 LUFS, peak -0.49 dBFS; new default -7.2 LUFS, peak -1.09 dBFS, about 10 dB louder, which is about twice as loud. Not tried on an iPhone 11. tests/knock-loudness.spec.js repeats the measurement.
- The knock is denser and brighter because of the saturator. A phone that saved the old 100 percent keeps it, which is still about 6 dB louder than before.
- There are no square rattles in the build yet. They are design only.


Distance-matched move timing (5 December 2026, local only, not published)

- Travel time follows the straight-line distance on the board, measured the way a television screen is measured, along the diagonal. A knight uses that same straight line (the square root of 5 for a standard leap).
- The Travel pace slider sets how many seconds a seven-square straight crossing takes. Range 1.5 to 12 seconds, step 0.5, default 6 seconds, the slow setting. Seconds per square is the slider value divided by 7. VoiceOver hears "Travel pace, 6 seconds for a seven-square crossing". The shortest any move lasts is 0.3 seconds.
- At the default, a rook or queen crossing seven straight squares takes 6 seconds, and seven diagonal squares take about 8.49 seconds. A knight leap takes about 1.92 seconds.
- When drum squares are on, the existing square knock plays once on each square the piece enters, evenly spaced over that travel time. The arrival keeps the rank tinkle. Castling is two marches in a row, king first, then rook. A knight has no squares in between, so it waits its geometric time and then uses the ordinary landing knock. There is no new knight leap sound, and knock levels are unchanged.
- Not tested on a real iPhone 11 with VoiceOver.


Touch haptics, navigation tones, Nightfire clock ensemble and march shaping (5 December 2026)

Everything here is a switch with its own sliders, and every switch is off by default, so nothing existing changes until it is switched on. Not tested on a real iPhone 11 with VoiceOver, and not tested on a real Android phone.

- Board explorer: an 8 by 8 grid of labelled squares for the current position, with arrow keys, Home, End, Page Up and Page Down. It is hidden until switched on.
- Touch haptics (navigator.vibrate, Android Chrome): the number of pulses names the piece (pawn 1 to king 6), white pulses are spaced and black pulses tight, an empty square is one tick. Sliders: Haptic strength 50 to 300 percent (default 100), Centre boost 0 to 200 percent (80), Endgame boost 0 to 300 percent (100). iPhone Safari has no vibrate, so a labelled note says so and nothing fails.
- File and rank tones: files a to h rise from Base frequency (100 to 600 Hz, default 200) in Step between files (20 to 200 Hz, default 100). Ranks use the same ladder; moving up adds a rising pulse of ticks and moving down a falling pulse. Sliders: File tone volume (35), Rank tone volume (30), Pulse rate 2 to 16 ticks a second (8), Pulse volume (50). Tones are quiet, short, and wait while a move's own sounds play.
- Nightfire clock ensemble: fire crackle, ticks, octave ticks and a low ember, synthesised in Web Audio (no recordings). Each move has a countdown (Time per move 10 to 300 seconds, default 30). Sliders: Ensemble volume 0 to 150 percent (50), Urgency threshold 5 to 90 percent of time left (40). When on, it replaces the Tempo clocks ticks. A demo button plays 16 seconds from calm to urgent.
- March shaping and knight leap: March knock drop 0 to 12 dB (4) on pass-by knocks, and a rising glide for a knight (Knight leap volume, default 30 percent).
