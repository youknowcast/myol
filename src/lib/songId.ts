export function generateSongId(): string {
	return `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
