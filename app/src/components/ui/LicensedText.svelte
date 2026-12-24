<!-- A credit text whose licence names link to their licences. -->
<script lang="ts">
  import { splitLicenses, type LicenseLink } from '@/lib/story/licenseText';

  let { text, licenses }: { text: string; licenses: LicenseLink[] } = $props();
</script>

{#each splitLicenses(text, licenses) as part}{#if part.url}<a href={part.url} rel="license noopener">{part.text}</a>{:else}{part.text}{/if}{/each}

<style>
  a { color: inherit; }
</style>
