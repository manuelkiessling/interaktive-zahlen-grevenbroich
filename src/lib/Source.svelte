<script lang="ts">
  import { SOURCES, type SourceId } from '../data';
  import { day } from './format';

  let { ids, extra = undefined }: { ids: SourceId[]; extra?: import('svelte').Snippet } = $props();
</script>

<p class="source">
  Quelle: Stadt Grevenbroich, Open-Data-Portal des Rhein-Kreises Neuss (Lizenz CC0):
  {#each ids as id, i}
    <a href={SOURCES[id].url}>{SOURCES[id].title.replace(/^Grevenbroich: /, '')}</a> (Stand {day(SOURCES[id].modified)}){i < ids.length - 1 ? '; ' : '.'}
  {/each}
  {#if extra}{@render extra()}{/if}
</p>
