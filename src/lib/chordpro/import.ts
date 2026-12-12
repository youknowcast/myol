import { extractSongMeta, parseBeatsPerMeasure } from './parser'
import { layoutBarlessLines, type MeasuresPerLineSetting } from './layout'

export interface ImportedChordPro {
	content: string
	title: string
	artist: string
	key?: string
	capo?: number
	tempo?: number
	time?: string
	measureCount: number
	durationSeconds: number
	laidOutLines: number
}

export interface ImportOptions {
	time?: string
	measuresPerLine?: MeasuresPerLineSetting
}

interface SongMetaFields {
	title: string
	artist: string
	key?: string
	capo?: number
	tempo?: number
	time?: string
}

const METADATA_DIRECTIVES = new Set(['title', 't', 'artist', 'a', 'key', 'capo', 'tempo', 'time'])
const METADATA_LINE = /^\{\s*([^:}]+?)\s*:([^}]*)\}$/

export function normalizeChordProText(raw: string): string {
	const normalized = raw.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
	return `${normalized.replace(/\s+$/, '')}\n`
}

export function titleFromFileName(fileName?: string): string {
	if (!fileName) return ''
	const base = fileName.split(/[\\/]/).pop() ?? ''
	return base.replace(/\.(cho|chordpro|pro|txt)$/i, '').trim()
}

function escapeDirectiveValue(value: string): string {
	return value.replace(/[{}]/g, char => (char === '{' ? '｛' : '｝')).replace(/\s+/g, ' ').trim()
}

function stripMetadataLines(content: string): string {
	return content
		.split('\n')
		.filter(line => {
			const match = line.trim().match(METADATA_LINE)
			return !match || !METADATA_DIRECTIVES.has(match[1]!.toLowerCase())
		})
		.join('\n')
		.replace(/^\n+/, '')
}

function metadataHeader(meta: SongMetaFields): string {
	const lines = [`{title: ${escapeDirectiveValue(meta.title)}}`]
	if (meta.artist) lines.push(`{artist: ${escapeDirectiveValue(meta.artist)}}`)
	if (meta.key) lines.push(`{key: ${escapeDirectiveValue(meta.key)}}`)
	if (meta.capo !== undefined) lines.push(`{capo: ${meta.capo}}`)
	if (meta.tempo !== undefined) lines.push(`{tempo: ${meta.tempo}}`)
	if (meta.time) lines.push(`{time: ${escapeDirectiveValue(meta.time)}}`)
	return lines.join('\n')
}

function playbackSeconds(measureCount: number, beatsPerMeasure: number, tempo?: number): number {
	const bpm = tempo && tempo > 0 ? tempo : 120
	return (measureCount * beatsPerMeasure * 60) / bpm
}

/**
 * 貼り付け・ファイル取り込み用に ChordPro を整える。
 * metadata directive を先頭へ寄せ、title が無ければファイル名で補う。
 *
 * options.time は選択した拍子で metadata を上書きし、options.measuresPerLine は
 * 小節線を持たない行の組み直しに使う。小節線を持つ行には効かせない。
 */
export function prepareImportedChordPro(
	raw: string,
	fileName?: string,
	options: ImportOptions = {}
): ImportedChordPro {
	const content = normalizeChordProText(raw)
	const parsed = extractSongMeta(content)
	const meta: SongMetaFields = {
		title: parsed.title.trim() || titleFromFileName(fileName) || 'Untitled',
		artist: parsed.artist,
		key: parsed.key,
		capo: parsed.capo,
		tempo: parsed.tempo,
		time: options.time?.trim() || parsed.time
	}
	const beatsPerMeasure = parseBeatsPerMeasure(meta.time)
	const body = stripMetadataLines(content).replace(/\s+$/, '')
	const layout = layoutBarlessLines(body, {
		beatsPerMeasure,
		measuresPerLine: options.measuresPerLine ?? 'auto'
	})
	const laidOutBody = layout.content.replace(/\s+$/, '')
	const preparedContent = laidOutBody
		? `${metadataHeader(meta)}\n\n${laidOutBody}\n`
		: `${metadataHeader(meta)}\n`
	return {
		content: preparedContent,
		...meta,
		measureCount: layout.measureCount,
		durationSeconds: playbackSeconds(layout.measureCount, beatsPerMeasure, meta.tempo),
		laidOutLines: layout.laidOutLines
	}
}
