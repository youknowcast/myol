import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useSongEditForm } from './useSongEditForm'

const mockStore = () => ({
	currentSong: null,
	fetchSong: async () => undefined,
	saveSong: async () => undefined
})

describe('useSongEditForm', () => {
	it('builds form song with defaults', () => {
		const { formSong } = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: '{title: }'
		})

		expect(formSong.value.title).toBe('Untitled')
		expect(formSong.value.content).toBe('')
	})

	it('loads template for new songs', async () => {
		const contentTemplate = '{title: Template}'
		const { loadSong, content } = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: contentTemplate
		})

		await loadSong()
		expect(content.value).toBe(contentTemplate)
	})

	it('saves using provided store', async () => {
		let savedId: string | null = null
		const { save, formSong } = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: {
				...mockStore(),
				saveSong: async (song) => {
					savedId = song.id
				}
			},
			initialTemplate: '{title: }'
		})

		await save('{title: Test}')
		expect(savedId).toBe(formSong.value.id)
	})

	it('sets content from finalContent parameter on save', async () => {
		const { save, content } = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: '{title: }'
		})

		const finalContent = '{title: My Song}\n{artist: My Band}\n[C]Hello'
		await save(finalContent)
		expect(content.value).toBe(finalContent)
	})

	it('loads an existing song into the form', async () => {
		const { loadSong, title, content } = useSongEditForm({
			isNew: ref(false),
			songId: ref('a'),
			songsStore: {
				currentSong: { id: 'a', title: 'Existing', artist: 'X', content: '{title: Existing}' },
				fetchSong: async () => undefined,
				saveSong: async () => undefined
			},
			initialTemplate: '{title: }'
		})

		await loadSong()
		expect(title.value).toBe('Existing')
		expect(content.value).toBe('{title: Existing}')
	})

	it('sets loadError when fetching an existing song fails', async () => {
		const { loadSong, loadError, title, content } = useSongEditForm({
			isNew: ref(false),
			songId: ref('a'),
			songsStore: {
				currentSong: null,
				fetchSong: async () => { throw new Error('network down') },
				saveSong: async () => undefined
			},
			initialTemplate: '{title: }'
		})

		await loadSong()
		expect(loadError.value).toBe(true)
		expect(title.value).toBe('')
		expect(content.value).toBe('')
	})

	it('does not save while the song is still loading', async () => {
		let resolveFetch: (() => void) | undefined
		let saved = false
		const { loadSong, save } = useSongEditForm({
			isNew: ref(false),
			songId: ref('a'),
			songsStore: {
				currentSong: null,
				fetchSong: async () => {
					await new Promise<void>(res => { resolveFetch = res })
				},
				saveSong: async () => { saved = true }
			},
			initialTemplate: '{title: }'
		})

		const p = loadSong()
		await save('{title: Should Not Save}')
		expect(saved).toBe(false)
		resolveFetch?.()
		await p
	})

	it('seeds the form from directive metadata in the template', () => {
		const form = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: `{title: Template Song}
{artist: Template Artist}
{key: G}
{capo: 2}
{tempo: 90}
{time: 3/4}`
		})

		expect(form.title.value).toBe('Template Song')
		expect(form.artist.value).toBe('Template Artist')
		expect(form.key.value).toBe('G')
		expect(form.capo.value).toBe(2)
		expect(form.tempo.value).toBe(90)
		expect(form.time.value).toBe('3/4')
	})

	it('adopts metadata from pasted content when the user has not touched the field', () => {
		const form = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: `{title: }
{key: C}
{tempo: 120}
{time: 4/4}`
		})

		form.syncMetadataFromContent(`{title: Pasted}
{artist: Someone}
{key: D}
{capo: 3}
{tempo: 88}
{time: 3/4}`)

		expect(form.title.value).toBe('Pasted')
		expect(form.artist.value).toBe('Someone')
		expect(form.key.value).toBe('D')
		expect(form.capo.value).toBe(3)
		expect(form.tempo.value).toBe(88)
		expect(form.time.value).toBe('3/4')
	})

	it('keeps a field the user edited when content metadata differs', () => {
		const form = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: `{title: Old}
{artist: Old Artist}`
		})

		form.title.value = 'Manual Title'
		form.syncMetadataFromContent(`{title: Pasted}
{artist: New Artist}`)

		expect(form.title.value).toBe('Manual Title')
		expect(form.artist.value).toBe('New Artist')
	})

	it('does not erase populated fields when pasted content omits them', () => {
		const form = useSongEditForm({
			isNew: ref(true),
			songId: ref(undefined),
			songsStore: mockStore(),
			initialTemplate: `{title: Keep Me}
{artist: Keep Artist}
{key: G}`
		})

		form.syncMetadataFromContent('[C]la la\n')

		expect(form.title.value).toBe('Keep Me')
		expect(form.artist.value).toBe('Keep Artist')
		expect(form.key.value).toBe('G')
	})
})
