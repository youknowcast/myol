import { describe, it, expect } from 'vitest'
import {
	addMeasure,
	copyMeasure,
	deleteMeasure,
	clearLyrics,
	clearChords,
	swapMeasure,
	mergeLyrics,
	mergeMeasures,
	splitMeasure,
	reorderCells,
	moveCellWithinGrid,
	moveCellAcrossGrids,
	moveMeasureAcrossGrids,
	setLyricsHint,
	setCellValue
} from './measureOps'
import type { Measure } from './types'

function sample(): Measure[] {
	return [
		{
			cells: [{ type: 'chord', value: 'G' }, { type: 'empty' }],
			lyricsHint: 'one',
			startBar: 'repeatStart'
		},
		{
			cells: [{ type: 'chord', value: 'C' }, { type: 'empty' }],
			lyricsHint: 'two'
		},
		{
			cells: [{ type: 'chord', value: 'D' }],
			endBar: 'repeatEnd'
		}
	]
}

describe('addMeasure', () => {
	it('appends an empty measure at end without touching bars', () => {
		const next = addMeasure(sample(), 'end', null)
		expect(next.length).toBe(4)
		expect(next[3]!.cells).toEqual([{ type: 'empty' }])
		expect(next[0]!.startBar).toBe('repeatStart')
		expect(next[2]!.endBar).toBe('repeatEnd')
	})

	it('inserts before/after the anchor', () => {
		expect(addMeasure(sample(), 'before', 1)[1]!.cells).toEqual([{ type: 'empty' }])
		expect(addMeasure(sample(), 'after', 1)[2]!.cells).toEqual([{ type: 'empty' }])
	})

	it('is a no-op clone when anchor is null or out of range', () => {
		expect(addMeasure(sample(), 'after', null)).toEqual(sample())
		expect(addMeasure(sample(), 'after', 99)).toEqual(sample())
	})
})

describe('copyMeasure / deleteMeasure', () => {
	it('duplicates the measure including bars and lyricsHint', () => {
		const next = copyMeasure(sample(), 0)
		expect(next.length).toBe(4)
		expect(next[1]).toEqual(sample()[0])
	})

	it('deletes a measure with lyrics (allowed by spec)', () => {
		const next = deleteMeasure(sample(), 1)
		expect(next.length).toBe(2)
		expect(next.map(m => m.lyricsHint)).toEqual(['one', undefined])
	})

	it('refuses to delete the last measure', () => {
		const single: Measure[] = [{ cells: [{ type: 'chord', value: 'G' }] }]
		expect(deleteMeasure(single, 0)).toEqual(single)
	})
})

describe('clearLyrics / clearChords / swapMeasure / mergeLyrics', () => {
	it('clears only lyrics, keeping cells and bars', () => {
		const next = clearLyrics(sample(), 0)
		expect(next[0]!.lyricsHint).toBeUndefined()
		expect(next[0]!.startBar).toBe('repeatStart')
	})

	it('replaces cells with empties of same length', () => {
		const next = clearChords(sample(), 0)
		expect(next[0]!.cells).toEqual([{ type: 'empty' }, { type: 'empty' }])
		expect(next[0]!.lyricsHint).toBe('one')
	})

	it('swaps neighbours and is a no-op at the edge', () => {
		const next = swapMeasure(sample(), 0, 'right')
		expect(next[0]!.lyricsHint).toBe('two')
		expect(next[1]!.lyricsHint).toBe('one')
		expect(swapMeasure(sample(), 0, 'left')).toEqual(sample())
	})

	it('merges lyrics into the neighbour and clears the source', () => {
		const next = mergeLyrics(sample(), 1, 'left')
		expect(next[0]!.lyricsHint).toBe('one two')
		expect(next[1]!.lyricsHint).toBeUndefined()
	})
})

describe('setLyricsHint', () => {
	it('sets, replaces and clears the lyricsHint, preserving bars', () => {
		const withHint = setLyricsHint(sample(), 2, ' new words ')
		expect(withHint[2]!.lyricsHint).toBe('new words')
		expect(withHint[2]!.endBar).toBe('repeatEnd')
		const cleared = setLyricsHint(withHint, 2, '   ')
		expect(cleared[2]!.lyricsHint).toBeUndefined()
	})

	it('is a no-op clone for invalid index', () => {
		expect(setLyricsHint(sample(), 99, 'x')).toEqual(sample())
	})
})

describe('setCellValue', () => {
	it('changes a chord value in place, preserving measure and neighbours', () => {
		const next = setCellValue(sample(), 0, 0, 'Em')
		expect(next[0]!.cells[0]).toEqual({ type: 'chord', value: 'Em' })
		expect(next[0]!.cells[1]).toEqual({ type: 'empty' })
		expect(next[0]!.startBar).toBe('repeatStart')
	})

	it('trims the value and rejects an empty value', () => {
		expect(setCellValue(sample(), 0, 0, '  Am  ')[0]!.cells[0]).toEqual({ type: 'chord', value: 'Am' })
		expect(setCellValue(sample(), 0, 0, '   ')).toEqual(sample())
	})

	it('converts a chord to noChord for "/" and a noChord to a chord', () => {
		expect(setCellValue(sample(), 0, 0, '/')[0]!.cells[0]).toEqual({ type: 'noChord' })
		const fromNoChord = setCellValue([{ cells: [{ type: 'noChord' }] }], 0, 0, 'G')
		expect(fromNoChord[0]!.cells[0]).toEqual({ type: 'chord', value: 'G' })
	})

	it('does not edit empty or repeat cells', () => {
		expect(setCellValue(sample(), 0, 1, 'G')).toEqual(sample())
		const withRepeat: Measure[] = [{ cells: [{ type: 'repeat' }] }]
		expect(setCellValue(withRepeat, 0, 0, 'G')).toEqual(withRepeat)
	})

	it('is a no-op clone for invalid indices and does not mutate input', () => {
		const input = sample()
		expect(setCellValue(input, 99, 0, 'G')).toEqual(sample())
		expect(setCellValue(input, 0, 99, 'G')).toEqual(sample())
		setCellValue(input, 0, 0, 'Em')
		expect(input).toEqual(sample())
	})
})

describe('splitMeasure / mergeMeasures', () => {
	it('splits a measure at a cell boundary and keeps bars on the outer edges', () => {
		const next = splitMeasure(sample(), 0, 1)
		expect(next.length).toBe(4)
		expect(next[0]!.cells.map(c => c.type)).toEqual(['chord'])
		expect(next[0]!.startBar).toBe('repeatStart')
		expect(next[0]!.endBar).toBeUndefined()
		expect(next[1]!.cells.map(c => c.type)).toEqual(['empty'])
		expect(next[1]!.startBar).toBeUndefined()
	})

	it('splits a single-cell measure into the chord measure plus an empty measure', () => {
		const next = splitMeasure([{ cells: [{ type: 'chord', value: 'G' }], endBar: 'repeatEnd' }], 0, 1)
		expect(next.length).toBe(2)
		expect(next[0]!.cells).toEqual([{ type: 'chord', value: 'G' }])
		expect(next[1]!.cells).toEqual([{ type: 'empty' }])
		expect(next[1]!.endBar).toBe('repeatEnd')
	})

	it('splits English lyrics at the nearest word boundary', () => {
		const next = splitMeasure([{ cells: [{ type: 'chord', value: 'G' }, { type: 'chord', value: 'C' }], lyricsHint: 'one two' }], 0, 1)
		expect(next[0]!.lyricsHint).toBe('one')
		expect(next[1]!.lyricsHint).toBe('two')
	})

	it('keeps an English hint whole when there is no word boundary', () => {
		const next = splitMeasure([{ cells: [{ type: 'chord', value: 'G' }, { type: 'chord', value: 'C' }], lyricsHint: 'one' }], 0, 1)
		expect(next[0]!.lyricsHint).toBe('one')
		expect(next[1]!.lyricsHint).toBeUndefined()
	})

	it('splits Japanese lyrics by character position', () => {
		const next = splitMeasure([{ cells: [{ type: 'chord', value: 'G' }, { type: 'chord', value: 'C' }], lyricsHint: '夜空に消える' }], 0, 1)
		expect(next[0]!.lyricsHint).toBe('夜空に')
		expect(next[1]!.lyricsHint).toBe('消える')
	})

	it('merges adjacent measures and joins lyrics without a space between Japanese words', () => {
		const measures: Measure[] = [
			{ cells: [{ type: 'chord', value: 'G' }], lyricsHint: '夜空に' },
			{ cells: [{ type: 'chord', value: 'C' }], lyricsHint: '消える', endBar: 'repeatEnd' }
		]
		const next = mergeMeasures(measures, 0)
		expect(next.length).toBe(1)
		expect(next[0]!.cells.map(c => c.value)).toEqual(['G', 'C'])
		expect(next[0]!.lyricsHint).toBe('夜空に消える')
		expect(next[0]!.endBar).toBe('repeatEnd')
	})

	it('joins English lyrics with a space', () => {
		const next = mergeMeasures([
			{ cells: [{ type: 'chord', value: 'G' }], lyricsHint: 'one' },
			{ cells: [{ type: 'chord', value: 'C' }], lyricsHint: 'two' }
		], 0)
		expect(next[0]!.lyricsHint).toBe('one two')
	})

	it('is a no-op clone at the last measure or invalid index', () => {
		expect(mergeMeasures(sample(), 2)).toEqual(sample())
		expect(mergeMeasures(sample(), 99)).toEqual(sample())
		expect(splitMeasure(sample(), 99, 1)).toEqual(sample())
	})

	it('does not mutate its inputs', () => {
		const input = sample()
		splitMeasure(input, 0, 1)
		mergeMeasures(input, 0)
		expect(input).toEqual(sample())
	})
})

describe('reorderCells', () => {
	it('applies a permutation', () => {
		const next = reorderCells(sample(), 0, [1, 0])
		expect(next[0]!.cells.map(c => c.type)).toEqual(['empty', 'chord'])
	})

	it('rejects non-permutations', () => {
		expect(reorderCells(sample(), 0, [0, 0])).toEqual(sample())
		expect(reorderCells(sample(), 0, [0])).toEqual(sample())
		expect(reorderCells(sample(), 0, [0, 5])).toEqual(sample())
	})
})

describe('cell/measure moves', () => {
	it('moves a chord into the target empty slot within a grid', () => {
		const next = moveCellWithinGrid(sample(), {
			fromMeasureIndex: 0,
			toMeasureIndex: 1,
			sourceCellIndex: 0,
			newIndex: 1
		})
		expect(next[0]!.cells).toEqual([{ type: 'empty' }])
		expect(next[1]!.cells).toEqual([{ type: 'chord', value: 'C' }, { type: 'chord', value: 'G' }])
		expect(next[0]!.startBar).toBe('repeatStart')
	})

	it('refuses to move an empty cell', () => {
		const next = moveCellWithinGrid(sample(), {
			fromMeasureIndex: 0,
			toMeasureIndex: 1,
			sourceCellIndex: 1,
			newIndex: 0
		})
		expect(next).toEqual(sample())
	})

	it('moves a cell across grids, refilling an emptied source measure', () => {
		const from: Measure[] = [{ cells: [{ type: 'chord', value: 'Am' }], lyricsHint: 'solo' }]
		const to = sample()
		const result = moveCellAcrossGrids(from, to, {
			fromMeasureIndex: 0,
			toMeasureIndex: 2,
			sourceCellIndex: 0,
			newIndex: 0
		})
		expect(result).not.toBeNull()
		expect(result!.from[0]!.cells).toEqual([{ type: 'empty' }])
		expect(result!.from[0]!.lyricsHint).toBe('solo')
		expect(result!.to[2]!.cells.map(c => c.value)).toEqual(['Am', 'D'])
		expect(result!.to[2]!.endBar).toBe('repeatEnd')
	})

	it('moves a measure across grids preserving bars, refilling the source', () => {
		const from: Measure[] = [{ cells: [{ type: 'chord', value: 'Am' }], startBar: 'repeatStart' }]
		const to = sample()
		const result = moveMeasureAcrossGrids(from, to, 0, true)
		expect(result!.from[0]!.cells).toEqual([{ type: 'empty' }])
		expect(result!.to.length).toBe(4)
		expect(result!.to[0]!.startBar).toBe('repeatStart')
		expect(result!.to[0]!.cells[0]!.value).toBe('Am')
	})

	it('does not mutate its inputs', () => {
		const input = sample()
		moveCellWithinGrid(input, { fromMeasureIndex: 0, toMeasureIndex: 1, sourceCellIndex: 0, newIndex: 0 })
		expect(input).toEqual(sample())
	})
})
