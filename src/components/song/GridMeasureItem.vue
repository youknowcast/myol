<script setup lang="ts">
import { computed } from 'vue'
import type { GridCell } from '@/lib/chordpro/types'
import { cellGlyph, cellKind } from '@/lib/chordpro/cellDisplay'
import { measureBeatLayout } from '@/lib/chordpro/beatLayout'
import type { EditableMeasure } from '@/components/song/composables/useEditableMeasures'
import GridMeasureToolbox from '@/components/song/GridMeasureToolbox.vue'

interface Props {
  measure: EditableMeasure
  measureIndex: number
  measuresLength: number
  sectionIndex: number
  canMovePrevSection: boolean
  canMoveNextSection: boolean
  selected: boolean
  beatsPerMeasure: number
}

interface Emits {
  (e: 'select', value: number): void
  (e: 'edit-cell', measureIndex: number, cellIndex: number): void
  (e: 'add-measure', value: 'end' | 'before' | 'after'): void
  (e: 'copy'): void
  (e: 'swap', value: 'left' | 'right'): void
  (e: 'merge', direction: 'left' | 'right', sourceIndex: number): void
  (e: 'split-at', cellIndex: number): void
  (e: 'split'): void
  (e: 'merge-next'): void
  (e: 'delete-measure'): void
  (e: 'delete-lyrics'): void
  (e: 'delete-chords'): void
  (e: 'move-section', direction: 'prev' | 'next', measureIndex: number): void
  (e: 'update-lyrics', measureIndex: number, value: string): void
}


const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const beatLayout = computed(() => measureBeatLayout(props.measure.cells.length, props.beatsPerMeasure))

const toolboxAlign = computed(() => (
  props.measureIndex >= Math.max(1, props.measuresLength - 2) ? 'right' : 'left'
))

function getCellClass(cell: GridCell): string {
  return `cell-${cellKind(cell)}`
}

function isEditableCell(cell: GridCell): boolean {
  return cell.type === 'chord' || cell.type === 'noChord'
}

function handleCellClick(cell: GridCell, cellIndex: number, event: MouseEvent) {
  if (!isEditableCell(cell)) return
  event.stopPropagation()
  emit('edit-cell', props.measureIndex, cellIndex)
}

function handleCellKeydown(cell: GridCell, cellIndex: number, event: KeyboardEvent) {
  if (!isEditableCell(cell)) return
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  emit('edit-cell', props.measureIndex, cellIndex)
}

function handleHintKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()
  ;(event.target as HTMLInputElement).blur()
}

function handleHintBlur(event: FocusEvent) {
  const value = (event.target as HTMLInputElement).value
  if (value.trim() === (props.measure.lyricsHint ?? '')) return
  emit('update-lyrics', props.measureIndex, value)
}
</script>

<template>
  <div
    class="measure-wrapper"
    :class="{ selected: selected }"
    @click.self="emit('select', measureIndex)"
  >
    <GridMeasureToolbox
      v-if="selected"
      :measure-index="measureIndex"
      :measures-length="measuresLength"
      :can-move-prev-section="canMovePrevSection"
      :can-move-next-section="canMoveNextSection"
      :align="toolboxAlign"
      :has-lyrics="Boolean(measure.lyricsHint)"
      @add-measure="(position) => emit('add-measure', position)"
      @copy="() => emit('copy')"
      @swap="(direction) => emit('swap', direction)"
      @merge="(direction, sourceIndex) => emit('merge', direction, sourceIndex)"
      @split="() => emit('split')"
      @merge-next="() => emit('merge-next')"
      @delete-measure="() => emit('delete-measure')"
      @delete-lyrics="() => emit('delete-lyrics')"
      @delete-chords="() => emit('delete-chords')"
      @move-section="(direction) => emit('move-section', direction, measureIndex)"
    />
    <div
      class="measure-cells"
      :data-measure-index="measureIndex"
      :data-section-index="sectionIndex"
      :style="{ minWidth: `calc(var(--editor-beat-unit) * ${beatsPerMeasure})` }"
      @click="emit('select', measureIndex)"
    >
      <template v-for="(cell, cellIndex) in measure.cells" :key="cell.id">
        <button
          v-if="selected && cellIndex > 0"
          type="button"
          class="split-handle"
          title="ここで小節を分割"
          aria-label="ここで小節を分割"
          @click.stop="emit('split-at', cellIndex)"
        >│</button>
        <div
          :data-id="cell.id"
          class="editable-cell"
          :class="[getCellClass(cell), { editable: isEditableCell(cell) }]"
          :style="{ flexGrow: String(beatLayout.beats[cellIndex] ?? 1) }"
          :role="isEditableCell(cell) ? 'button' : undefined"
          :tabindex="isEditableCell(cell) ? 0 : undefined"
          :title="isEditableCell(cell) ? 'タップでコード変更' : undefined"
          @click="handleCellClick(cell, cellIndex, $event)"
          @keydown="handleCellKeydown(cell, cellIndex, $event)"
        >
          {{ cellGlyph(cell) }}
        </div>
      </template>
    </div>
    <span
      v-if="beatLayout.irregular"
      class="beat-warning"
      title="セル数が拍子と合いません（例: 4/4 で5セル）。再生・表示は均等割りで扱われます"
    >⚠</span>
    <input
      v-if="selected"
      class="lyrics-hint-input"
      type="text"
      :value="measure.lyricsHint ?? ''"
      placeholder="歌詞を入力"
      @click.stop
      @keydown="handleHintKeydown"
      @blur="handleHintBlur"
    />
    <div
      v-else-if="measure.lyricsHint"
      class="lyrics-hint"
      :title="measure.lyricsHint"
      @click="emit('select', measureIndex)"
    >
      {{ measure.lyricsHint }}
    </div>
  </div>
</template>

<style scoped>

.measure-wrapper {
  position: relative;
  border-radius: var(--radius-sm);
  padding: 2px;
  transition: all var(--transition-fast);
  --editor-beat-unit: 2.5rem;
}

.measure-wrapper:hover {
  background: rgba(99, 102, 241, 0.1);
}

.measure-wrapper.selected {
  background: rgba(99, 102, 241, 0.2);
  box-shadow: 0 0 0 2px var(--color-primary);
}

.measure-cells {
  display: flex;
  gap: var(--spacing-xs);
  padding: var(--spacing-xs);
  background: var(--color-bg-card);
  border-radius: var(--radius-sm);
  min-height: 2.5rem;
}

.editable-cell {
  padding: var(--spacing-xs) var(--spacing-sm);
  border-radius: var(--radius-sm);
  cursor: grab;
  user-select: none;
  transition: all var(--transition-fast);
  flex-grow: 1;
  flex-basis: 0;
  min-width: max-content;
  text-align: center;
}

.editable-cell.cell-empty {
  cursor: default;
}

.split-handle {
  align-self: stretch;
  padding: 0 1px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font-weight: 700;
  cursor: pointer;
  flex: 0 0 auto;
}

.split-handle:hover {
  color: var(--color-primary);
}

.editable-cell:hover:not(.cell-empty) {
  transform: scale(1.05);
}

.editable-cell:active {
  cursor: grabbing;
}

.cell-chord {
  background: var(--color-primary);
  color: white;
  font-weight: 600;
}

.cell-empty {
  background: var(--color-bg-secondary);
  color: var(--color-text-muted);
}

.cell-repeat {
  background: var(--color-accent);
  color: white;
}

.beat-warning {
  position: absolute;
  top: -6px;
  right: -6px;
  font-size: 0.8rem;
  cursor: help;
}

/* SortableJS states */
.cell-ghost {
  opacity: 0.4;
  background: var(--color-primary) !important;
}

.cell-chosen {
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.4);
  transform: scale(1.1);
}

.cell-drag {
  opacity: 0.9;
}

@media (min-width: 768px) {
  .measure-wrapper {
    --editor-beat-unit: 3.5rem;
  }

  .editable-cell {
    font-size: 1rem;
  }
}

.lyrics-hint-input {
  width: 100%;
  margin-top: 2px;
  padding: 2px var(--spacing-xs);
  font-size: 0.65rem;
  background: var(--color-bg-card);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-sm);
  color: var(--color-text);
}

.lyrics-hint {
  font-size: 0.65rem;
  color: var(--color-text-muted);
  text-align: center;
  padding: 2px var(--spacing-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
  opacity: 0.8;
  margin-top: 2px;
}
</style>
