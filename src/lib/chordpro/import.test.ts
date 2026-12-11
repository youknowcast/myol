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
