<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useChordProEditorStore } from '@/stores/chordproEditor'
import { measuresToLines, parseLineEntry, serializeSongLine } from '@/lib/chordpro/lines'
import type { GridSection, SongLine } from '@/lib/chordpro/types'

interface Props {
  section: GridSection
  sectionIndex: number
  beatsPerMeasure: number
}

const props = defineProps<Props>()
const store = useChordProEditorStore()

const lines = computed<SongLine[]>(() => props.section.lines ?? measuresToLines(props.section.measures))
const lineTexts = ref<string[]>(lines.value.map(serializeSongLine))
const editingIndex = ref<number | null>(null)
const inputRefs = ref<HTMLInputElement[]>([])

const source = computed(() => props.section.lines ?? props.section.measures)

watch(source, () => {
  if (editingIndex.value !== null) return
  lineTexts.value = lines.value.map(serializeSongLine)
})

function setInputRef(index: number, el: unknown) {
  if (el instanceof HTMLInputElement) inputRefs.value[index] = el
}

function onInput(index: number, event: Event) {
  lineTexts.value[index] = (event.target as HTMLInputElement).value
}

function commitLine(index: number) {
  const text = lineTexts.value[index] ?? ''
  const current = lines.value[index]
  if (current && serializeSongLine(parseLineEntry(text)) === serializeSongLine(current)) return
  const next = lines.value.map((line, i) => (i === index ? parseLineEntry(text) : line))
  store.setSectionLines(props.sectionIndex, next, props.beatsPerMeasure)
}

function commitAndLeave(index: number) {
  commitLine(index)
  editingIndex.value = null
}

function insertAtCaret(index: number, insert: string, caretBack = 0) {
  const input = inputRefs.value[index]
  const current = lineTexts.value[index] ?? ''
  const position = input && document.activeElement === input
    ? (input.selectionStart ?? current.length)
    : current.length
  lineTexts.value[index] = current.slice(0, position) + insert + current.slice(position)
  commitLine(index)
  void nextTick(() => {
    const target = inputRefs.value[index]
    if (!target) return
    const caret = position + insert.length - caretBack
    target.focus()
    target.setSelectionRange(caret, caret)
  })
}

function insertBar(index: number) {
  insertAtCaret(index, ' | ')
}

function insertChord(index: number) {
  insertAtCaret(index, '[]', 1)
}
</script>

<template>
  <div class="line-editor">
    <div class="line-editor-header">
      <span class="line-editor-title">歌詞と小節線</span>
      <span class="line-editor-help">[C] コード ・ | 小節線</span>
    </div>
    <div v-for="(text, index) in lineTexts" :key="index" class="line-row">
      <input
        :ref="(el) => setInputRef(index, el)"
        class="line-input"
        type="text"
        :value="text"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        placeholder="[C]歌詞 | [G]歌詞 |"
        @input="onInput(index, $event)"
        @focus="editingIndex = index"
        @blur="commitAndLeave(index)"
        @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
      />
      <div class="line-tools">
        <button
          type="button"
          class="line-tool"
          title="カーソル位置に小節線を挿入"
          @mousedown.prevent
          @click="insertBar(index)"
        >｜</button>
        <button
          type="button"
          class="line-tool"
          title="カーソル位置にコードを挿入"
          @mousedown.prevent
          @click="insertChord(index)"
        >[ ]</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.line-editor {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-card);
  padding: var(--spacing-sm);
  margin-bottom: var(--spacing-md);
  display: flex;
  flex-direction: column;
  gap: var(--spacing-xs);
}

.line-editor-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--spacing-sm);
  padding: 0 var(--spacing-xs) var(--spacing-xs);
}

.line-editor-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.line-editor-help {
  font-size: 0.65rem;
  color: var(--color-text-muted);
}

.line-row {
  display: flex;
  align-items: center;
  gap: var(--spacing-xs);
}

.line-input {
  flex: 1;
  min-width: 0;
  padding: var(--spacing-xs) var(--spacing-sm);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: 0.9rem;
  line-height: 1.6;
}

.line-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.line-tools {
  display: flex;
  gap: 2px;
  flex: 0 0 auto;
}

.line-tool {
  min-width: 32px;
  min-height: 32px;
  padding: 0 4px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
}

.line-tool:hover {
  border-color: var(--color-primary);
  color: var(--color-text);
}
</style>
