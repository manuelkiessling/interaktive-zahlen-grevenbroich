<script lang="ts">
  import { SOURCES, type SourceId } from '../data';
  import { day } from './format';

  let { ids, extra = undefined }: { ids: SourceId[]; extra?: import('svelte').Snippet } = $props();

  const LICENSE: Record<string, string> = {
    'Creative Commons CC Zero License (cc-zero)': 'CC0',
    'Creative Commons Namensnennung – 4.0 International (CC BY 4.0)': 'CC BY 4.0',
    'Datenlizenz Deutschland Namensnennung 2.0': 'dl-de/by-2-0',
    'Datenlizenz Deutschland – Zero – Version 2.0': 'dl-de/zero-2-0',
  };
  const info = (id: SourceId) => {
    const s = SOURCES[id] as { title: string; publisher: string | null; license: string; modified: string; url: string };
    return {
      title: s.title.replace(/^(Grevenbroich|Rhein-Kreis Neuss|Stadt Grevenbroich): /, ''),
      by: [s.publisher, LICENSE[s.license] ?? s.license].filter(Boolean).join(', '),
      modified: s.modified,
      url: s.url,
    };
  };
</script>

<p class="source">
  Quelle: Open-Data-Portal des Rhein-Kreises Neuss:
  {#each ids.map(info) as s, i}
    <a href={s.url}>{s.title}</a> ({s.by}; Stand {day(s.modified)}){i < ids.length - 1 ? '; ' : '.'}
  {/each}
  {#if extra}{@render extra()}{/if}
</p>
