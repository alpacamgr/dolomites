<!-- One line under every fact: its honesty label as a word, then its source. -->
<script lang="ts">
  import LabelBadge from '../ui/LabelBadge.svelte';
  import type { HonestyLabel } from '@/lib/scene-api';
  import type { Strings } from '@/lib/crystals/text';

  let { label, text, href, uiStrings }: { label?: HonestyLabel; text: string; href?: string; uiStrings: Strings } = $props();
</script>

<p class="source">
  {#if label}<LabelBadge {label} {uiStrings} />{/if}
  {#if href}<a {href}>{text}</a>{:else}<span>{text}</span>{/if}
</p>

<style>
  .source { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 6px 0 0; font: 400 12px/1.45 var(--font-sans); color: var(--paper-2); }
  a { color: var(--glow); }
</style>
