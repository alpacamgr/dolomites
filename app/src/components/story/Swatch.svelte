<script lang="ts">
  import type { KeyEntry } from '@/lib/story/key';

  let { entry }: { entry: Pick<KeyEntry, 'kind' | 'color'> } = $props();
</script>

<i class={entry.kind} style:--c={entry.color} aria-hidden="true"></i>

<style>
  /* the colour is the information: keep it in forced-colours mode, here and at the other swatches */
  i { forced-color-adjust: none; flex: none; display: inline-block; width: 12px; height: 12px; border-radius: 3px; }
  .fill { background: var(--c); }
  .line, .dash { width: 16px; height: 0; border-top: 3px solid var(--c); border-radius: 0; box-shadow: 0 0 0 1px rgba(255, 244, 228, 0.6); }
  .dash { box-shadow: none; }
  .dash { border-top-style: dashed; }
  .glow { border-radius: 50%; background: radial-gradient(#fffaf0 28%, var(--c) 45%, transparent 72%); }
  /* half sea, half land; two flat colours, because a gradient costs a slow first paint */
  .relief { border-left: 6px solid #7398a1; background: #b3a07c; }
</style>
