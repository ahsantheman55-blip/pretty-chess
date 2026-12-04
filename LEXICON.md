Daniel's word hoard

This is Daniel's vocabulary of themed remarks: serious chess commentary and gentle, witty British humour. In Pretty Chess it is switched on by default, with a Word hoard switch and a Word hoard style choice (serious and funny, serious only, funny only) on the page. A hanging-piece remark is checked with Stockfish first: if the side that left the piece is not worse off, it is treated as a sound sacrifice and kept quiet, and with no evaluation it is kept quiet too.

Where things are

- data/lexicon.json holds the built-in themes and lines.
- data/lexicon-custom.json is your own section. Add your lines here.
- js/lexicon.js loads both files, merges them, picks lines, and holds the detectors.
- js/narrate.js has wordHoardRemark(moves, ply, { wittyMode, mode }), which returns nothing unless wittyMode is on.

The format

Each theme looks like this:

{
  "id": "useless-sacrifice",
  "description": "A piece is given up for nothing useful in return.",
  "detector": "TODO stub. ...",
  "serious": ["{side} gives up the {piece} on {square} for nothing much in return."],
  "funny": ["Are you a historian?"]
}

Placeholders you can use: {piece}, {square}, {side}, {opponent}, {target}, {attacker}. They are filled in with words such as knight, e5, White and Black. If a placeholder has no value, it is left as it is, so keep to lines that read well, or use placeholders the detector supplies. The real detectors supply piece, square, side and opponent, and sometimes attacker or target.

Write lines as short sentences for speaking aloud. Avoid symbols such as brackets, slashes, ampersands or equals signs.

Adding your own lines

Open data/lexicon-custom.json. It starts like this:

{
  "about": "...",
  "themes": [
  ]
}

To add lines to an existing theme, use that theme's id:

{
  "about": "...",
  "themes": [
    {
      "id": "useless-sacrifice",
      "funny": [
        "Is this the Charge of the Light Brigade, by any chance?"
      ]
    }
  ]
}

To add a new theme, give it a new id:

{
  "about": "...",
  "themes": [
    {
      "id": "zugzwang",
      "description": "Any move makes the position worse.",
      "serious": ["{side} is in zugzwang. Every move makes things worse."],
      "funny": ["{side} would dearly love to pass, but chess does not allow it."]
    }
  ]
}

Custom lines are added after the built-in lines of the same theme. A duplicate line is ignored. No code changes are needed. Take care with commas between items and with straight double quotes, because the file must stay valid JSON. A broken custom file is ignored, and the built-in lines still work.

Choosing lines

pickLine(themeId, mode, vars) picks a line from the serious or funny list of a theme, fills in the placeholders, and avoids lines used recently. Every line in a list is used once before any line comes round again, and the same line never follows itself.

Detectors

Real detectors, using chess.js:

- repeated-moves: the same side moves the same piece straight back to where it came from two plies earlier.
- greedy-pin: a capture after which the capturing piece is pinned to its own king.
- hanging-piece: the piece just moved is attacked by a less valuable enemy piece, or attacked and undefended.
- overextended-knight: a knight moves deep into the enemy's side, with no friendly piece within two squares.

The other themes have stub detectors marked TODO. They return nothing until they are written.

Switching it on later

wittyMode is a setting in code, off by default. The storage key mgr-witty-mode can hold on, following the same pattern as the scenic switch. Nothing on the page reads it yet. Turning it on later means loading the word hoard with prepareLexicon() and passing wittyMode true to wordHoardRemark.
