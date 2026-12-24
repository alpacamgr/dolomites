<!-- ?debug=1: what the story controller shows right now. -->
<script lang="ts">
  import type { StoryState } from '@/lib/story/controller';

  let { state, chapterId }: { state: StoryState; chapterId: string } = $props();
</script>

<pre aria-hidden="true">#{state.chapter} {chapterId} shot {state.frame.stop} {state.frame.view}
{state.frame.time.value.toFixed(2)} {state.frame.time.unit}, reads {state.shownMa.toFixed(3)} Ma
{state.loading ? 'loading' : 'idle'} {state.health}{state.ink ? ' ink' : ''}</pre>

<style>
  pre {
    position: fixed; right: 8px; top: 50%; z-index: 60; margin: 0; padding: 6px 10px;
    background: rgba(18, 21, 28, 0.85); color: var(--paper); font: 12px/1.4 ui-monospace, Consolas, monospace; pointer-events: none;
  }
</style>
