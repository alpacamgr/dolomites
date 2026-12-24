<!-- The icons of the finder: one grid, one stroke. -->
<script lang="ts" module>
  const PATHS = {
    back: 'M12 4l-6 6 6 6', up: 'M4 12l6-6 6 6', down: 'M4 8l6 6 6-6',
    plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', close: 'M5 5l10 10M15 5L5 15',
    search: 'M8.6 3.2a5.4 5.4 0 1 0 0 10.8 5.4 5.4 0 0 0 0-10.8zM12.6 12.6L17 17',
    /** you may look */
    eye: 'M1.8 10S4.8 4.8 10 4.8 18.2 10 18.2 10 15.2 15.2 10 15.2 1.8 10 1.8 10zM10 7.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z',
    /** you need a paper for it */
    paper: 'M5 2.8h7l3 3v11.4H5zM7.6 8.4h4.8M7.6 11.4h4.8',
    danger: 'M10 3.2l7.6 13.2H2.4zM10 8v4M10 14.2v.1',
    /** a signpost: stay on the path */
    path: 'M10 2.8v14.4M10 4.4h5.4l1.8 2-1.8 2H10M10 9.8H4.6l-1.8 2 1.8 2H10',
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
  svg { flex: none; display: block; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
</style>
