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
  /* above the line about the picture */
  .message {
    position: absolute; right: var(--edge); bottom: calc(var(--edge) + 48px); z-index: 1; max-width: 340px;
    display: grid; gap: 12px; justify-items: end; text-align: right; text-wrap: balance; pointer-events: auto;
  }
  .message::before { content: ""; position: absolute; z-index: -1; inset: -72px -64px -64px -96px; background: radial-gradient(closest-side, rgba(18, 21, 28, 0.8) 50%, rgba(18, 21, 28, 0.4) 76%, transparent); }
  p { margin: 0; font: 400 14px/1.5 var(--font-sans); }
  @media (max-width: 900px) and (orientation: portrait) {
    .message { left: var(--edge); bottom: auto; top: calc(var(--rail-end) + 32px); max-width: none; justify-items: start; text-align: left; }
    .opening { top: 47svh; }
  }
  @media (orientation: landscape) and (max-height: 500px) { .message { bottom: 56px; max-width: 45vw; } .opening { max-width: 240px; } }
</style>
