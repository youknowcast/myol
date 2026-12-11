# Extended ChordPro Format

This project uses an extended version of the ChordPro format to support visual grid editing and automatic measure assignment.

## Basic Directives

Standard ChordPro directives are supported:

- `{title: Song Title}`
- `{artist: Artist Name}`
- `{tempo: 120}` (BPM)
- `{time: 4/4}` (Time Signature)
- `{key: C}` (Musical Key)

## Grid Notation

We use a custom grid notation to represent chord measures visually.

### Grid Block
Grids must be enclosed in start/end directives:
```chordpro
{start_of_grid}
| C . . . | G . . . | Am . . . | F . . . |
{end_of_grid}
```

### Bar Lines
Supported bar types:
- `|` : Single bar
- `||` : Double bar
- `|:` : Repeat start
- `:|` : Repeat end
- `:|:` : Repeat both
- `|.` : End bar

Repeat/end bars are preserved per measure across save (`Measure.startBar` /
`Measure.endBar` internally); plain `|` and `||` are layout-normalized to
4 measures per line when saving.

### Symbols
- `.` : Empty beat/spacer
- `%` : Repeat previous measure
- `/` : No chord (rhythmic hit) — parsed as a dedicated no-chord cell

## Beats per Cell

Within a grid measure, cells share the measure's beats (from `{time:}`):

- If the beat count is divisible by the cell count, cells split evenly:
  `| Bm |` is four beats of Bm in 4/4, `| Bm G |` is 2 + 2.
- With fewer cells than beats and no even split, each cell takes one beat
  and the FIRST cell absorbs the remainder: `| G A/G E |` in 4/4 reads
  G(2) A/G(1) E(1).
- If the cell count is a multiple of the beats, cells are even sub-beats:
  eight cells in 4/4 are eighth notes.
- Anything else (e.g. five cells in 4/4) cannot be interpreted; the editor
  shows a warning and rendering falls back to an even split.

A measure always lasts exactly its time-signature beats during playback.
Cell widths in the views are proportional to their beat share.

## Line Notation

`{start_of_lines}` stores a song as lyric lines instead of a measure grid. Each
line carries the chords in reading order, so a chord sits on the character that
follows it. This is the format the editor writes after a line is edited.

```chordpro
{start_of_lines label="Verse 1"}
| [C]Amazing [G]grace | how [C]sweet |
| [C]That saved a | [G]wretch like [C]me |
{end_of_lines}
```

- `[C]` is a chord cell on the following text position. `[/]` is a no-chord
  cell, `[.]` an empty beat and `[%]` a repeat cell.
- `|` `||` `|:` `:|` `:|:` `|.` are bar lines, with the same meanings as in a
  grid. A measure is the span between two bar lines.
- A line with no text and only cells is written like a grid row
  (`|| G . . . | C . . . ||`) so instrumental bars keep every beat cell.
- A line with no bar line is split into measures every `{time:}` beats, with
  the line text attached to the first measure.
- `|`, `[`, `]`, `{` and `}` inside lyrics are saved as their full-width forms
  so they never become syntax.

Measures and `{lyrics_hint}` values are derived from the lines on load and are
not stored twice. Editing a grid cell rewrites that section in the grid format
again, so both paths stay consistent. Sections that are never line-edited keep
their original grid format on save.

## Lyrics Hints

To associate lyrics with grid measures, place a `{lyrics_hint}` directive
directly above a grid row. The hint text is split by `|`, and each segment
maps 1:1 to the measures of that row, in order.

```chordpro
{start_of_grid}
{lyrics_hint: Amazing grace how | sweet the sound}
| G . . . | C . G . |
{lyrics_hint: That saved a | wretch like me}
| G . . . | D . . . |
{end_of_grid}
```

- Each segment attaches to the measure at the same position (**per measure**,
  not per row).
- An empty segment means "no hint for this measure"
  (`{lyrics_hint: | sweet}` leaves the first measure without a hint).
- Segments beyond the number of measures in the row are ignored.
- `|` cannot be used inside hint text; when saving, the app replaces it with
  the full-width `｜`.
- Measure annotations generalize this mechanism: future directives
  (e.g. strumming patterns) follow the same "annotation line above the row,
  `|`-separated per measure" form.

### Legacy format (read-only)

Files saved by older versions carry `{lyrics_hint}` directives as a trailing
block after the grid rows, or one hint line per row without `|`. These are
still read (hints are matched by count: per-measure when counts match, else
per-row onto each row's first measure; when the count matches neither
measures nor rows, hints are assigned positionally from the first measure and
extras are ignored), but the app always saves in the new format above.

## Sections and Labels

Standard section directives are supported:
- `{start_of_verse}` / `{end_of_verse}`
- `{start_of_chorus}` / `{end_of_chorus}`
- `{start_of_bridge}` / `{end_of_bridge}`

Labels can be added:
```chordpro
{start_of_verse: Intro}
...
{end_of_verse}
```

## Automatic Measure Assignment

When a song contains only lyrics, the editor's "Auto Assign Measures" feature converts it to the Extended Grid format:
1. Each line of lyrics is extracted as a `{lyrics_hint}`.
2. A corresponding grid row with a default number of measures (based on tempo) is generated.
3. The original lyrics section is replaced by the new grid section.

## Importing from ufret

The Chrome extension in `chrome-extention/` generates Extended Grid ChordPro
directly from a ufret page. Since ufret exposes neither bar lines nor section
headings, measures are inferred: a row with at least `M` chords (`M` being the
numerator of `{time:}`) becomes one measure per chord. A shorter row with
lyrics is padded to `M` measures in proportion to the character count of each
chord's lyrics; a shorter row *without* lyrics is left as-is, one chord per
measure, since there is no text to distribute. Sections are split where rows
switch between having lyrics and not, yielding `Intro`, `Verse N`,
`Interlude N` and `Outro` labels.

`{tempo:}` is always emitted as 120 and `{time:}` as `4/4`, since ufret
publishes neither BPM nor a time signature; both are fixed defaults for the
user to correct in myol. `{capo:}` is derived from ufret's `capo` attribute,
which is the semitone offset from the song's original key: a negative offset
becomes a positive `{capo:}` value (`capo="-2"` &#8594; `{capo: 2}`), and a
missing, zero, or positive offset omits `{capo:}` entirely.

The editor reads the imported grid as-is and derives one editable line per row
of four measures. A bar line moved in that view rewrites the section as
`{start_of_lines}` when it is saved.
