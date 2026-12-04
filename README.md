Pretty Chess

This folder is Pretty Chess: the Master Game Reader with the Pretty Chess sound layer, pause gates, the wisdom book, hints, piece focus and an offline PGN games library. See PRETTY-CHESS.md for what is new. The original Master Game Reader notes follow.

Master Game Reader

This is a small static page for listening to famous chess games. You choose a game, then Play, Pause, Next move, Previous move and Restart. Daniel, the English (UK) voice on the phone, reads the moves. Stockfish looks at each position and speaks only when something stands out: a big swing, a mate, or a move much worse than the one it preferred. There are no sound effects and no music.

Ahsan opens one link in Safari. Nothing is installed on the phone, and nothing has to be run there.

How to put it on the web

The page is plain HTML, CSS and JavaScript. The chess library and Stockfish sit in the vendor folder, so the site does not fetch anything from a CDN when it runs.

GitHub Pages is enough:

1. Create a repository and push these files to the main branch. Include the vendor folder. The Stockfish file is about 2 megabytes.
2. In the repository, open Settings, then Pages. Choose Deploy from a branch. Choose the main branch and the root folder.
3. Add an empty file called .nojekyll at the root if it is not already there, so GitHub does not run Jekyll.
4. Wait until Pages shows a green link. It looks like https://your-name.github.io/your-repository/
5. Send that link. Open it in Safari. Choose a game, then tap Play. The first tap unlocks speech on the iPhone.

The host must serve the .wasm file. GitHub Pages does this. This copy of Stockfish also falls back if a host refuses streaming compilation, so a simple static host still works. Do not open the folder as a file on the phone or the computer. Browsers block the engine worker from a file address.

Trying it on a computer

Install Node.js, then in this folder run:

node server.js

Open the address it prints. The port is 8742.

What the speech does

Moves are plain words, such as "Move 12, White: knight takes e5, check". Castling, promotion, en passant and checkmate are spoken too.

The engine spends about seven tenths of a second on each position and works ahead of the reading when it can. It stays quiet unless the evaluation swings by 150 centipawns or more, it sees a mate, or the move that was played is much worse than its choice. Those comments use words such as roughly level, slightly better, clearly better and winning. "Say the evaluation number" adds the centipawn count.

Daniel voice is a switch. When it is off, the moves still advance, and the move text is announced for VoiceOver instead. Speech rate and the pause between moves are sliders.

Speed limit

Speed limit is a slider under the speech controls. It defaults to 2 seconds. A new move is not shown until Daniel has finished speaking and any drums have finished, and the gap between moves is never shorter than this limit. While that wait is on, Stockfish is not asked for the next position. The setting is remembered on this phone.

Drum squares

Drum squares is off until you turn it on. Each move then plays the destination square as two hits from one pitch family: a big, low, longer drum for the rank, then a smaller, tighter, higher drum for the file. Drum practice plays any square you choose, so the map can be learned. Drums only (no spoken square) is a separate switch, also off by default. It keeps the piece and the capture in the sentence and lets the drums name the square.

Lost drum

Where am I? plays one bouncing drum on the last square and Daniel says that square. Lost drum on big swings is off by default. When it is on, that drum can also play after a big evaluation swing, and not again for 20 plies.

Tempo clocks

Tempo clocks is off by default. Between moves, only the side to move ticks: white a little higher and to the left, black a little lower and to the right. The ticks stay quiet, they stop while Daniel is speaking, and they speed up when a piece is hanging or the evaluation turns against that side. If that side has made no active move for several plies and Stockfish's best move is a capture or a check, the tick becomes a slightly urgent "you should be attacking" pulse.

Scenic commentary

Scenic commentary is the switch beside Daniel voice. It is off until you turn it on, and the choice is remembered on this phone.

When it is on, and Daniel is speaking, he adds at most one short remark to a move: where a piece is heading, a piece that has been idle or busy, or a bit of pressure the board actually shows. The same remark is not used again for about ten moves. When the switch is off, the reading is unchanged. If Daniel voice is off, the switch still works, but the remark waits until Daniel is on. Scenic remarks go through the speed limit, so they do not rush the next move.

Master-game weaving

From ply 8 (eight half-moves, which is during move 4), if the position matches a bundled master game that still has at least six plies to go, Daniel says he is stepping into that game and those moves become the line. A longer continuation wins, and a tie goes to the lower game id. Weave from ply and Minimum master plies change those two numbers. When that master line ends and the game is not over, Daniel says he is leaving it and Stockfish plays on, using the same single engine. A chosen game played to the end of its score is not handed to Stockfish.

Endless loop

Endless loop is off by default, and the choice is remembered. When it is on, a game ends on checkmate, a draw, a resignation, or the end of its score. Daniel says a short goodbye and names the next game, then that game starts. After the last game he goes back to the first. Pause stops the cycle where it is. Play continues it. Turning the switch off during a game lets that game finish and then stops. If Scenic commentary is on, the goodbye is one of the transition lines. If it is off, Daniel says "Game over. Next game:" and the players, the event and the year. The same words are also placed in the status line for VoiceOver.

On a long session, iPhone Safari can stop calling the speech end event. A watchdog says the line once more and then carries on, and it nudges speech every few seconds while Daniel is talking. If the screen locks, iOS may pause the sound anyway. The page cannot keep speaking through a locked screen.

Military drums

Military drums is the switch next to Drum squares. It is off by default. The sounds are a snare and a bass drum, made in the browser, and they are shorter than about 1.2 seconds. A quiet move is a paradiddle, an advance is a flam and two taps, a capture is a double-stroke roll with a bass hit, a check is a press into a rimshot, castling is two flams, a promotion is a ruff into the bass drum, and checkmate is a short cadence. If Drum squares is also on, the military pattern plays first and then the square drums. Military drum practice plays a pattern and says its name. The speed limit still holds the next move.

The voice line names the voice actually in use. The page asks for Daniel (en-GB) first, then any other English (UK) voice. If neither is there, it does not pick another accent such as American English. It leaves the voice unset, and every line still asks for en-GB.

Tests

npm install
npm test
npx playwright install chromium
npm run test:smoke

npm test checks that every game parses, that the spoken sentences cover the move types, and that the swing and mate comments follow the rules. The smoke test loads the page, steps through the Opera Game, and checks that the Stockfish worker returns an evaluation. Speech is stubbed in that test.

What is included

Fifteen historical games, among them the Opera Game, the Immortal Game, the Evergreen Game, the Game of the Century, Fischer against Spassky 1972 game 6, Karpov against Kasparov 1985 game 16, Deep Blue against Kasparov 1997 game 6, and Kasparov against Topalov 1999. The move lists are the scores of those games, with commentary left out. Each one is checked with chess.js.

chess.js 1.4.0 is BSD. The licence is vendor/chess.js.LICENSE.
Stockfish 19 lite, single threaded, is GPL-3. The licence is vendor/stockfish/COPYING.txt. It does not use shared memory, so Safari does not need special headers.

Not tried on an iPhone 11

This has not been tested on a real iPhone 11 with VoiceOver. The Daniel voice is the usual English (UK) voice in the iOS speech list, including iOS 17, but that has not been confirmed on the device itself.
