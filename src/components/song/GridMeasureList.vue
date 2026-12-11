<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useSortableGrid } from '@/components/song/composables/useSortableGrid'
import { gridBarGlyphs } from '@/lib/chordpro/cellDisplay'
import type { EditableMeasure } from '@/components/song/composables/useEditableMeasures'
import GridMeasureItem from '@/components/song/GridMeasureItem.vue'

interface Props {
  measures: EditableMeasure[]
  measuresLength: number
  selectedMeasureIndex: number | null
  sectionIndex: number
  canMovePrevSection: boolean
  canMoveNextSection: boolean
  beatsPerMeasure: number
}

interface Emits {
  (e: 'select', value: number): void
  (e: 'edit-cell', measureIndex: number, cellIndex: number): void
  (e: 'add-measure', value: 'end' | 'before' | 'after'): void
  (e: 'copy'): void
  (e: 'swap', value: 'left' | 'right'): void
  (e: 'merge', direction: 'left' | 'right', sourceIndex: number): void
  (e: 'split-at', measureIndex: number, cellIndex: number): void
  (e: 'split'): void
  (e: 'merge-next'): void
  (e: 'delete-measure'): void
  (e: 'delete-lyrics'): void
  (e: 'delete-chords'): void
  (e: 'reorder', measureIndex: number, orderedCellIds: string[]): void
  (e: 'move-cell', payload: {
    fromSectionIndex: number
    toSectionIndex: number
    fromMeasureIndex: number
    toMeasureIndex: number
    fromOrder: string[]
    toOrder: string[]
    movedCellId: string | null
    oldIndex: number | null
    newIndex: number | null
  }): void
  (e: 'move-section', payload: { direction: 'prev' | 'next'; measureIndex: number }): void
  (e: 'update-lyrics', measureIndex: number, value: string): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const containerRef = ref<HTMLElement | null>(null)

const barGlyphs = computed(() => gridBarGlyphs(props.measures))

const { init: initSortable, destroy: destroySortable } = useSortableGrid({
  onReorder: (payload) => {
    if (payload.fromMeasureIndex === payload.toMeasureIndex && payload.fromSectionIndex === payload.toSectionIndex) {
      emit('reorder', payload.toMeasureIndex, payload.toOrder)
      return
    }
    emit('move-cell', {
      fromSectionIndex: payload.fromSectionIndex,
      toSectionIndex: payload.toSectionIndex,
      fromMeasureIndex: payload.fromMeasureIndex,
      toMeasureIndex: payload.toMeasureIndex,
      fromOrder: payload.fromOrder,
      toOrder: payload.toOrder,
      movedCellId: payload.movedCellId,
      oldIndex: payload.oldIndex,
      newIndex: payload.newIndex
    })
  }
})

function refreshSortable() {
  nextTick(() => {
    initSortable(containerRef.value)
  })
}

onMounted(() => {
  refreshSortable()
})

watch(() => props.measures, refreshSortable, { deep: true })

onUnmounted(() => {
  destroySortable()
})
</script>

<template>
  <div ref="containerRef" class="measures-container">
    <template v-for="(measure, measureIndex) in measures" :key="measureIndex">
      <div class="bar-line">{{ barGlyphs[measureIndex] }}</div>
      <GridMeasureItem
        :measure="measure"
        :measure-index="measureIndex"
        :measures-length="measuresLength"
        :section-index="sectionIndex"
        :can-move-prev-section="canMovePrevSection"
        :can-move-next-section="canMoveNextSection"
        :selected="selectedMeasureIndex === measureIndex"
        :beats-per-measure="beatsPerMeasure"
        @select="(index) => emit('select', index)"
        @edit-cell="(mi, ci) => emit('edit-cell', mi, ci)"
        @add-measure="(position) => emit('add-measure', position)"
        @copy="() => emit('copy')"
        @swap="(direction) => emit('swap', direction)"
        @merge="(direction, sourceIndex) => emit('merge', direction, sourceIndex)"
        @split-at="(cellIndex) => emit('split-at', measureIndex, cellIndex)"
        @split="() => emit('split')"
        @merge-next="() => emit('merge-next')"
        @delete-measure="() => emit('delete-measure')"
        @delete-lyrics="() => emit('delete-lyrics')"
        @delete-chords="() => emit('delete-chords')"
        @move-section="(direction, idx) => emit('move-section', { direction, measureIndex: idx })"
        @update-lyrics="(idx, value) => emit('update-lyrics', idx, value)"
      />
    </template>
    <div class="bar-line" v-if="measures.length > 0">{{ barGlyphs[measures.length] }}</div>
  </div>
</template>

<style scoped>
.measures-container {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--spacing-xs);
  font-family: var(--font-mono);
}

.bar-line {
  color: var(--color-grid-bar);
  font-weight: 600;
  font-size: 1.2rem;
  padding: 0 2px;
}
</style>
