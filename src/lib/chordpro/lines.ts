import type { BarType, GridCell, LineToken, Measure, SongLine } from './types'

const BAR_GLYPHS: Record<BarType, string> = {
	single: '|',
	double: '||',
	repeatStart: '|:',
	repeatEnd: ':|',
	repeatBoth: ':|:',
	end: '|.'
}

const BAR_TOKENS: { glyph: string; bar: BarType }[] = [
	{ glyph: ':|:', bar: 'repeatBoth' },
	{ glyph: ':|', bar: 'repeatEnd' },
	{ glyph: '|.', bar: 'end' },
	{ glyph: '|:', bar: 'repeatStart' },
	{ glyph: '||', bar: 'double' },
	{ glyph: '|', bar: 'single' }
]

const MEASURES_PER_LINE = 4

function matchBar(text: string, index: number): { length: number; bar: BarType } | null {
	for (const token of BAR_TOKENS) {
		if (text.startsWith(token.glyph, index)) {
			return { length: token.glyph.length, bar: token.bar }
		}
	}
	return null
}

function cellFromGlyph(glyph: string): GridCell {
	if (glyph === '/') return { type: 'noChord' }
	if (glyph === '.') return { type: 'empty' }
	if (glyph === '%' || glyph === '%%') return { type: 'repeat', value: glyph }
	return { type: 'chord', value: glyph }
}

function cellToGlyph(cell: GridCell): string {
	switch (cell.type) {
		case 'noChord': return '/'
		case 'empty': return '.'
		case 'repeat': return cell.value || '%'
		case 'chord': return cell.value || ''
	}
}

function pushText(tokens: LineToken[], text: string) {
	if (!text) return
	const last = tokens[tokens.length - 1]
	if (last?.kind === 'text') {
		last.text += text
	} else {
		tokens.push({ kind: 'text', text })
	}
}

/**
 * 歌詞行 `| [C]Amazing [G]grace | ... |` を token 列にする。
 * `[...]` の中が `/` `.` `%` のときはセル種別、それ以外はコード。
 */
export function parseSongLine(raw: string): SongLine {
	const line = raw.trim()
	const tokens: LineToken[] = []
	let index = 0

	while (index < line.length) {
		const char = line[index]!
		if (char === '[') {
			const close = line.indexOf(']', index + 1)
			if (close < 0) {
				pushText(tokens, line.slice(index))
				break
			}
			tokens.push({ kind: 'cell', cell: cellFromGlyph(line.slice(index + 1, close).trim()) })
			index = close + 1
			continue
		}

		const bar = matchBar(line, index)
		if (bar) {
			tokens.push({ kind: 'bar', bar: bar.bar })
			index += bar.length
			while (line[index] === ' ') index += 1
			continue
		}

		let end = index
		while (end < line.length && line[end] !== '[' && !matchBar(line, end)) end += 1
		pushText(tokens, line.slice(index, end))
		index = end
	}

	trimEdgeText(tokens)
	return { tokens }
}

/**
 * テキストを持たない小節行 `|| C . . . | G . . . ||` を token 列にする。
 */
export function parseRhythmRow(raw: string): SongLine {
	const tokens: LineToken[] = []
	for (const token of raw.trim().split(/\s+/)) {
		if (!token) continue
		const bar = matchBar(token, 0)
		if (bar && bar.length === token.length) {
			tokens.push({ kind: 'bar', bar: bar.bar })
		} else {
			tokens.push({ kind: 'cell', cell: cellFromGlyph(token) })
		}
	}
	return { tokens }
}

/**
 * `{start_of_lines}` 内の 1 行を解釈する。
 * `[` を含めば歌詞行、`|` を含めば小節だけの行、それ以外はテキスト行。
 */
export function parseLineEntry(line: string): SongLine {
	if (line.includes('[')) return parseSongLine(line)
	if (line.includes('|')) return parseRhythmRow(line)
	return { tokens: line ? [{ kind: 'text', text: line }] : [] }
}

function trimEdgeText(tokens: LineToken[]) {
	for (let index = tokens.length - 1; index >= 0; index -= 1) {
		const token = tokens[index]!
		if (token.kind !== 'text' || token.text.trim()) continue
		const before = tokens[index - 1]
		const after = tokens[index + 1]
		if (before?.kind === 'bar' || after?.kind === 'bar') tokens.splice(index, 1)
	}
	const first = tokens[0]
	if (first?.kind === 'text') {
		first.text = first.text.replace(/^\s+/, '')
		if (!first.text) tokens.shift()
	}
	const last = tokens[tokens.length - 1]
	if (last?.kind === 'text') {
		last.text = last.text.replace(/\s+$/, '')
		if (!last.text) tokens.pop()
	}
}

function escapeLineText(text: string): string {
	return text
		.replace(/\|/g, '｜')
		.replace(/\[/g, '［')
		.replace(/\]/g, '］')
		.replace(/\{/g, '｛')
		.replace(/\}/g, '｝')
}

function lineHasText(line: SongLine): boolean {
	return line.tokens.some(token => token.kind === 'text' && token.text.trim().length > 0)
}

/**
 * token 列を ChordPro の 1 行へ戻す。テキストがあれば歌詞行、
 * 無ければ `|| C . . . |` の小節行として書く。
 */
export function serializeSongLine(line: SongLine): string {
	if (!lineHasText(line)) {
		const glyphs = line.tokens.map(token => {
			if (token.kind === 'bar') return BAR_GLYPHS[token.bar]
			if (token.kind === 'cell') return cellToGlyph(token.cell)
			return token.text
		})
		const last = line.tokens[line.tokens.length - 1]
		if (last && last.kind !== 'bar') glyphs.push(BAR_GLYPHS.double)
		return glyphs.join(' ')
	}

	let out = ''
	for (const token of line.tokens) {
		if (token.kind === 'text') {
			out += escapeLineText(token.text)
		} else if (token.kind === 'cell') {
			out += `[${cellToGlyph(token.cell)}]`
		} else {
			if (out && !/\s$/.test(out)) out += ' '
			out += `${BAR_GLYPHS[token.bar]} `
		}
	}
	return out.trimEnd()
}

function barBoundary(bar: BarType): { endBar?: Measure['endBar']; startBar?: Measure['startBar'] } {
	switch (bar) {
		case 'repeatEnd': return { endBar: 'repeatEnd' }
		case 'repeatBoth': return { endBar: 'repeatEnd', startBar: 'repeatStart' }
		case 'end': return { endBar: 'barEnd' }
		case 'repeatStart': return { startBar: 'repeatStart' }
		default: return {}
	}
}

function joinHints(left: string | undefined, right: string): string {
	const l = left?.trim()
	if (!l) return right
	const needsSpace = /[A-Za-z0-9]$/.test(l) && /^[A-Za-z0-9]/.test(right)
	return needsSpace ? `${l} ${right}` : `${l}${right}`
}

/**
 * 行の並びを小節へ導出する。小節線が無い行は拍子で区切る。
 * テキストだけの行は前の小節の歌詞へ足す。
 */
export function linesToMeasures(
	lines: SongLine[],
	beatsPerMeasure: number,
	carriedStartBar?: Measure['startBar']
): { measures: Measure[]; danglingStartBar?: Measure['startBar'] } {
	const measures: Measure[] = []
	let pendingStartBar: Measure['startBar'] = carriedStartBar
	let previousHintMeasure: Measure | undefined
	const beats = Math.max(beatsPerMeasure, 1)

	function pushMeasure(cells: GridCell[], text: string, endBar?: Measure['endBar']) {
		const measure: Measure = { cells: cells.length > 0 ? cells : [{ type: 'empty' }] }
		const hint = text.trim()
		if (hint) measure.lyricsHint = hint
		if (pendingStartBar) {
			measure.startBar = pendingStartBar
			pendingStartBar = undefined
		}
		if (endBar) measure.endBar = endBar
		measures.push(measure)
		if (hint) previousHintMeasure = measure
	}

	for (const line of lines) {
		const hasBar = line.tokens.some(token => token.kind === 'bar')

		if (!hasBar) {
			const cells: GridCell[] = []
			let text = ''
			for (const token of line.tokens) {
				if (token.kind === 'cell') cells.push({ ...token.cell })
				else if (token.kind === 'text') text += token.text
			}
			const hint = text.trim()
			if (cells.length === 0) {
				if (hint) {
					if (previousHintMeasure) {
						previousHintMeasure.lyricsHint = joinHints(previousHintMeasure.lyricsHint, hint)
					} else {
						pushMeasure([], hint)
					}
				}
				continue
			}
			for (let start = 0; start < cells.length; start += beats) {
				const chunk = cells.slice(start, start + beats)
				const first = start === 0
				const measure: Measure = { cells: chunk }
				if (first && hint) measure.lyricsHint = hint
				if (first && pendingStartBar) {
					measure.startBar = pendingStartBar
					pendingStartBar = undefined
				}
				measures.push(measure)
				if (first && hint) previousHintMeasure = measure
			}
			continue
		}

		let cells: GridCell[] = []
		let text = ''
		const close = (endBar?: Measure['endBar']) => {
			if (cells.length > 0 || text.trim()) {
				pushMeasure(cells, text, endBar)
				cells = []
				text = ''
			} else if (endBar) {
				const last = measures[measures.length - 1]
				if (last && !last.endBar) last.endBar = endBar
			}
		}

		for (const token of line.tokens) {
			if (token.kind === 'cell') {
				cells.push({ ...token.cell })
			} else if (token.kind === 'text') {
				text += token.text
			} else {
				const boundary = barBoundary(token.bar)
				close(boundary.endBar)
				if (boundary.startBar) pendingStartBar = boundary.startBar
			}
		}
		close()
	}

	return { measures, danglingStartBar: pendingStartBar }
}

function boundaryBar(left: Measure, right: Measure | undefined): BarType {
	if (left.endBar === 'repeatEnd' && right?.startBar === 'repeatStart') return 'repeatBoth'
	if (left.endBar === 'repeatEnd') return 'repeatEnd'
	if (left.endBar === 'barEnd') return 'end'
	if (right?.startBar === 'repeatStart') return 'repeatStart'
	return 'single'
}

/**
 * 小節列を 4 小節ごとの行へ戻す (既存 grid を初めて行編集するときの移行)。
 * 歌詞のある小節では空セルを落として行を読みやすくする。
 */
export function measuresToLines(measures: Measure[], measuresPerLine = MEASURES_PER_LINE): SongLine[] {
	const lines: SongLine[] = []
	for (let start = 0; start < measures.length; start += measuresPerLine) {
		const chunk = measures.slice(start, start + measuresPerLine)
		const tokens: LineToken[] = []
		chunk.forEach((measure, index) => {
			const before = index === 0
				? (measure.startBar === 'repeatStart' ? 'repeatStart' : 'double')
				: boundaryBar(chunk[index - 1]!, measure)
			tokens.push({ kind: 'bar', bar: before })

			const cells = measure.lyricsHint
				? measure.cells.filter(cell => cell.type !== 'empty')
				: measure.cells.length > 0
					? measure.cells
					: [{ type: 'empty' as const }]
			for (const cell of cells) tokens.push({ kind: 'cell', cell: { ...cell } })
			if (measure.lyricsHint) tokens.push({ kind: 'text', text: measure.lyricsHint })
		})
		const last = chunk[chunk.length - 1]
		const after: BarType = last?.endBar === 'repeatEnd'
			? 'repeatEnd'
			: last?.endBar === 'barEnd'
				? 'end'
				: 'double'
		tokens.push({ kind: 'bar', bar: after })
		lines.push({ tokens })
	}
	return lines
}

