<script lang="ts" generics="Leaf">
import type { Snippet } from 'svelte';
import { t } from 'svelte-i18n';
import type { RuleJoin } from '@/features/automation/engine.js';
import {
  isMatchConditionGroup,
  MATCH_CONDITION_DEPTH,
  MATCH_CONDITION_NODES,
  type MatchCondition,
  type MatchConditionGroup,
  matchConditionSize,
} from '@/features/automation/match-conditions.js';
import { Btn, Dropdown } from '@/ui/components/primitives';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';

let {
  tree = $bindable(),
  createLeaf,
  editor,
}: {
  tree: MatchConditionGroup<Leaf> | undefined;
  createLeaf: () => Leaf;
  editor: Snippet<[Leaf, (leaf: Leaf) => void]>;
} = $props();

const groupOptions = $derived([
  { value: 'all', label: $t('automation.groupAll') },
  { value: 'any', label: $t('automation.groupAny') },
  { value: 'none', label: $t('automation.groupNone') },
]);

function newGroup(): MatchConditionGroup<Leaf> {
  return { join: 'all', children: [createLeaf()] };
}
</script>

{#if tree}
  {@render group(tree, 1, matchConditionSize(tree), (value) => {
    tree = value;
  })}
  <div>
    <Btn
      type="button"
      variant="ghost"
      onclick={(event) => {
        event.stopPropagation();
        tree = undefined;
      }}>{$t('automation.removeConditionGroup')}</Btn
    >
  </div>
{:else}
  <div>
    <Btn
      type="button"
      variant="outline"
      onclick={(event) => {
        event.stopPropagation();
        tree = newGroup();
      }}>{$t('automation.addConditionGroup')}</Btn
    >
  </div>
{/if}

{#snippet group(
  node: MatchConditionGroup<Leaf>,
  depth: number,
  size: number,
  change: (value: MatchConditionGroup<Leaf>) => void
)}
  <fieldset class="dialog-content-stack min-w-0 rounded-lg border border-md-outline-variant p-2">
    <legend class="ui-label">{$t('automation.conditionGroup')}</legend>
    <Dropdown
      label={$t('automation.conditionGroup')}
      value={node.join}
      options={groupOptions}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(join) => change({ ...node, join: join as RuleJoin })}
    />
    {#each node.children as child, index (index)}
      {@const replace = (value: MatchCondition<Leaf>) =>
        change({
          ...node,
          children: node.children.map((entry, position) => (position === index ? value : entry)),
        })}
      {#if isMatchConditionGroup(child)}
        {@render group(child, depth + 1, size, replace)}
      {:else}
        {@render editor(child, replace)}
      {/if}
      {#if node.children.length > 1}
        <Btn
          type="button"
          variant="ghost"
          onclick={(event) => {
            event.stopPropagation();
            change({
              ...node,
              children: node.children.filter((_, position) => position !== index),
            });
          }}>{$t('common.remove')}</Btn
        >
      {/if}
    {/each}
    <div class="flex flex-wrap gap-2">
      {#if size < MATCH_CONDITION_NODES}
        <Btn
          type="button"
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            change({ ...node, children: [...node.children, createLeaf()] });
          }}>{$t('automation.ruleAddCondition')}</Btn
        >
      {/if}
      {#if depth < MATCH_CONDITION_DEPTH && size + 1 < MATCH_CONDITION_NODES}
        <Btn
          type="button"
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            change({ ...node, children: [...node.children, newGroup()] });
          }}>{$t('automation.addConditionGroup')}</Btn
        >
      {/if}
    </div>
  </fieldset>
{/snippet}
