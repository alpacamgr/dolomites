<script lang="ts">
  import type { KeyEntry } from '@/lib/story/key';

  let { entry }: { entry: Pick<KeyEntry, 'kind' | 'color'> } = $props();
</script>

<i class={entry.kind} style:--c={entry.color} aria-hidden="true"></i>

<style>
  i { flex: none; display: inline-block; width: 18px; height: 12px; border-radius: 3px; }
  .fill { background: var(--c); }
  .line, .dash { height: 0; border-top: 3px solid var(--c); border-radius: 0; box-shadow: 0 0 0 1px rgba(255, 244, 228, 0.6); }
  .dash { box-shadow: none; }
  .dash { border-top-style: dashed; }
  .ring { width: 12px; margin: 0 3px; border: 3px solid var(--c); border-radius: 50%; }
  .relief { background: linear-gradient(90deg, #1c2f43, #7398a1 42%, #94886a 42%, #dcc09b); }
</style>
