<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { extractSongMeta } from '@/lib/chordpro/parser'
import { prepareImportedChordPro, type ImportedChordPro } from '@/lib/chordpro/import'
import type { MeasuresPerLineSetting } from '@/lib/chordpro/layout'

interface Props {
  isOpen: boolean
  creating?: boolean
  error?: string | null
}

const props = withDefaults(defineProps<Props>(), {
  creating: false,
  error: null
})

const emit = defineEmits<{
  (e: 'confirm', payload: { prepared: ImportedChordPro }): void
  (e: 'cancel'): void
}>()

const TIME_PRESETS = ['4/4', '3/4', '6/8']

const raw = ref('')
const fileName = ref<string | undefined>(undefined)
const dragging = ref(false)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const timeSignature = ref('4/4')
const customTime = ref(false)
const timeTouched = ref(false)
const measuresPerLine = ref<MeasuresPerLineSetting>('auto')

function isTimePreset(value: string): boolean {
  return TIME_PRESETS.includes(value)
}

function syncTimeFromContent() {
  const parsedTime = extractSongMeta(raw.value).time?.trim()
  timeSignature.value = parsedTime || '4/4'
  customTime.value = !isTimePreset(timeSignature.value)
}

watch(() => props.isOpen, async (open) => {
  dragging.value = false
  if (!open) return
  timeTouched.value = false
  measuresPerLine.value = 'auto'
  syncTimeFromContent()
  await nextTick()
  textareaRef.value?.focus()
})

watch(raw, () => {
  if (!timeTouched.value) syncTimeFromContent()
})

const timeSelectValue = computed(() => (customTime.value || !isTimePreset(timeSignature.value) ? 'custom' : timeSignature.value))

function selectTime(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'custom') {
    customTime.value = true
  } else {
    customTime.value = false
    timeSignature.value = value
  }
  timeTouched.value = true
}

function inputCustomTime(event: Event) {
  timeSignature.value = (event.target as HTMLInputElement).value
  customTime.value = true
  timeTouched.value = true
}

const preview = computed<ImportedChordPro | null>(() => {
  if (!raw.value.trim()) return null
  return prepareImportedChordPro(raw.value, fileName.value, {
    time: timeSignature.value.trim() || '4/4',
    measuresPerLine: measuresPerLine.value
  })
})

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const canConfirm = computed(() => Boolean(preview.value) && !props.creating)

async function readFile(file: File) {
  fileName.value = file.name
  timeTouched.value = false
  raw.value = await file.text()
}

function handleFileChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) void readFile(file)
}

function handleDrop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void readFile(file)
}

function confirmImport() {
  const prepared = preview.value
  if (!prepared || props.creating) return
  emit('confirm', { prepared })
}

function cancel() {
  emit('cancel')
}

function clearDraft() {
  raw.value = ''
  fileName.value = undefined
  timeTouched.value = false
  if (fileInputRef.value) fileInputRef.value.value = ''
}
</script>

<template>
  <Teleport to="body">
    <div v-if="isOpen" class="import-overlay" @click.self="cancel">
      <div class="import-modal" role="dialog" aria-modal="true" aria-label="曲を取り込む">
        <h3 class="import-title">曲を取り込む</h3>
        <p class="import-lead">
          ufret の拡張で保存した .cho、または ChordPro を貼り付けてください。
          タイトルなどは directive から読み取ります。
        </p>

        <div
          class="drop-zone"
          :class="{ dragging }"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="handleDrop"
        >
          <textarea
            ref="textareaRef"
            v-model="raw"
            class="import-textarea"
            rows="10"
            spellcheck="false"
            placeholder="{title: 曲名}&#10;{artist: アーティスト}&#10;{tempo: 120}&#10;{time: 4/4}&#10;...&#10;または .cho ファイルをここにドロップ"
          />
          <div class="import-file-row">
            <button type="button" class="btn btn-secondary btn-sm" @click="fileInputRef?.click()">
              .cho を選ぶ
            </button>
            <span v-if="fileName" class="file-name">{{ fileName }}</span>
            <button v-if="raw" type="button" class="btn btn-ghost btn-sm" @click="clearDraft">
              クリア
            </button>
            <input
              ref="fileInputRef"
              type="file"
              class="file-input"
              accept=".cho,.chordpro,.pro,.txt,text/plain"
              @change="handleFileChange"
            />
          </div>
        </div>

        <div class="import-settings">
          <label class="import-setting">
            <span class="setting-label">拍子</span>
            <select :value="timeSelectValue" class="setting-input" @change="selectTime">
              <option value="4/4">4/4</option>
              <option value="3/4">3/4</option>
              <option value="6/8">6/8</option>
              <option value="custom">任意</option>
            </select>
          </label>
          <label v-if="customTime" class="import-setting">
            <span class="setting-label">任意の拍子</span>
            <input
              class="setting-input"
              type="text"
              :value="timeSignature"
              placeholder="7/8"
              spellcheck="false"
              @input="inputCustomTime"
            />
          </label>
          <label class="import-setting">
            <span class="setting-label">1 行あたりの小節数</span>
            <select v-model="measuresPerLine" class="setting-input">
              <option value="auto">auto</option>
              <option :value="2">2</option>
              <option :value="4">4</option>
              <option :value="8">8</option>
            </select>
          </label>
        </div>
        <p class="import-note">
          小節線を持たない行だけを組み直します。すでに小節線がある行はそのまま読みます。
          auto は行のコード数と歌詞の長さから 2 / 4 / 8 を選びます。
        </p>

        <div v-if="preview" class="import-preview">
          <div class="preview-main">{{ preview.title }}</div>
          <div v-if="preview.artist" class="preview-sub">{{ preview.artist }}</div>
          <div class="preview-meta">
            <span v-if="preview.key">Key {{ preview.key }}</span>
            <span v-if="preview.capo">Capo {{ preview.capo }}</span>
            <span v-if="preview.tempo">♩= {{ preview.tempo }}</span>
            <span v-if="preview.time">{{ preview.time }}</span>
            <span>{{ preview.measureCount }} 小節</span>
            <span>約 {{ formatDuration(preview.durationSeconds) }}</span>
            <span v-if="preview.laidOutLines">{{ preview.laidOutLines }} 行を組み直し</span>
          </div>
        </div>

        <div v-if="error" class="import-error" role="alert">{{ error }}</div>

        <div class="import-actions">
          <button type="button" class="btn btn-ghost" :disabled="creating" @click="cancel">
            キャンセル
          </button>
          <button type="button" class="btn btn-primary" :disabled="!canConfirm" @click="confirmImport">
            {{ creating ? '取り込み中...' : '取り込む' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.import-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  padding: var(--spacing-md);
  backdrop-filter: blur(4px);
}

.import-modal {
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3);
  width: 100%;
  max-width: 560px;
  max-height: 90vh;
  overflow-y: auto;
  padding: var(--spacing-lg);
}

.import-title {
  font-size: 1.15rem;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: var(--spacing-xs);
}

.import-lead {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
  line-height: 1.6;
  margin-bottom: var(--spacing-md);
}

.drop-zone {
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--spacing-sm);
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.drop-zone.dragging {
  border-color: var(--color-primary);
  background: rgba(99, 102, 241, 0.08);
}

.import-textarea {
  width: 100%;
  padding: var(--spacing-sm);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  line-height: 1.5;
  resize: vertical;
}

.import-textarea:focus {
  outline: none;
  border-color: var(--color-primary);
}

.import-file-row {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-sm);
  flex-wrap: wrap;
}

.file-input {
  display: none;
}

.file-name {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}

.import-settings {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}

.import-setting {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 120px;
}

.setting-label {
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.setting-input {
  padding: var(--spacing-xs) var(--spacing-sm);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  color: var(--color-text);
  font-size: 0.8rem;
}

.setting-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.import-note {
  margin-top: var(--spacing-xs);
  font-size: 0.68rem;
  line-height: 1.5;
  color: var(--color-text-muted);
}

.import-preview {
  margin-top: var(--spacing-md);
  padding: var(--spacing-sm) var(--spacing-md);
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}.preview-main {
  font-weight: 600;
  color: var(--color-text);
}

.preview-sub {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.preview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-md);
  margin-top: var(--spacing-xs);
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.import-error {
  margin-top: var(--spacing-sm);
  color: #f87171;
  font-size: 0.8rem;
}

.import-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}
</style>
