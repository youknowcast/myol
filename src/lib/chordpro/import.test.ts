import { describe, it, expect } from 'vitest'
import { prepareImportedChordPro, titleFromFileName, normalizeChordProText } from './import'

describe('normalizeChordProText', () => {
	it('normalizes line endings and trailing whitespace', () => {
		expect(normalizeChordProText('a\r\nb\r\n\r\n')).toBe('a\nb\n')
	})

	it('strips a leading BOM', () => {
		expect(normalizeChordProText('\uFEFF{title: A}')).toBe('{title: A}\n')
	})
})

describe('titleFromFileName', () => {
	it('drops the directory and known extensions', () => {
		expect(titleFromFileName('/tmp/My Song.cho')).toBe('My Song')
		expect(titleFromFileName('C:\\sheets\\night.pro')).toBe('night')
		expect(titleFromFileName('plain')).toBe('plain')
	})
})

describe('prepareImportedChordPro', () => {
	it('keeps directive metadata and moves it to the top', () => {
		const prepared = prepareImportedChordPro(`{tempo: 96}
{start_of_grid}
|| G . . ||
{end_of_grid}
{title: My Song}
{artist: Me}
{key: G}
{time: 3/4}
`)

		expect(prepared.title).toBe('My Song')
		expect(prepared.artist).toBe('Me')
		expect(prepared.key).toBe('G')
		expect(prepared.tempo).toBe(96)
		expect(prepared.time).toBe('3/4')
		expect(prepared.content.startsWith('{title: My Song}\n{artist: Me}\n{key: G}\n{tempo: 96}\n{time: 3/4}\n')).toBe(true)
		expect(prepared.content.match(/\{title:/g)?.length).toBe(1)
	})

	it('fills a missing title from the file name so a save cannot become Untitled', () => {
		const prepared = prepareImportedChordPro('[C]la la\n', '夜の歌.cho')
		expect(prepared.title).toBe('夜の歌')
		expect(prepared.content).toContain('{title: 夜の歌}')
		expect(prepared.content).toContain('[C]la la')
	})

	it('replaces an empty title directive with the file name', () => {
		const prepared = prepareImportedChordPro('{title: }\n[C]hey\n', 'sketch.cho')
		expect(prepared.title).toBe('sketch')
		expect(prepared.content.match(/\{title:/g)?.length).toBe(1)
		expect(prepared.content).not.toContain('{title: }')
	})

	it('falls back to Untitled with no title and no file name', () => {
		const prepared = prepareImportedChordPro('[C]only chords')
		expect(prepared.title).toBe('Untitled')
		expect(prepared.content).toContain('{title: Untitled}')
	})

	it('escapes braces in the title so the directive stays parseable', () => {
		const prepared = prepareImportedChordPro('[C]x\n', '{weird} title.cho')
		expect(prepared.title).toBe('{weird} title')
		expect(prepared.content).toContain('{title: ｛weird｝ title}')
	})

	it('does not invent key, capo, tempo or time when absent', () => {
		const prepared = prepareImportedChordPro('[C]x\n')
		expect(prepared.key).toBeUndefined()
		expect(prepared.capo).toBeUndefined()
		expect(prepared.tempo).toBeUndefined()
		expect(prepared.time).toBeUndefined()
		expect(prepared.content).not.toContain('{tempo:')
	})
})

const ufretLike = `{title: 合成}
{artist: テスト}
{key: C}
{tempo: 120}
{time: 4/4}

{start_of_lines label="Verse 1"}
[C]あい[Am]うえお[F]かきくけ[G]こ
{end_of_lines}
`

describe('prepareImportedChordPro with layout options', () => {
	it('lays out bar-less lines with the chosen measure count', () => {
		const two = prepareImportedChordPro(ufretLike, undefined, { measuresPerLine: 2 })
		const four = prepareImportedChordPro(ufretLike, undefined, { measuresPerLine: 4 })
		expect(two.measureCount).toBe(2)
		expect(four.measureCount).toBe(4)
		expect(two.laidOutLines).toBe(1)
		expect(two.content).toContain('|| [C]あい[Am]うえお | [F]かきくけ[G]こ ||')
		expect(four.content).toContain('|| [C]あい | [Am]うえお | [F]かきくけ | [G]こ ||')
	})

	it('uses auto when the option is absent or explicitly auto', () => {
		expect(prepareImportedChordPro(ufretLike).measureCount).toBe(2)
		expect(prepareImportedChordPro(ufretLike, undefined, { measuresPerLine: 'auto' }).measureCount).toBe(2)
	})

	it('overrides the time signature and estimates the duration from it', () => {
		const prepared = prepareImportedChordPro(ufretLike, undefined, { time: '3/4', measuresPerLine: 2 })
		expect(prepared.time).toBe('3/4')
		expect(prepared.content).toContain('{time: 3/4}')
		// 2 measures x 3 beats x 60 / 120 bpm = 3 seconds
		expect(prepared.durationSeconds).toBe(3)
	})

	it('falls back to 120 bpm for the duration when tempo is absent', () => {
		const prepared = prepareImportedChordPro(`{start_of_lines}\n[C]a[G]b\n{end_of_lines}\n`, undefined, {
			measuresPerLine: 2
		})
		expect(prepared.durationSeconds).toBe(4)
	})

	it('leaves a grid with explicit bar lines and its measure count alone', () => {
		const grid = `{title: T}
{time: 4/4}

{start_of_grid}
|| C . . . | G . . . ||
{end_of_grid}
`
		const prepared = prepareImportedChordPro(grid, undefined, { measuresPerLine: 8 })
		expect(prepared.measureCount).toBe(2)
		expect(prepared.laidOutLines).toBe(0)
		expect(prepared.content).toContain('|| C . . . | G . . . ||')
	})
})
