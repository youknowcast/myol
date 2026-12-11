import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useChordProEditorStore } from './chordproEditor'
import { parseLineEntry } from '@/lib/chordpro/lines'
import type { GridSection } from '@/lib/chordpro/types'

const CONTENT = `{title: Test}
{artist: A}
{time: 4/4}

{start_of_grid label="One"}
{lyrics_hint: la | li}
|: G . | C . :|
{end_of_grid}

{start_of_grid label="Two"}
|| Am . | F . ||
{end_of_grid}
`

function grid(store: ReturnType<typeof useChordProEditorStore>, sectionIndex: number): GridSection {
	return store.document!.sections[sectionIndex]!.content as GridSection
}

describe('chordproEditor store', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
	})

	it('loads and serializes a document', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		expect(store.gridSections.length).toBe(2)
		const out = store.serialize()
		expect(out).toContain('{lyrics_hint: la | li}')
		expect(out).toContain('|: G . | C . :|')
	})

	it('updates metadata directly on the document', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.updateMetadata({ title: 'New', artist: 'B', key: 'G', capo: 2, tempo: 100, time: '3/4' })
		const out = store.serialize()
		expect(out).toContain('{title: New}')
		expect(out).toContain('{key: G}')
		expect(out).toContain('{capo: 2}')
		expect(out).toContain('{tempo: 100}')
		expect(out).toContain('{time: 3/4}')
	})

	it('adds/deletes/swaps measures preserving bars', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.addMeasure(0, 'after', 0)
		expect(grid(store, 0).measures.length).toBe(3)
		expect(grid(store, 0).measures[0]!.startBar).toBe('repeatStart')
		expect(grid(store, 0).measures[2]!.endBar).toBe('repeatEnd')
		store.deleteMeasure(0, 1)
		expect(grid(store, 0).measures.length).toBe(2)
		store.swapMeasure(0, 0, 'right')
		expect(grid(store, 0).measures[1]!.startBar).toBe('repeatStart')
	})

	it('is a no-op on invalid indices and non-grid sections', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		const before = JSON.parse(JSON.stringify(store.document))
		store.addMeasure(99, 'end', null)
		store.deleteMeasure(0, 99)
		store.moveCell({ fromSectionIndex: 0, toSectionIndex: 99, fromMeasureIndex: 0, toMeasureIndex: 0, sourceCellIndex: 0, newIndex: 0 })
		expect(JSON.parse(JSON.stringify(store.document))).toEqual(before)
	})

	it('moves a cell across sections in one action', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.moveCell({
			fromSectionIndex: 0,
			toSectionIndex: 1,
			fromMeasureIndex: 0,
			toMeasureIndex: 0,
			sourceCellIndex: 0,
			newIndex: 1
		})
		expect(grid(store, 0).measures[0]!.cells.map(c => c.type)).toEqual(['empty'])
		expect(grid(store, 1).measures[0]!.cells.map(c => c.value)).toEqual(['Am', 'G'])
	})

	it('moves a measure to the next section head, preserving bars', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.moveMeasureAcrossSections(0, 1, 0)
		expect(grid(store, 0).measures.length).toBe(1)
		expect(grid(store, 1).measures.length).toBe(3)
		expect(grid(store, 1).measures[0]!.startBar).toBe('repeatStart')
		expect(grid(store, 1).measures[0]!.lyricsHint).toBe('la')
	})

	it('auto-assigns chord-only lyrics lines into grids', () => {
		const store = useChordProEditorStore()
		store.loadDocument(`{start_of_verse}
[C]hello [G]world
{end_of_verse}
`)
		store.autoAssign(4)
		expect(store.gridSections.length).toBeGreaterThan(0)
	})

	it('edits a grid cell value and serializes it', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.setCellValue(0, 0, 0, 'Em')
		expect(grid(store, 0).measures[0]!.cells[0]).toEqual({ type: 'chord', value: 'Em' })
		expect(store.serialize()).toContain('|: Em . | C . :|')
	})

	it('ignores setCellValue on a non-grid section', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		const before = JSON.parse(JSON.stringify(store.document))
		store.setCellValue(99, 0, 0, 'Em')
		expect(JSON.parse(JSON.stringify(store.document))).toEqual(before)
	})

	it('sets a lyricsHint on a measure and serializes it', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.setLyricsHint(1, 0, 'inserted words')
		expect(grid(store, 1).measures[0]!.lyricsHint).toBe('inserted words')
		expect(store.serialize()).toContain('{lyrics_hint: inserted words')
	})

	it('round-trips document through serialize/loadDocument without change (mode-switch contract)', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.addMeasure(0, 'end', null)
		store.mergeLyrics(0, 1, 'left')
		const text = store.serialize()
		const before = JSON.parse(JSON.stringify(store.document))
		store.loadDocument(text)
		expect(JSON.parse(JSON.stringify(store.document))).toEqual(before)
		expect(store.serialize()).toBe(text)
	})

	it('applies metadata at save time without disturbing grid content (save contract)', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		const gridBefore = JSON.parse(JSON.stringify(grid(store, 0)))
		store.updateMetadata({ title: 'Saved', artist: 'X', key: 'D', capo: 1, tempo: 88, time: '4/4' })
		const reparsed = useChordProEditorStore()
		reparsed.loadDocument(store.serialize())
		expect(reparsed.document!.title).toBe('Saved')
		expect(JSON.parse(JSON.stringify(grid(reparsed, 0)))).toEqual(gridBefore)
	})

	it('undoes and redoes a measure edit', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		expect(store.canUndo).toBe(false)

		store.setCellValue(0, 0, 0, 'Em')
		expect(store.canUndo).toBe(true)
		expect(grid(store, 0).measures[0]!.cells[0]).toEqual({ type: 'chord', value: 'Em' })

		store.undo()
		expect(grid(store, 0).measures[0]!.cells[0]).toEqual({ type: 'chord', value: 'G' })
		expect(store.canRedo).toBe(true)

		store.redo()
		expect(grid(store, 0).measures[0]!.cells[0]).toEqual({ type: 'chord', value: 'Em' })
		expect(store.canRedo).toBe(false)
	})

	it('does not record history for a no-op action', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.deleteMeasure(0, 99)
		store.setCellValue(0, 0, 0, '   ')
		expect(store.canUndo).toBe(false)
	})

	it('undoes a cross-section cell move in one step', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.moveCell({
			fromSectionIndex: 0,
			toSectionIndex: 1,
			fromMeasureIndex: 0,
			toMeasureIndex: 0,
			sourceCellIndex: 0,
			newIndex: 1
		})
		expect(grid(store, 0).measures[0]!.cells.map(c => c.type)).toEqual(['empty'])
		store.undo()
		expect(grid(store, 0).measures[0]!.cells.map(c => c.type)).toEqual(['chord', 'empty'])
		expect(grid(store, 1).measures[0]!.cells.map(c => c.type)).toEqual(['chord', 'empty'])
	})

	it('clears history when a document is loaded', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.addMeasure(0, 'end', null)
		expect(store.canUndo).toBe(true)
		store.loadDocument(CONTENT)
		expect(store.canUndo).toBe(false)
		expect(store.canRedo).toBe(false)
	})

	it('splits and merges measures through the store', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		const before = grid(store, 0).measures.length
		store.splitMeasure(0, 0, 1)
		expect(grid(store, 0).measures.length).toBe(before + 1)
		store.mergeMeasures(0, 0)
		expect(grid(store, 0).measures.length).toBe(before)
		store.undo()
		expect(grid(store, 0).measures.length).toBe(before + 1)
	})

	it('stores line edits, derives measures and saves as a line section', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.setSectionLines(0, [parseLineEntry('| [C]one | [G]two |')], 4)

		const edited = grid(store, 0)
		expect(edited.lines?.length).toBe(1)
		expect(edited.measures.map(measure => measure.lyricsHint)).toEqual(['one', 'two'])
		expect(store.serialize()).toContain('{start_of_lines')
	})

	it('drops the line model when a cell is edited afterwards', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		store.setSectionLines(0, [parseLineEntry('| [C]one | [G]two |')], 4)
		store.setCellValue(0, 0, 0, 'Am')

		expect(grid(store, 0).lines).toBeUndefined()
		expect(grid(store, 0).measures[0]!.cells[0]).toEqual({ type: 'chord', value: 'Am' })
		expect(store.serialize()).toContain('{start_of_grid')
	})

	it('undoes a line edit in one step and restores the grid model', () => {
		const store = useChordProEditorStore()
		store.loadDocument(CONTENT)
		const before = JSON.parse(JSON.stringify(grid(store, 0)))
		store.setSectionLines(0, [parseLineEntry('| [C]one | [G]two |')], 4)
		store.undo()
		expect(JSON.parse(JSON.stringify(grid(store, 0)))).toEqual(before)
	})

	it('ignores line edits on a non-grid section', () => {
		const store = useChordProEditorStore()
		store.loadDocument(`{start_of_tab}\ne|--0--|\n{end_of_tab}`)
		const before = JSON.parse(JSON.stringify(store.document))
		store.setSectionLines(0, [parseLineEntry('| [C]one |')], 4)
		expect(JSON.parse(JSON.stringify(store.document))).toEqual(before)
	})
})
