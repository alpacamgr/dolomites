<!-- Honesty label as a word. Colour only supports it. The definition is the string `label.<label>.desc`. -->
<script lang="ts">
  import type { HonestyLabel } from '@/lib/scene-api';

  let { label, uiStrings }: { label: HonestyLabel; uiStrings: Record<string, string> } = $props();
</script>

<span class="label-badge" style:color={`var(--badge-${label})`}>{uiStrings[`label.${label}`]}</span>

<style>
  .label-badge {
    display: inline-block; padding: 1px 8px 2px;
    border: 1px solid currentColor; border-radius: 99px;
    font: 500 12px/1.4 var(--font-sans); white-space: nowrap;
  }
</style>
