<script lang="ts">
import { type Snippet, setContext } from 'svelte';

let {
  active,
  view,
  children,
}: {
  active: boolean;
  view: import('@/features/address/workspace-tabs.js').UtilityView;
  children: Snippet;
} = $props();
setContext('workspace-visible', () => active);
</script>

<div
  class="min-h-0 flex-1 flex-col overflow-hidden"
  style:display={active ? 'flex' : 'none'}
  inert={!active}
  data-utility-page={view}
>
  {@render children()}
</div>
