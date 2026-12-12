import { describe, it, expect } from 'vitest'
import { autoMeasuresPerLine, countMora, layoutBarlessLines, layoutLine } from './layout'
import { parseChordProToExtended } from './parser'
import { parseLineEntry, serializeSongLine } from './lines'
import type { GridSection } from './types'

function measureChords(content: string): string[][] {
	return parseChordProToExtended(content).sections
		.filter(section => section.content.kind === 'grid')
		.flatMap(section => (section.content as GridSection).measures)
		.map(measure => measure.cells.map(cell => cell.value ?? cell.type))
}

function measureHints(content: string): (string | undefined)[] {
	return parseChordProToExtended(content).sections
		.filter(section => section.content.kind === 'grid')
		.flatMap(section => (section.content as GridSection).measures)
		.map(measure => measure.lyricsHint)
}

const sheet = `{title: テスト曲}
{artist: 合成}
{tempo: 120}
{time: 4/4}

{start_of_lines label="Verse 1"}
[C]あい[Am]うえお[F]かきくけ[G]こ
[F]さし[C]すせ[G]そたちつ
{end_of_lines}
`

describe('countMora', () => {
	it('merges small kana into the preceding mora', () => {
		expect(countMora('きょう')).toBe(2)
		expect(countMora('しゃしゅしょ')).toBe(3)
	})

	it('counts the long vowel mark as one mora', () => {
		expect(countMora('ラーメン')).toBe(4)
	})

	it('counts small tsu as its own mora', () => {
		expect(countMora('がっこう')).toBe(4)
	})

	it('ignores spaces and punctuation', () => {
		expect(countMora('あ、い。')).toBe(2)
	})

	it('estimates non-kana characters at half a mora', () => {
		expect(countMora('abc')).toBe(1.5)
	})
})

describe('autoMeasuresPerLine', () => {
	it('picks two measures for a four-chord line', () => {
		expect(autoMeasuresPerLine(4, 16)).toBe(2)
	})

	it('picks four measures for a busy line', () => {
		expect(autoMeasuresPerLine(5, 16)).toBe(4)
		expect(autoMeasuresPerLine(8, 16)).toBe(4)
	})

	it('picks eight measures for a very busy line', () => {
		expect(autoMeasuresPerLine(9, 16)).toBe(8)
	})

	it('gives a long lyric line more room', () => {
		expect(autoMeasuresPerLine(4, 40)).toBe(8)
	})

	it('never goes below two measures', () => {
		expect(autoMeasuresPerLine(1, 2)).toBe(2)
	})
})

describe('layoutLine', () => {
	it('puts two chords in each measure when asked for two', () => {
		const line = parseLineEntry('[C]あい[Am]うえお[F]かきくけ[G]こ')
		const laid = serializeSongLine(layoutLine(line, 2))
		expect(laid).toBe('|| [C]あい[Am]うえお | [F]かきくけ[G]こ ||')
	})

	it('gives each chord its own measure when asked for four', () => {
		const line = parseLineEntry('[C]あい[Am]うえお[F]かきくけ[G]こ')
		const laid = serializeSongLine(layoutLine(line, 4))
		expect(laid).toBe('|| [C]あい | [Am]うえお | [F]かきくけ | [G]こ ||')
	})

	it('repeats the last chord to fill measures beyond the chord count', () => {
		const line = parseLineEntry('[F]さし[C]すせ[G]そたちつ')
		const laid = serializeSongLine(layoutLine(line, 4))
		expect(laid).toBe('|| [F]さし | [C]すせ | [G]そたちつ | [G] ||')
	})

	it('keeps a leading chordless fragment in the first measure', () => {
		const line = parseLineEntry('め[F]もやゆ[G]よら')
		const laid = serializeSongLine(layoutLine(line, 2))
		expect(laid).toBe('|| め[F]もやゆ | [G]よら ||')
	})

	it('leaves a text-only line alone', () => {
		const line = parseLineEntry('just words')
		expect(layoutLine(line, 4)).toBe(line)
	})
})

describe('layoutBarlessLines', () => {
	it('lays out every bar-less line with the chosen measure count', () => {
		const result = layoutBarlessLines(sheet, { beatsPerMeasure: 4, measuresPerLine: 2 })
		expect(result.laidOutLines).toBe(2)
		expect(result.measureCount).toBe(4)
		expect(measureChords(result.content)).toEqual([
			['C', 'Am'], ['F', 'G'],
			['F', 'C'], ['G']
		])
		expect(measureHints(result.content)).toEqual(['あいうえお', 'かきくけこ', 'さしすせ', 'そたちつ'])
	})

	it('changes the measure count with the setting', () => {
		const two = layoutBarlessLines(sheet, { beatsPerMeasure: 4, measuresPerLine: 2 })
		const four = layoutBarlessLines(sheet, { beatsPerMeasure: 4, measuresPerLine: 4 })
		expect(two.measureCount).toBe(4)
		expect(four.measureCount).toBe(8)
		expect(measureChords(four.content)[3]).toEqual(['G'])
		expect(measureChords(four.content)[7]).toEqual(['G'])
	})

	it('keeps the time signature out of the layout so the caller owns it', () => {
		const result = layoutBarlessLines(sheet, { beatsPerMeasure: 3, measuresPerLine: 2 })
		expect(result.content).toContain('{time: 4/4}')
	})

	it('keeps lines that already carry bar lines unchanged', () => {
		const explicit = `{start_of_lines}
|| [C]one | [G]two ||
{end_of_lines}
`
		const result = layoutBarlessLines(explicit, { beatsPerMeasure: 4, measuresPerLine: 2 })
		expect(result.laidOutLines).toBe(0)
		expect(result.content).toBe(explicit)
		expect(measureChords(result.content)).toEqual([['C'], ['G']])
	})

	it('keeps a grid that has no lines unchanged', () => {
		const grid = `{start_of_grid}
|| C . . . | G . . . ||
{end_of_grid}
`
		const result = layoutBarlessLines(grid, { beatsPerMeasure: 4, measuresPerLine: 4 })
		expect(result.laidOutLines).toBe(0)
		expect(result.content).toBe(grid)
		expect(result.measureCount).toBe(2)
	})

	it('lays out only the bar-less lines of a mixed section', () => {
		const mixed = `{start_of_lines}
|| [C]one | [G]two ||
[Am]three[F]four[G]five[E]six
{end_of_lines}
`
		const result = layoutBarlessLines(mixed, { beatsPerMeasure: 4, measuresPerLine: 2 })
		expect(result.laidOutLines).toBe(1)
		expect(measureChords(result.content)).toEqual([['C'], ['G'], ['Am', 'F'], ['G', 'E']])
		expect(result.content).toContain('|| [C]one | [G]two ||')
	})

	it('round-trips the laid-out document without moving lyrics', () => {
		const laid = layoutBarlessLines(sheet, { beatsPerMeasure: 4, measuresPerLine: 2 }).content
		const again = layoutBarlessLines(laid, { beatsPerMeasure: 4, measuresPerLine: 2 })
		expect(again.laidOutLines).toBe(0)
		expect(again.content).toBe(laid)
		expect(measureHints(laid)).toEqual(['あいうえお', 'かきくけこ', 'さしすせ', 'そたちつ'])
	})
})
