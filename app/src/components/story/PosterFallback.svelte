<!-- A still picture of the chapter instead of the live map, with the reason and, where it helps, a way back to 3D. -->
<script lang="ts" module>
  export type StillReason = 'lost' | 'failed' | 'none' | 'unclean';
</script>

<script lang="ts">
  let { chapter, opening, reason, uiStrings, onretry }: {
    chapter: string;
    /** the title is on screen: keep the message clear of it */
    opening: boolean;
    reason: StillReason;
    uiStrings: Record<string, string>;
    onretry: () => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.still.${k}`];
  let missing = $state(false);
  $effect(() => {
    void chapter;
    missing = false;
  });
</script>

<div class="still">
  {#if !missing}
    <picture>
      <source media="(max-width: 900px) and (orientation: portrait)" srcset={`/posters/${chapter}-phone.avif`} />
      <img src={`/posters/${chapter}-desktop.avif`} alt="" onerror={() => (missing = true)} />
    </picture>
  {/if}
  <div class={['message', { opening }]} role="status">
    <p>{t(reason)}</p>
    {#if reason !== 'none'}
      <button type="button" class="btn" onclick={onretry}>{t(reason === 'unclean' ? 'anyway' : 'reload')}</button>
    {/if}
  </div>
</div>

<style>
  .still { position: absolute; inset: 0; background: linear-gradient(#2b3a52, #6b5a5c 45%, #2a2f3c 78%); }
  img { width: 100%; height: 100%; object-fit: cover; }
  .message {
    position: absolute; right: 16px; top: 220px; display: grid; gap: 10px; justify-items: start; max-width: 300px;
    padding: 14px 16px; border-radius: var(--r-card); background: var(--card); pointer-events: auto;
  }
  p { margin: 0; font: var(--type-note); }
  @media (max-width: 900px) { .message { left: 12px; right: 12px; top: calc(max(8px, env(safe-area-inset-top)) + 76px); max-width: none; } .opening { top: 47svh; } }
  @media (orientation: landscape) and (max-height: 500px) { .message { left: auto; right: 12px; top: 56px; max-width: 45vw; } .opening { top: auto; bottom: 64px; max-width: 220px; } }
</style>
