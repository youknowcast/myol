import { describe, it, expect } from 'vitest'
import {
	parseSongLine,
	parseRhythmRow,
	parseLineEntry,
	serializeSongLine,
	linesToMeasures,
	measuresToLines
} from './lines'
import type { Measure } from './types'

describe('parseSongLine', () => {
	it('tokenizes chords, text and bars in reading order', () => {
		const line = parseSongLine('| [C]Amazing [G]grace | how [Am]sweet |')
		expect(line.tokens).toEqual([
			{ kind: 'bar', bar: 'single' },
			{ kind: 'cell', cell: { type: 'chord', value: 'C' } },
			{ kind: 'text', text: 'Amazing ' },
			{ kind: 'cell', cell: { type: 'chord', value: 'G' } },
			{ kind: 'text', text: 'grace ' },
			{ kind: 'bar', bar: 'single' },
			{ kind: 'text', text: 'how ' },
			{ kind: 'cell', cell: { type: 'chord', value: 'Am' } },
			{ kind: 'text', text: 'sweet ' },
			{ kind: 'bar', bar: 'single' }
		])
	})

	it('reads special cells and repeat bars', () => {
		const line = parseSongLine('|: [C][/][.][%] :|')
		expect(line.tokens).toEqual([
			{ kind: 'bar', bar: 'repeatStart' },
			{ kind: 'cell', cell: { type: 'chord', value: 'C' } },
			{ kind: 'cell', cell: { type: 'noChord' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'cell', cell: { type: 'repeat', value: '%' } },
			{ kind: 'bar', bar: 'repeatEnd' }
		])
	})

	it('trims edge whitespace and keeps an unclosed bracket as text', () => {
		expect(parseSongLine('  [C]la  ').tokens).toEqual([
			{ kind: 'cell', cell: { type: 'chord', value: 'C' } },
			{ kind: 'text', text: 'la' }
		])
		expect(parseSongLine('[C broken').tokens).toEqual([
			{ kind: 'text', text: '[C broken' }
		])
	})

	it('keeps full-width bars as literal text', () => {
		const line = parseSongLine('[C]a ｜ b')
		expect(line.tokens).toEqual([
			{ kind: 'cell', cell: { type: 'chord', value: 'C' } },
			{ kind: 'text', text: 'a ｜ b' }
		])
	})
})

describe('parseRhythmRow', () => {
	it('tokenizes a chord-only row', () => {
		expect(parseRhythmRow('|| C . . . | G . . . ||').tokens).toEqual([
			{ kind: 'bar', bar: 'double' },
			{ kind: 'cell', cell: { type: 'chord', value: 'C' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'bar', bar: 'single' },
			{ kind: 'cell', cell: { type: 'chord', value: 'G' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'cell', cell: { type: 'empty' } },
			{ kind: 'bar', bar: 'double' }
		])
	})
})

describe('serializeSongLine', () => {
	it('round-trips a lyric line through parse and serialize', () => {
		const once = parseSongLine('| [C]Amazing [G]grace | how [Am]sweet |')
		const twice = parseSongLine(serializeSongLine(once))
		expect(twice).toEqual(once)
	})

	it('writes a text-free line as a rhythm row', () => {
		const line = parseRhythmRow('|| C . . . | G . . . ||')
		expect(serializeSongLine(line)).toBe('|| C . . . | G . . . ||')
	})

	it('escapes characters that would become syntax', () => {
		const text = serializeSongLine({ tokens: [{ kind: 'text', text: 'a | b [c]' }] })
		expect(text).toContain('｜')
		expect(text).toContain('［c］')
		expect(parseLineEntry(text).tokens).toEqual([{ kind: 'text', text: 'a ｜ b ［c］' }])
	})
})

describe('parseLineEntry', () => {
	it('classifies lyric, rhythm and text lines', () => {
		expect(parseLineEntry('| [C]a |').tokens[0]).toEqual({ kind: 'bar', bar: 'single' })
		expect(parseLineEntry('|| C . . . ||').tokens[0]).toEqual({ kind: 'bar', bar: 'double' })
		expect(parseLineEntry('just words').tokens).toEqual([{ kind: 'text', text: 'just words' }])
	})
})

describe('linesToMeasures', () => {
	it('derives one measure per bar-delimited span with lyrics and cells', () => {
		const line = parseSongLine('| [C]one [.] | [G]two |')
		const { measures } = linesToMeasures([line], 4)
		expect(measures).toEqual([
			{ cells: [{ type: 'chord', value: 'C' }, { type: 'empty' }], lyricsHint: 'one' },
			{ cells: [{ type: 'chord', value: 'G' }], lyricsHint: 'two' }
		])
	})

	it('splits a barless line every beatsPerMeasure cells', () => {
		const line = parseSongLine('[C]a [G]b [Am]c [F]d [C]e [G]f')
		const { measures } = linesToMeasures([line], 4)
		expect(measures.length).toBe(2)
		expect(measures[0]!.cells.map(cell => cell.value)).toEqual(['C', 'G', 'Am', 'F'])
		expect(measures[1]!.cells.map(cell => cell.value)).toEqual(['C', 'G'])
		expect(measures[0]!.lyricsHint).toBe('a b c d e f')
		expect(measures[1]!.lyricsHint).toBeUndefined()
	})

	it('carries repeat bars to measure boundaries', () => {
		const line = parseSongLine('|: [C]a | [G]b :|')
		const { measures } = linesToMeasures([line], 4)
		expect(measures[0]!.startBar).toBe('repeatStart')
		expect(measures[1]!.endBar).toBe('repeatEnd')
	})

	it('adds a text-only line to the previous measure hint', () => {
		const lines = [parseSongLine('| [C]first |'), parseLineEntry('continuation')]
		const { measures } = linesToMeasures(lines, 4)
		expect(measures.length).toBe(1)
		expect(measures[0]!.lyricsHint).toBe('first continuation')
	})

	it('ignores empty spans between adjacent bars', () => {
		const line = parseSongLine('|| [C]a || || [G]b ||')
		const { measures } = linesToMeasures([line], 4)
		expect(measures.length).toBe(2)
		expect(measures.map(measure => measure.lyricsHint)).toEqual(['a', 'b'])
	})
})

function stripEmptyCells(measures: Measure[]): Measure[] {
	return measures.map(measure => ({
		...measure,
		cells: measure.lyricsHint
			? measure.cells.filter(cell => cell.type !== 'empty')
			: measure.cells
	}))
}

describe('measuresToLines', () => {
	it('migrates a 1-cell-per-measure grid without losing content', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'C' }], lyricsHint: 'one' },
			{ cells: [{ type: 'chord', value: 'G' }], lyricsHint: 'two' },
			{ cells: [{ type: 'chord', value: 'Am' }] }
		]
		const lines = measuresToLines(measures, 2)
		expect(lines.length).toBe(2)
		expect(linesToMeasures(lines, 4).measures).toEqual(measures)
	})

	it('keeps rhythm cells, no-chord, repeats and bars for instrumental measures', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'C' }, { type: 'empty' }, { type: 'noChord' }, { type: 'repeat' }], startBar: 'repeatStart' },
			{ cells: [{ type: 'chord', value: 'G' }], endBar: 'repeatEnd' }
		]
		const lines = measuresToLines(measures)
		expect(linesToMeasures(lines, 4).measures).toEqual(measures)
	})

	it('drops empty spacers only in measures that carry lyrics', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'C' }, { type: 'empty' }, { type: 'empty' }, { type: 'empty' }], lyricsHint: 'line' },
			{ cells: [{ type: 'chord', value: 'G' }, { type: 'empty' }], endBar: 'barEnd' }
		]
		const lines = measuresToLines(measures)
		const derived = linesToMeasures(lines, 4).measures
		expect(derived[0]!.cells).toEqual([{ type: 'chord', value: 'C' }])
		expect(derived[0]!.lyricsHint).toBe('line')
		expect(derived[1]!.cells).toEqual([{ type: 'chord', value: 'G' }, { type: 'empty' }])
		expect(derived[1]!.endBar).toBe('barEnd')
	})

	it('preserves bar types across a migration round trip', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'C' }], startBar: 'repeatStart' },
			{ cells: [{ type: 'chord', value: 'G' }], endBar: 'repeatEnd' },
			{ cells: [{ type: 'chord', value: 'Am' }], endBar: 'barEnd' }
		]
		const derived = linesToMeasures(measuresToLines(measures), 4).measures
		expect(stripEmptyCells(derived)).toEqual(measures)
	})

	it('keeps an empty-cells measure as a placeholder beat', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'C' }] },
			{ cells: [] },
			{ cells: [{ type: 'chord', value: 'G' }] }
		]
		const derived = linesToMeasures(measuresToLines(measures), 4).measures
		expect(derived.length).toBe(3)
		expect(derived[1]!.cells).toEqual([{ type: 'empty' }])
	})
})
