import { describe, it, expect } from 'vitest'
import {
  normalizeChord,
  estimateKey,
  rowToLine,
  convertRows,
  splitSections,
  convertSheetToChordPro
} from './converter.js'
import { parseChordPro } from '@/lib/chordpro/parser'
import { serializeSongLine } from '@/lib/chordpro/lines'
import sheet from './fixtures/ufret-sample-sheet.json'

describe('normalizeChord', () => {
  it('rewrites accidentals and full-width characters to half-width', () => {
    expect(normalizeChord('C♯m7')).toBe('C#m7')
    expect(normalizeChord('D♭')).toBe('Db')
    expect(normalizeChord('Ｆ＃')).toBe('F#')
  })

  it('rewrites no-chord notation to the empty cell glyph', () => {
    expect(normalizeChord('N.C.')).toBe('/')
    expect(normalizeChord('N.C')).toBe('/')
    expect(normalizeChord('NC')).toBe('/')
    expect(normalizeChord('Ｎ.Ｃ.')).toBe('/')
  })

  it('drops spaces around the slash of a slash chord', () => {
    expect(normalizeChord('C / E')).toBe('C/E')
    expect(normalizeChord('C／E')).toBe('C/E')
  })

  it('rewrites half-diminished symbols', () => {
    expect(normalizeChord('Cø7')).toBe('Cm7b5')
    expect(normalizeChord('C½')).toBe('Cm7b5')
    expect(normalizeChord('CΔ7')).toBe('Cmaj7')
  })

  it('returns an empty string for an absent chord', () => {
    expect(normalizeChord(null)).toBe('')
    expect(normalizeChord('   ')).toBe('')
  })
})

describe('estimateKey', () => {
  it('picks the major key of a I-IV-V-I progression', () => {
    expect(estimateKey(['C', 'F', 'G', 'C'])).toBe('C')
    expect(estimateKey(['G', 'C', 'D7', 'G'])).toBe('G')
  })

  it('picks the minor key when the progression resolves to the minor tonic', () => {
    expect(estimateKey(['Am', 'Dm', 'E7', 'Am'])).toBe('Am')
  })

  it('ignores no-chord cells', () => {
    expect(estimateKey(['/', 'G', 'C', '/', 'G'])).toBe('G')
  })

  it('returns null when there is nothing to read', () => {
    expect(estimateKey([])).toBeNull()
    expect(estimateKey(['/'])).toBeNull()
  })
})

const row = (...cells) => ({
  cells: cells.map(([chord, text]) => ({ chord, text }))
})

describe('rowToLine', () => {
  it('puts each chord on the character that follows it', () => {
    expect(rowToLine(row(['C', 'あい'], ['G', 'うえお']))).toBe('[C]あい[G]うえお')
  })

  it('keeps a leading chordless fragment before the first chord', () => {
    expect(rowToLine(row([null, 'め'], ['F', 'もやゆ']))).toBe('め[F]もやゆ')
  })

  it('keeps an empty chord cell as a bare chord marker', () => {
    expect(rowToLine(row(['C', ''], ['G', '']))).toBe('[C][G]')
  })

  it('escapes characters that would become line syntax', () => {
    expect(rowToLine(row(['C', 'a|b [c] {d}']))).toBe('[C]a｜b ［c］ ｛d｝')
  })
})

describe('convertRows', () => {
  it('keeps one entry per ufret row', () => {
    const result = convertRows([row(['C', 'あ'], ['G', 'い']), row(['Am', 'う'], ['F', 'え'])])
    expect(result.map(entry => entry.line)).toEqual(['[C]あ[G]い', '[Am]う[F]え'])
  })

  it('merges a row without chords into the previous line', () => {
    const result = convertRows([row(['C', 'あ'], ['G', 'い']), row([null, 'うえ'])])
    expect(result).toEqual([{ line: '[C]あ[G]い' + 'うえ', hasLyrics: true }])
  })

  it('drops a leading row with no chords and no previous line', () => {
    expect(convertRows([row([null, 'め']), row(['F', 'も'])])).toEqual([{ line: '[F]も', hasLyrics: true }])
  })

  it('marks instrumental rows as having no lyrics', () => {
    const result = convertRows([row(['C', ''], ['G', ''])])
    expect(result[0].hasLyrics).toBe(false)
  })

  it('drops empty rows', () => {
    expect(convertRows([row([null, ''], [null, '   '])])).toEqual([])
  })
})

const lyricRow = (line = '[C]あ') => ({ line, hasLyrics: true })
const instrumentalRow = (line = '[F]') => ({ line, hasLyrics: false })

describe('splitSections', () => {
  it('labels a leading instrumental block as Intro and a trailing one as Outro', () => {
    const sections = splitSections([instrumentalRow(), lyricRow(), instrumentalRow()])
    expect(sections.map(s => s.label)).toEqual(['Intro', 'Verse 1', 'Outro'])
  })

  it('numbers verses and interludes independently', () => {
    const sections = splitSections([
      instrumentalRow(),
      lyricRow(),
      instrumentalRow(),
      lyricRow(),
      instrumentalRow(),
      lyricRow(),
      instrumentalRow()
    ])
    expect(sections.map(s => s.label)).toEqual([
      'Intro',
      'Verse 1',
      'Interlude 1',
      'Verse 2',
      'Interlude 2',
      'Verse 3',
      'Outro'
    ])
  })

  it('groups consecutive rows of the same kind into one section', () => {
    const sections = splitSections([instrumentalRow(), instrumentalRow(), lyricRow(), lyricRow()])
    expect(sections).toHaveLength(2)
    expect(sections[0].rows).toHaveLength(2)
    expect(sections[1].rows).toHaveLength(2)
  })

  it('prefers Intro over Outro when the whole song has no lyrics', () => {
    const sections = splitSections([instrumentalRow(), instrumentalRow()])
    expect(sections.map(s => s.label)).toEqual(['Intro'])
  })

  it('returns no sections for no rows', () => {
    expect(splitSections([])).toEqual([])
  })
})

describe('convertSheetToChordPro', () => {
  it('emits metadata with a capo derived from the ufret offset', () => {
    const text = convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: -2, rows: [] })
    expect(text).toContain('{title: T}')
    expect(text).toContain('{artist: A}')
    expect(text).toContain('{capo: 2}')
    expect(text).toContain('{tempo: 120}')
    expect(text).toContain('{time: 4/4}')
  })

  it('omits capo when the offset is zero or absent', () => {
    expect(convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: 0, rows: [] })).not.toContain('{capo:')
    expect(convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: null, rows: [] })).not.toContain('{capo:')
  })

  it('omits capo when the offset is positive (transposed up, no capo applies)', () => {
    expect(convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: 2, rows: [] })).not.toContain('{capo:')
  })

  it('estimates the key from the chords and emits it as metadata', () => {
    const rows = [row(['G', 'a'], ['C', 'b']), row(['D7', 'c'], ['G', 'd'])]
    expect(convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: null, rows })).toContain('{key: G}')
  })

  it('writes line sections instead of a measure grid', () => {
    const rows = [row(['C', 'あい'], ['Am', 'うえお'], ['F', 'かきくけ'], ['G', 'こ'])]
    const text = convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: null, rows })
    expect(text).toContain('{start_of_lines label="Verse 1"}')
    expect(text).toContain('[C]あい[Am]うえお[F]かきくけ[G]こ')
    expect(text).not.toContain('{start_of_grid')
    expect(text).not.toContain('{lyrics_hint')
    expect(text).not.toMatch(/^\| /m)
  })

  it('escapes a pipe in the lyrics so it cannot break the line', () => {
    const rows = [row(['C', 'a|b'], ['G', 'c'])]
    expect(convertSheetToChordPro({ title: 'T', artist: 'A', capoOffset: null, rows })).toContain('[C]a｜b[G]c')
  })

  it('escapes braces in the title so it does not corrupt the title directive', () => {
    const text = convertSheetToChordPro({ title: 'A}B', artist: 'C', capoOffset: null, rows: [] })
    expect(text).toContain('{title: A｝B}')

    const parsed = parseChordPro(text)
    // Without escaping, `{title: A}B}` fails the /^\{([^}]+)\}$/ directive regex and the
    // title comes back empty.
    expect(parsed.title).toBe('A｝B')
  })

  it('matches the ChordPro snapshot generated from the sample ufret fixture', () => {
    expect(convertSheetToChordPro(sheet)).toMatchSnapshot()
  })

  it('converts the sample ufret sheet into the expected section structure', () => {
    const text = convertSheetToChordPro(sheet)
    const labels = [...text.matchAll(/\{start_of_lines label="([^"]+)"\}/g)].map(m => m[1])
    expect(labels).toEqual([
      'Intro',
      'Verse 1',
      'Interlude 1',
      'Verse 2',
      'Interlude 2',
      'Verse 3',
      'Outro'
    ])
  })

  it('produces ChordPro that myol can parse back with the lyric positions intact', () => {
    const parsed = parseChordPro(convertSheetToChordPro(sheet))

    expect(parsed.title).toBe('サンプルソング')
    expect(parsed.artist).toBe('テストアーティスト')
    expect(parsed.capo).toBe(2)
    expect(parsed.tempo).toBe(120)
    expect(parsed.time).toBe('4/4')

    const grids = parsed.sections.filter(section => section.content.kind === 'grid')
    expect(grids).toHaveLength(7)
    expect(grids[0].label).toBe('Intro')

    const verse1 = grids[1]
    expect(verse1.label).toBe('Verse 1')
    const lineTexts = verse1.content.lines?.map(serializeSongLine)
    expect(lineTexts?.slice(0, 6)).toEqual([
      '[C]あい[Am]うえお[F]かきくけ[G]こ',
      '[F]さし[C]すせ[G]そたちつ',
      '[F]てとなに[G]ぬねの',
      '[Am]はひ[Em7]ふへほ[Am]まみ[Em7]む',
      'め[F]もやゆ[G]よら[Csus4]りる[C]れろ',
      '[C]わをん[G/B]あ[Am]いう[Em7]えお'
    ])
  })
})
