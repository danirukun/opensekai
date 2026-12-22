<script lang="ts">
 import { wireBounds } from '../blueprints/wire-bounds';

 let { path }: { path: string } = $props();
 const bounds = $derived(wireBounds(path));
</script>

<!-- The wide transparent path is the pointer target; the thin path is what the operator sees. -->
{#if bounds}
 <svg
  class="bp-wire"
  data-testid="connection"
  style="left:{bounds.x}px;top:{bounds.y}px;width:{bounds.width}px;height:{bounds.height}px"
  viewBox="{bounds.x} {bounds.y} {bounds.width} {bounds.height}"
 ><path class="bp-wire-hit" d={path} /><path class="bp-wire-line" d={path} /></svg>
{/if}
