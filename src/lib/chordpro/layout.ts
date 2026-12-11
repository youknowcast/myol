import type { GridCell, GridSection, LineToken, SongLine } from './types'
import { generateChordPro, parseChordProToExtended } from './parser'
import { linesToMeasures } from './lines'

/**
 * 1 行を何小節に組み直すか。`auto` は行のコード数と歌詞の長さから 2 / 4 / 8 を選ぶ。
 */
export type MeasuresPerLineSetting = 'auto' | 2 | 4 | 8

export interface LayoutOptions {
	beatsPerMeasure: number
	measuresPerLine: MeasuresPerLineSetting
}

export interface LayoutResult {
	content: string
	measureCount: number
	laidOutLines: number
}

interface LineGroup {
	cells: GridCell[]
	text: string
}

const SMALL_KANA = /[ぁぃぅぇぉゃゅょゎゕゖァィゥェォャュョヮヵヶ]/
const KANA = /[ぁ-ゖァ-ヺ]/
const JAPANESE_PUNCTUATION = /[\u3001-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/

/**
 * 歌詞の長さをモーラで数える。小書きのかなは直前の 1 モーラに含め、
 * 長音符は 1 モーラ、かな以外の文字は 0.5 モーラとして概算する
 * (漢字の読みは決められないため)。
 */
export function countMora(text: string): number {
	let mora = 0
	for (const char of text.normalize('NFKC')) {
		if (/\s/.test(char)) continue
		if (KANA.test(char)) {
			if (SMALL_KANA.test(char)) continue
			mora += 1
		} else if (char === 'ー' || char === '〜') {
			mora += 1
		} else if (JAPANESE_PUNCTUATION.test(char)) {
			continue
		} else {
			mora += 0.5
		}
	}
	return mora
}

/**
 * 1 行あたりの小節数の auto 規則。
 *
 * - コード 2 つで 1 小節を目安にする (`ceil(コード数 / 2)`)
 * - 歌詞 8 モーラで 1 小節を目安にする (`ceil(モーラ数 / 8)`)
 * - 上の 2 つを満たす最小の 2 / 4 / 8 を選ぶ
 *
 * 曲ごとに正解は変わるので当てにいかない。外したときに 1 行あたりの小節数を
 * 明示指定へ切り替えれば直ることを優先する。
 */
export function autoMeasuresPerLine(chordCount: number, moraCount: number): number {
	const byChords = Math.ceil(chordCount / 2)
	const byText = Math.ceil(moraCount / 8)
	const target = Math.max(byChords, byText, 2)
	if (target <= 2) return 2
	if (target <= 4) return 4
	return 8
}

function hasBar(line: SongLine): boolean {
	return line.tokens.some(token => token.kind === 'bar')
}

function splitGroups(line: SongLine): { leading: string; groups: LineGroup[] } {
	let leading = ''
	const groups: LineGroup[] = []
	for (const token of line.tokens) {
		if (token.kind === 'cell') {
			groups.push({ cells: [token.cell], text: '' })
		} else if (token.kind === 'text') {
			const last = groups[groups.length - 1]
			if (last) last.text += token.text
			else leading += token.text
		}
	}
	return { leading, groups }
}

function splitSizes(total: number, count: number): number[] {
	return Array.from({ length: count }, (_, index) => {
		if (index >= total) return 0
		return Math.floor(total / count) + (index < total % count ? 1 : 0)
	})
}

function repeatCell(groups: LineGroup[]): GridCell {
	for (let index = groups.length - 1; index >= 0; index -= 1) {
		for (let cellIndex = groups[index]!.cells.length - 1; cellIndex >= 0; cellIndex -= 1) {
			const cell = groups[index]!.cells[cellIndex]!
			if (cell.type === 'chord') return { ...cell }
		}
	}
	return { type: 'empty' }
}

/**
 * 小節線を持たない 1 行を、指定の小節数へ組み直す。
 * コードと歌詞の対応はそのままに、コードの切れ目で小節を区切る。
 * コードが小節数より少ないときは最後のコードを繰り返して埋める。
 */
export function layoutLine(line: SongLine, measuresPerLine: number): SongLine {
	const { leading, groups } = splitGroups(line)
	const count = Math.max(measuresPerLine, 1)
	if (groups.length === 0) return line

	const sizes = splitSizes(groups.length, count)
	const pad = repeatCell(groups)
	const tokens: LineToken[] = [{ kind: 'bar', bar: 'double' }]
	if (leading) tokens.push({ kind: 'text', text: leading })

	let groupIndex = 0
	for (let measure = 0; measure < count; measure += 1) {
		const size = sizes[measure] ?? 0
		if (size === 0) {
			tokens.push({ kind: 'cell', cell: { ...pad } })
		} else {
			for (let step = 0; step < size; step += 1) {
				const group = groups[groupIndex]!
				groupIndex += 1
				for (const cell of group.cells) tokens.push({ kind: 'cell', cell: { ...cell } })
				if (group.text) tokens.push({ kind: 'text', text: group.text })
			}
		}
		tokens.push({ kind: 'bar', bar: measure === count - 1 ? 'double' : 'single' })
	}

	return { tokens }
}

/**
 * 小節線を持たない行だけを、拍子と 1 行あたりの小節数で組み直す。
 * すでに小節線を持つ行と、行を持たない grid はそのまま残す。
 * 1 行も組み直さなかったときは入力の文字列をそのまま返す。
 */
export function layoutBarlessLines(content: string, options: LayoutOptions): LayoutResult {
	const parsed = parseChordProToExtended(content)
	let changed = false
	let laidOutLines = 0
	let measureCount = 0

	for (const section of parsed.sections) {
		if (section.content.kind !== 'grid') continue
		const grid = section.content as GridSection

		if (grid.lines?.some(line => line.tokens.length > 0 && !hasBar(line))) {
			const lines = grid.lines.map(line => {
				if (line.tokens.length === 0 || hasBar(line)) return line
				const { groups } = splitGroups(line)
				const text = line.tokens
					.filter(token => token.kind === 'text')
					.map(token => token.text)
					.join('')
				const count = options.measuresPerLine === 'auto'
					? autoMeasuresPerLine(groups.length, countMora(text))
					: options.measuresPerLine
				laidOutLines += 1
				return layoutLine(line, count)
			})
			grid.lines = lines
			grid.measures = linesToMeasures(lines, options.beatsPerMeasure).measures
			changed = true
		}

		measureCount += grid.measures.length
	}

	return {
		content: changed ? generateChordPro(parsed) : content,
		measureCount,
		laidOutLines
	}
}
