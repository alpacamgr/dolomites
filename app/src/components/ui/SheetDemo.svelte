<!-- Dummy content for the Sheet on /en/dev/foundations/. Development only. -->
<script lang="ts">
  import Sheet, { type SheetHeight } from './Sheet.svelte';
  import LabelBadge from './LabelBadge.svelte';

  let { uiStrings }: { uiStrings: Record<string, string> } = $props();
  let height = $state<SheetHeight>('closed');
  let grabFocus = $state(true);
  let cover = $state({ right: 0, bottom: 0 });
  const labels = ['observed', 'modeled', 'interpreted', 'illustrative'] as const;

  function show(h: SheetHeight, focus: boolean) {
    grabFocus = focus;
    height = h;
  }
</script>

<p>
  <button type="button" class="btn btn-primary" data-open="half" onclick={() => show('half', true)}>Open like the key</button>
  <button type="button" class="btn" data-open="peek" onclick={() => show('peek', false)}>Open like a map press</button>
</p>
<p>State: <output data-state>{height} right {cover.right} bottom {cover.bottom}</output></p>

<Sheet bind:height title="PLACEHOLDER rock name" {uiStrings} {grabFocus} oncover={(c) => (cover = c)}>
  <p style="margin-top: 0">PLACEHOLDER line that shows at peek.</p>
  {#each labels as label}
    <p><LabelBadge {label} {uiStrings} /> {uiStrings[`label.${label}.desc`]}</p>
  {/each}
  {#each Array(8) as _, i}
    <p>PLACEHOLDER paragraph {i + 1}, long enough to make the sheet scroll at half height on a phone.</p>
  {/each}
  <p><a href="#end" style="color: var(--glow)" data-last>Last link</a></p>
</Sheet>
