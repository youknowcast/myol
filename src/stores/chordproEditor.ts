/**
 * ChordPro Editor Store
 * 編集の唯一の Source of Truth。全ミューテーションはここを経由する。
 * parse/generate は loadDocument / serialize / autoAssign のみで実行される。
 */

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
	generateChordPro,
	parseChordProToExtended,
	autoAssignMeasures as applyAutoAssignMeasures
} from '@/lib/chordpro/parser'
import {
	addMeasure as opAddMeasure,
	copyMeasure as opCopyMeasure,
	deleteMeasure as opDeleteMeasure,
	clearLyrics as opClearLyrics,
	clearChords as opClearChords,
	swapMeasure as opSwapMeasure,
	mergeLyrics as opMergeLyrics,
	mergeMeasures as opMergeMeasures,
	splitMeasure as opSplitMeasure,
	reorderCells as opReorderCells,
	moveCellWithinGrid,
	moveCellAcrossGrids,
	moveMeasureAcrossGrids,
	setLyricsHint as opSetLyricsHint,
	setCellValue as opSetCellValue
} from '@/lib/chordpro/measureOps'
import type { ParsedSong, GridSection, Measure, SongLine } from '@/lib/chordpro/types'
import { linesToMeasures } from '@/lib/chordpro/lines'

export interface MoveCellActionPayload {
	fromSectionIndex: number
	toSectionIndex: number
	fromMeasureIndex: number
	toMeasureIndex: number
	sourceCellIndex: number
	newIndex: number | null
}

export interface SongMetadataInput {
	title: string
	artist: string
	key?: string
	capo?: number
	tempo?: number
	time?: string
}

const MAX_HISTORY = 50

function cloneDocument(document: ParsedSong): ParsedSong {
	return JSON.parse(JSON.stringify(document)) as ParsedSong
}

export const useChordProEditorStore = defineStore('chordproEditor', () => {
	// State
	const document = ref<ParsedSong | null>(null)
	const historyPast = ref<ParsedSong[]>([])
	const historyFuture = ref<ParsedSong[]>([])

	// Getters
	const sections = computed(() => document.value?.sections ?? [])

	const gridSections = computed(() =>
		sections.value
			.map((section, index) => ({ section, index }))
			.filter(({ section }) => section.content.kind === 'grid')
	)

	const canUndo = computed(() => historyPast.value.length > 0)
	const canRedo = computed(() => historyFuture.value.length > 0)

	// Internal helpers
	function gridAt(sectionIndex: number): GridSection | null {
		const section = document.value?.sections[sectionIndex]
		if (!section || section.content.kind !== 'grid') return null
		return section.content as GridSection
	}

	function setGridMeasures(sectionIndex: number, measures: Measure[]) {
		const grid = gridAt(sectionIndex)
		if (!grid || !document.value) return
		// セル編集は lines を更新できないので、行モデルを捨てて measures を正とする
		document.value.sections[sectionIndex]!.content = { kind: 'grid', shape: grid.shape, measures }
	}

	function setSectionLines(sectionIndex: number, lines: SongLine[], beatsPerMeasure: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		const measures = linesToMeasures(lines, beatsPerMeasure).measures
		commit(() => {
			document.value!.sections[sectionIndex]!.content = {
				kind: 'grid',
				shape: grid.shape,
				measures,
				lines
			}
		})
	}

	// 変更が実際に起きたときだけ snapshot を積む。no-op で undo が空振りしない。
	function commit(action: () => void) {
		if (!document.value) return
		const before = cloneDocument(document.value)
		action()
		if (!document.value) return
		if (JSON.stringify(before) === JSON.stringify(document.value)) return
		historyPast.value.push(before)
		if (historyPast.value.length > MAX_HISTORY) historyPast.value.shift()
		historyFuture.value = []
	}

	function undo() {
		const previous = historyPast.value.pop()
		if (!previous || !document.value) return
		historyFuture.value.push(cloneDocument(document.value))
		document.value = previous
	}

	function redo() {
		const next = historyFuture.value.pop()
		if (!next || !document.value) return
		historyPast.value.push(cloneDocument(document.value))
		document.value = next
	}

	// Document actions
	function loadDocument(content: string) {
		document.value = parseChordProToExtended(content)
		historyPast.value = []
		historyFuture.value = []
	}

	function serialize(): string {
		if (!document.value) return ''
		return generateChordPro(document.value)
	}

	function updateMetadata(meta: SongMetadataInput) {
		if (!document.value) return
		document.value.title = meta.title
		document.value.artist = meta.artist
		document.value.key = meta.key || undefined
		document.value.capo = Number.isFinite(meta.capo) ? meta.capo : undefined
		document.value.tempo = Number.isFinite(meta.tempo) ? meta.tempo : undefined
		document.value.time = meta.time || undefined
	}

	function autoAssign(beatsPerMeasure: number) {
		if (!document.value) return
		commit(() => {
			document.value = applyAutoAssignMeasures(document.value!, beatsPerMeasure)
		})
	}

	// Section actions
	function updateSectionLabel(index: number, label: string | undefined) {
		if (!document.value || !document.value.sections[index]) return
		commit(() => {
			document.value!.sections[index]!.label = label
		})
	}

	function addGridSection(afterIndex?: number, label?: string) {
		if (!document.value) return
		commit(() => {
			const newSection = {
				type: 'grid' as const,
				label,
				content: {
					kind: 'grid' as const,
					measures: [{ cells: [{ type: 'empty' as const }] }]
				}
			}
			const insertIndex = afterIndex !== undefined ? afterIndex + 1 : document.value!.sections.length
			document.value!.sections.splice(insertIndex, 0, newSection)
		})
	}

	function removeSection(index: number) {
		if (!document.value) return
		if (index < 0 || index >= document.value.sections.length) return
		commit(() => {
			document.value!.sections.splice(index, 1)
		})
	}

	function moveSection(index: number, direction: 'up' | 'down') {
		if (!document.value) return
		const targetIndex = direction === 'up' ? index - 1 : index + 1
		if (targetIndex < 0 || targetIndex >= document.value.sections.length) return
		commit(() => {
			const list = document.value!.sections
			const temp = list[index]
			list[index] = list[targetIndex]!
			list[targetIndex] = temp!
		})
	}

	function splitGridSection(index: number, measureIndex: number, label?: string) {
		const grid = gridAt(index)
		if (!grid) return
		if (measureIndex < 0 || measureIndex >= grid.measures.length - 1) return

		commit(() => {
			const leftMeasures = grid.measures.slice(0, measureIndex + 1)
			const rightMeasures = grid.measures.slice(measureIndex + 1)

			document.value!.sections[index]!.content = { kind: 'grid', shape: grid.shape, measures: leftMeasures }
			document.value!.sections.splice(index + 1, 0, {
				type: 'grid' as const,
				label,
				content: { kind: 'grid' as const, shape: grid.shape, measures: rightMeasures }
			})
		})
	}

	// Measure actions（不正インデックスは no-op）
	function addMeasure(sectionIndex: number, position: 'end' | 'before' | 'after', anchorIndex: number | null) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opAddMeasure(grid.measures, position, anchorIndex)))
	}

	function copyMeasure(sectionIndex: number, measureIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opCopyMeasure(grid.measures, measureIndex)))
	}

	function deleteMeasure(sectionIndex: number, measureIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opDeleteMeasure(grid.measures, measureIndex)))
	}

	function splitMeasure(sectionIndex: number, measureIndex: number, atCellIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opSplitMeasure(grid.measures, measureIndex, atCellIndex)))
	}

	function mergeMeasures(sectionIndex: number, measureIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opMergeMeasures(grid.measures, measureIndex)))
	}

	function clearLyrics(sectionIndex: number, measureIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opClearLyrics(grid.measures, measureIndex)))
	}

	function setLyricsHint(sectionIndex: number, measureIndex: number, lyricsHint: string) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opSetLyricsHint(grid.measures, measureIndex, lyricsHint)))
	}

	function setCellValue(sectionIndex: number, measureIndex: number, cellIndex: number, value: string) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opSetCellValue(grid.measures, measureIndex, cellIndex, value)))
	}

	function clearChords(sectionIndex: number, measureIndex: number) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opClearChords(grid.measures, measureIndex)))
	}

	function swapMeasure(sectionIndex: number, measureIndex: number, direction: 'left' | 'right') {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opSwapMeasure(grid.measures, measureIndex, direction)))
	}

	function mergeLyrics(sectionIndex: number, sourceIndex: number, direction: 'left' | 'right') {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opMergeLyrics(grid.measures, sourceIndex, direction)))
	}

	function reorderCells(sectionIndex: number, measureIndex: number, newOrder: number[]) {
		const grid = gridAt(sectionIndex)
		if (!grid) return
		commit(() => setGridMeasures(sectionIndex, opReorderCells(grid.measures, measureIndex, newOrder)))
	}

	function moveCell(payload: MoveCellActionPayload) {
		if (payload.fromSectionIndex === payload.toSectionIndex) {
			const grid = gridAt(payload.fromSectionIndex)
			if (!grid) return
			commit(() => setGridMeasures(payload.fromSectionIndex, moveCellWithinGrid(grid.measures, payload)))
			return
		}
		const fromGrid = gridAt(payload.fromSectionIndex)
		const toGrid = gridAt(payload.toSectionIndex)
		if (!fromGrid || !toGrid) return
		const result = moveCellAcrossGrids(fromGrid.measures, toGrid.measures, payload)
		if (!result) return
		commit(() => {
			setGridMeasures(payload.fromSectionIndex, result.from)
			setGridMeasures(payload.toSectionIndex, result.to)
		})
	}

	function moveMeasureAcrossSections(fromSectionIndex: number, toSectionIndex: number, fromMeasureIndex: number) {
		if (fromSectionIndex === toSectionIndex) return
		const fromGrid = gridAt(fromSectionIndex)
		const toGrid = gridAt(toSectionIndex)
		if (!fromGrid || !toGrid) return
		const insertAtStart = toSectionIndex > fromSectionIndex
		const result = moveMeasureAcrossGrids(fromGrid.measures, toGrid.measures, fromMeasureIndex, insertAtStart)
		if (!result) return
		commit(() => {
			setGridMeasures(fromSectionIndex, result.from)
			setGridMeasures(toSectionIndex, result.to)
		})
	}

	return {
		// State
		document,
		// Getters
		sections,
		gridSections,
		canUndo,
		canRedo,
		// Document
		loadDocument,
		serialize,
		updateMetadata,
		autoAssign,
		undo,
		redo,
		// Sections
		updateSectionLabel,
		addGridSection,
		removeSection,
		moveSection,
		splitGridSection,
		// Measures
		addMeasure,
		copyMeasure,
		deleteMeasure,
		splitMeasure,
		mergeMeasures,
		setSectionLines,
		clearLyrics,
		setLyricsHint,
		setCellValue,
		clearChords,
		swapMeasure,
		mergeLyrics,
		reorderCells,
		moveCell,
		moveMeasureAcrossSections
	}
})
