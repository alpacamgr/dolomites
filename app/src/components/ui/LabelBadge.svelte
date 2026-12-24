<!-- How sure something is, in one word. The definition is the string `label.<label>.desc`. -->
<script lang="ts">
  import type { HonestyLabel } from '@/lib/scene-api';

  let { label, uiStrings }: { label: HonestyLabel; uiStrings: Record<string, string> } = $props();
</script>

<span>{uiStrings[`label.${label}`]}</span>

<style>
  span { font-weight: 600; white-space: nowrap; }
</style>
