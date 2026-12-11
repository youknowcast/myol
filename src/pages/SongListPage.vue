<script setup lang="ts">
import { onMounted, computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSongsStore } from '@/stores/songs'
import { useAuthStore } from '@/stores/auth'
import SongCard from '@/components/song/SongCard.vue'
import SongImportModal from '@/components/song/SongImportModal.vue'
import ConfirmModal from '@/components/ui/ConfirmModal.vue'
import { prepareImportedChordPro } from '@/lib/chordpro/import'
import { generateSongId } from '@/lib/songId'
import type { Song, SongMeta } from '@/lib/chordpro/types'

const router = useRouter()
const songsStore = useSongsStore()
const authStore = useAuthStore()

const songs = computed(() => songsStore.sortedSongs)
const loading = computed(() => songsStore.loading)
const deleting = ref(false)

const showImport = ref(false)
const importing = ref(false)
const importError = ref<string | null>(null)

// Delete confirm state
const showDeleteConfirm = ref(false)
const songToDelete = ref<SongMeta | null>(null)

onMounted(() => {
  songsStore.fetchSongs()
})

function goToNewSong() {
  router.push({ name: 'song-new' })
}

function openImport() {
  importError.value = null
  showImport.value = true
}

function closeImport() {
  showImport.value = false
  importError.value = null
}

async function handleImport(payload: { raw: string; fileName?: string }) {
  importing.value = true
  importError.value = null
  try {
    const prepared = prepareImportedChordPro(payload.raw, payload.fileName)
    const song: Song = {
      id: generateSongId(),
      title: prepared.title,
      artist: prepared.artist,
      key: prepared.key,
      capo: prepared.capo ?? 0,
      tempo: prepared.tempo ?? 120,
      time: prepared.time ?? '4/4',
      content: prepared.content
    }
    await songsStore.saveSong(song)
    showImport.value = false
    router.push({ name: 'song-edit', params: { id: song.id } })
  } catch (e) {
    importError.value = e instanceof Error ? e.message : '取り込みに失敗しました'
  } finally {
    importing.value = false
  }
}

function goToSong(id: string) {
  router.push({ name: 'song-detail', params: { id } })
}

function handleDelete(id: string) {
  const song = songs.value.find(s => s.id === id)
  if (!song) return

  songToDelete.value = song
  showDeleteConfirm.value = true
}

async function confirmDelete() {
  if (!songToDelete.value) return

  try {
    deleting.value = true
    await songsStore.removeSong(songToDelete.value.id)
    showDeleteConfirm.value = false
    songToDelete.value = null
  } catch (e) {
    alert('削除に失敗しました: ' + (e instanceof Error ? e.message : '不明なエラー'))
  } finally {
    deleting.value = false
  }
}

function cancelDelete() {
  showDeleteConfirm.value = false
  songToDelete.value = null
}

function logout() {
  authStore.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <div class="song-list-page">
    <header class="header">
      <h1 class="header-title">
        <span>🎸</span>
        <span>myol</span>
      </h1>
      <div class="header-actions">
        <button class="btn btn-ghost" @click="logout">
          ログアウト
        </button>
        <button class="btn btn-ghost" @click="openImport" aria-label="曲を取り込む">
          <span>📥</span>
          <span class="btn-text">取り込み</span>
        </button>
        <button class="btn btn-primary" @click="goToNewSong">
          <span>＋</span>
          <span class="btn-text">追加</span>
        </button>
      </div>
    </header>

    <main class="song-list-content">
      <div v-if="loading" class="loading-state">
        <p>読み込み中...</p>
      </div>

      <div v-else-if="songs.length === 0" class="empty-state">
        <p class="empty-icon">🎵</p>
        <p class="empty-text">曲がありません</p>
        <div class="empty-actions">
          <button class="btn btn-ghost" @click="openImport">
            コード譜を取り込む
          </button>
          <button class="btn btn-primary" @click="goToNewSong">
            最初の曲を追加
          </button>
        </div>
      </div>

      <div v-else class="song-grid">
        <SongCard
          v-for="song in songs"
          :key="song.id"
          :song="song"
          @click="goToSong(song.id)"
          @delete="handleDelete"
        />
      </div>
    </main>

    <!-- Delete Confirmation Modal -->
    <ConfirmModal
      v-model:is-open="showDeleteConfirm"
      title="曲の削除"
      :message="`「${songToDelete?.title}」を削除しますか？\nこの操作は取り消せません。`"
      confirm-text="削除する"
      cancel-text="キャンセル"
      :danger="true"
      :loading="deleting"
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />

    <SongImportModal
      :is-open="showImport"
      :creating="importing"
      :error="importError"
      @confirm="handleImport"
      @cancel="closeImport"
    />
  </div>
</template>

<style scoped>
.song-list-page {
  min-height: 100vh;
  background: var(--color-bg);
}

.song-list-content {
  padding: var(--spacing-md);
  max-width: 1200px;
  margin: 0 auto;
}

.loading-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 50vh;
  text-align: center;
}

.empty-icon {
  font-size: 4rem;
  margin-bottom: var(--spacing-md);
}

.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--spacing-sm);
}

.empty-text {
  color: var(--color-text-secondary);
  margin-bottom: var(--spacing-lg);
}

.song-grid {
  display: grid;
  gap: var(--spacing-md);
  grid-template-columns: 1fr;
}

@media (min-width: 768px) {
  .song-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .btn-text {
    display: inline;
  }
}

@media (min-width: 1024px) {
  .song-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

.btn-text {
  display: none;
}

@media (min-width: 768px) {
  .btn-text {
    display: inline;
  }
}
</style>
