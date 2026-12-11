import { extractSongMeta } from './parser'

export interface ImportedChordPro {
	content: string
	title: string
	artist: string
	key?: string
	capo?: number
	tempo?: number
	time?: string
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

/**
 * 貼り付け・ファイル取り込み用に ChordPro を整える。
 * metadata directive を先頭へ寄せ、title が無ければファイル名で補う。
 */
export function prepareImportedChordPro(raw: string, fileName?: string): ImportedChordPro {
	const content = normalizeChordProText(raw)
	const parsed = extractSongMeta(content)
	const meta: SongMetaFields = {
		title: parsed.title.trim() || titleFromFileName(fileName) || 'Untitled',
		artist: parsed.artist,
		key: parsed.key,
		capo: parsed.capo,
		tempo: parsed.tempo,
		time: parsed.time
	}
	const body = stripMetadataLines(content).replace(/\s+$/, '')
	const preparedContent = body ? `${metadataHeader(meta)}\n\n${body}\n` : `${metadataHeader(meta)}\n`
	return { content: preparedContent, ...meta }
}
