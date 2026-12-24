<!-- Dev page only: hands the engine of panel.ts to the toy. -->
<script lang="ts">
  import LatitudeGuess from '@/components/play/LatitudeGuess.svelte';
  import type { SceneEngine } from '@/lib/scene-api';
  let toy = $state<{ engine: SceneEngine; strings: Record<string, string> } | null>(null);
  $effect(() => {
    const take = () => { toy = (window as unknown as { __toy?: typeof toy }).__toy ?? null; };
    take();
    window.addEventListener('globe-dev', take);
    return () => window.removeEventListener('globe-dev', take);
  });
</script>
{#if toy}<LatitudeGuess engine={toy.engine} uiStrings={toy.strings} />{/if}
