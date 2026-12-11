/**
 * ufret などから抽出した譜面データを ChordPro ({start_of_lines} 形式) に変換する純粋関数群。
 * DOM の知識を持たないこと。
 *
 * ufret は小節線も拍子も持たないため、ここでは小節を決めない。コードの文字位置と行の切れ目を
 * そのまま 1 行 1 エントリで書き出し、小節は myol の取り込み時に拍子と 1 行あたりの小節数から
 * 決める (src/lib/chordpro/layout.ts)。
 */

/** @typedef {{ chord: string|null, text: string }} ExtractedCell */
/** @typedef {{ cells: ExtractedCell[] }} ExtractedRow */
/**
 * @typedef {Object} ExtractedSheet
 * @property {string} title
 * @property {string} artist
 * @property {number|null} capoOffset 原曲キーからの半音オフセット (ufret の capo 属性)
 * @property {ExtractedRow[]} rows
 */

/**
 * ChordPro のディレクティブ記法と衝突する記号を全角に置換する。
 * `|` は行内の小節区切り、`{` `}` はディレクティブ行の波括弧
 * (src/lib/chordpro/parser.ts の /^\{([^}]+)\}$/)、`[` `]` はコードセルと衝突するため、
 * 生の値のまま出力するとその行が意図した形で解釈されなくなる。
 *
 * @param {string} value
 * @returns {string}
 */
function escapeForChordPro(value) {
  return value
    .replace(/\|/g, '｜')
    .replace(/\[/g, '［')
    .replace(/\]/g, '］')
    .replace(/\{/g, '｛')
    .replace(/\}/g, '｝')
}

const PITCH_CLASSES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

// Krumhansl-Kessler の調性プロファイル。chord root の出現分布との相関で調を選ぶ。
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

/**
 * ufret 由来のコード表記を myol の表記へ寄せる。
 *
 * - `♯` `♭` と全角英数は半角へ (NFKC)
 * - `N.C.` `N.C` `NC` `no chord` はコード無し (`/`) へ
 * - 分数コードの `/` 前後の空白を落とす
 * - ハーフディミニッシュの `ø` `Ø` `½` は `m7b5` へ
 * - `Δ` は `maj` へ
 *
 * @param {string|null|undefined} raw
 * @returns {string} 正規化したコード。コード無しは `/`。空なら空文字。
 */
export function normalizeChord(raw) {
  if (raw === null || raw === undefined) return ''
  let chord = String(raw)
  // NFKC は ½ を "1⁄2" に分解するので、その前に置換する
  chord = chord
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/[øØ]7?/g, 'm7b5')
    .replace(/½7?/g, 'm7b5')
    .normalize('NFKC')
    .replace(/[Δ∆]/g, 'maj')
    .trim()
  if (!chord) return ''
  chord = chord.replace(/\s+/g, '')
  if (/^N\.?C\.?$/i.test(chord) || /^nochord$/i.test(chord)) return '/'
  return chord.replace(/\s*\/\s*/g, '/')
}

/**
 * コードの根音を音名 (0-11) にする。解釈できなければ null。
 *
 * @param {string} chord
 * @returns {number|null}
 */
function chordRoot(chord) {
  const match = chord.match(/^([A-G])([#b]?)/)
  if (!match) return null
  const base = PITCH_CLASSES[match[1]]
  if (base === undefined) return null
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0
  return ((base + accidental) % 12 + 12) % 12
}

/** 短三和音かどうか。Am7 は短、Amaj7 は長、E7 は長として扱う。 */
function isMinorChord(chord) {
  return /^[A-G][#b]?(m(?!aj)|min|-)/.test(chord)
}

/**
 * コード列から調を推定する。最初と最後のコードを重く見て、Krumhansl 風の
 * プロファイルとの相関が最も高い長調 / 短調を選ぶ。最後のコードが tonic で、
 * そのコードの長短が調の長短と一致するときは、曲がそこで解決しているものとして加点する。
 *
 * @param {string[]} chords
 * @returns {string|null} 例: `C`, `Am`
 */
export function estimateKey(chords) {
  const played = chords
    .map(chord => ({ root: chordRoot(chord), minor: isMinorChord(chord) }))
    .filter(entry => entry.root !== null)
  if (played.length === 0) return null

  const last = played[played.length - 1]
  let best = { tonic: 0, minor: false, score: -Infinity }

  for (let tonic = 0; tonic < 12; tonic += 1) {
    for (const minor of [false, true]) {
      const profile = minor ? MINOR_PROFILE : MAJOR_PROFILE
      let score = 0
      played.forEach(({ root }, index) => {
        const weight = index === 0 ? 2 : index === played.length - 1 ? 3 : 1
        score += weight * (profile[(root - tonic + 12) % 12] ?? 0)
      })
      if (last.root === tonic) {
        score += 6
        if (last.minor === minor) score += 4
      }
      if (score > best.score) best = { tonic, minor, score }
    }
  }

  return `${KEY_NAMES[best.tonic]}${best.minor ? 'm' : ''}`
}

/** @typedef {{ hasLyrics: boolean, line: string }} ConvertedRow */
/** @typedef {{ label: string, rows: ConvertedRow[] }} ConvertedSection */

/**
 * 抽出した 1 行を {start_of_lines} の 1 エントリにする。
 * コードは `[C]` として、その直後の歌詞の文字位置に置く。
 *
 * @param {ExtractedRow} row
 * @returns {string}
 */
export function rowToLine(row) {
  let line = ''
  for (const cell of row.cells) {
    const chord = normalizeChord(cell.chord)
    const text = escapeForChordPro(cell.text ?? '')
    if (chord) line += `[${chord}]${text}`
    else line += text
  }
  return line.trim()
}

/**
 * 抽出した行を 1 行 1 エントリの並びにする。コードを持たない行 (歌詞の折り返し) は
 * 直前の行末へ足す。ufret の行の切れ目をそのまま残すのが目的なので、小節は作らない。
 *
 * @param {ExtractedRow[]} rows
 * @returns {ConvertedRow[]}
 */
export function convertRows(rows) {
  /** @type {ConvertedRow[]} */
  const converted = []

  for (const row of rows) {
    const line = rowToLine(row)
    if (!line) continue

    if (!row.cells.some(cell => normalizeChord(cell.chord))) {
      const previous = converted[converted.length - 1]
      if (previous) previous.line += line
      continue
    }

    const hasLyrics = row.cells.some(cell => (cell.text ?? '').trim().length > 0)
    converted.push({ line, hasLyrics })
  }

  return converted
}

/**
 * 歌詞の有無が切り替わる境目でセクションを分割し、ラベルを付ける。
 * ufret はセクション見出しを持たないため、これが唯一の構造の手がかりになる。
 *
 * @param {ConvertedRow[]} rows
 * @returns {ConvertedSection[]}
 */
export function splitSections(rows) {
  /** @type {{ hasLyrics: boolean, rows: ConvertedRow[] }[]} */
  const blocks = []
  for (const row of rows) {
    const last = blocks[blocks.length - 1]
    if (last && last.hasLyrics === row.hasLyrics) {
      last.rows.push(row)
    } else {
      blocks.push({ hasLyrics: row.hasLyrics, rows: [row] })
    }
  }

  let verseNumber = 0
  let interludeNumber = 0

  return blocks.map((block, index) => {
    let label
    if (block.hasLyrics) {
      verseNumber += 1
      label = `Verse ${verseNumber}`
    } else if (index === 0) {
      label = 'Intro'
    } else if (index === blocks.length - 1) {
      label = 'Outro'
    } else {
      interludeNumber += 1
      label = `Interlude ${interludeNumber}`
    }
    return { label, rows: block.rows }
  })
}

/**
 * 抽出した譜面を {start_of_lines} 形式の ChordPro 文字列に変換する。
 *
 * ufret は BPM も拍子も持たないため tempo/time は既定値を置く。myol 側で直す前提。
 * 調はコードの出現から推定する。
 *
 * @param {ExtractedSheet} sheet
 * @param {{ tempo?: number, time?: string }} [options]
 * @returns {string}
 */
export function convertSheetToChordPro(sheet, options = {}) {
  const tempo = options.tempo ?? 120
  const time = options.time ?? '4/4'

  const lines = [
    `{title: ${escapeForChordPro(sheet.title ?? '')}}`,
    `{artist: ${escapeForChordPro(sheet.artist ?? '')}}`
  ]

  const key = estimateKey(
    sheet.rows.flatMap(row => row.cells.map(cell => normalizeChord(cell.chord))).filter(Boolean)
  )
  if (key) lines.push(`{key: ${key}}`)

  // ufret の capo 属性は原曲キーからの半音オフセット。負値がカポ位置に対応する。
  const capo = sheet.capoOffset ? -sheet.capoOffset : 0
  if (capo > 0) lines.push(`{capo: ${capo}}`)

  lines.push(`{tempo: ${tempo}}`, `{time: ${time}}`, '')

  for (const section of splitSections(convertRows(sheet.rows))) {
    lines.push(`{start_of_lines label="${section.label}"}`)
    for (const row of section.rows) lines.push(row.line)
    lines.push('{end_of_lines}', '')
  }

  return lines.join('\n')
}
