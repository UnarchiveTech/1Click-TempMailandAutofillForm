<script lang="ts" generics="Leaf">
import type { Snippet } from 'svelte';
import { t } from 'svelte-i18n';
import {
  ACTION_CONDITION_DEPTH,
  ACTION_CONDITION_NODES,
  type ActionMatchGuards,
} from '@/features/automation/action-text-guards.js';
import type { RuleJoin } from '@/features/automation/engine.js';
import {
  isMatchConditionGroup,
  type MatchCondition,
  type MatchConditionGroup,
  matchConditionSize,
} from '@/features/automation/match-conditions.js';
import { Btn, Checkbox, Dropdown } from '@/ui/components/primitives';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';

let {
  options,
  conditions = $bindable(),
  createLeaf,
  editor,
}: {
  options: { value: string; label: string }[];
  conditions: ActionMatchGuards<Leaf>;
  createLeaf: () => Leaf;
  editor: Snippet<[Leaf, (leaf: Leaf) => void]>;
} = $props();

let selected = $state('');
const action = $derived(
  options.find(({ value }) => value === selected)?.value ?? options[0]?.value
);
const groupOptions = $derived([
  { value: 'all', label: $t('automation.groupAll') },
  { value: 'any', label: $t('automation.groupAny') },
  { value: 'none', label: $t('automation.groupNone') },
]);

function update(key: string, mode: 'if' | 'unless', condition?: MatchCondition<Leaf>) {
  const next = { ...conditions[key] };
  if (condition !== undefined) next[mode] = condition;
  else delete next[mode];
  if (next.if || next.unless) conditions = { ...conditions, [key]: next };
  else {
    const all = { ...conditions };
    delete all[key];
    conditions = all;
  }
}

function newGroup(...children: MatchCondition<Leaf>[]): MatchConditionGroup<Leaf> {
  return { join: 'all', children };
}
</script>

{#if action}
  <fieldset class="dialog-content-stack">
    <legend class="ui-label">{$t('automation.actionConditions')}</legend>
    <Dropdown
      label={$t('automation.actionToGuard')}
      value={action}
      {options}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(value) => {
        selected = String(value);
      }}
    />
    {#each ['if', 'unless'] as const as mode (mode)}
      {@const condition = conditions[action]?.[mode]}
      <label class="flex items-center gap-2 ui-label">
        <Checkbox
          checked={condition !== undefined}
          onchange={(event) =>
            update(action, mode, event.currentTarget.checked ? newGroup(createLeaf()) : undefined)}
        />
        {$t(mode === 'if' ? 'automation.actionOnlyIf' : 'automation.actionUnless')}
      </label>
      {#if condition !== undefined}
        {@const root = isMatchConditionGroup(condition) ? condition : newGroup(condition)}
        {@render conditionGroup(root, 1, matchConditionSize(root), (value) =>
          update(action, mode, value)
        )}
      {/if}
    {/each}
  </fieldset>
{/if}

{#snippet conditionGroup(
  group: MatchConditionGroup<Leaf>,
  depth: number,
  size: number,
  change: (value: MatchConditionGroup<Leaf>) => void
)}
  <fieldset class="dialog-content-stack min-w-0 rounded-lg border border-md-outline-variant p-2">
    <legend class="ui-label">{$t('automation.conditionGroup')}</legend>
    <Dropdown
      label={$t('automation.conditionGroup')}
      value={group.join}
      options={groupOptions}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(join) => change({ ...group, join: join as RuleJoin })}
    />
    {#each group.children as child, index (index)}
      {@const replace = (value: MatchCondition<Leaf>) =>
        change({
          ...group,
          children: group.children.map((entry, position) => (position === index ? value : entry)),
        })}
      {#if isMatchConditionGroup(child)}
        {@render conditionGroup(child, depth + 1, size, replace)}
      {:else}
        {@render editor(child, replace)}
      {/if}
      {#if group.children.length > 1}
        <Btn
          type="button"
          variant="ghost"
          onclick={(event) => {
            event.stopPropagation();
            change({
              ...group,
              children: group.children.filter((_, position) => position !== index),
            });
          }}>{$t('common.remove')}</Btn
        >
      {/if}
    {/each}
    <div class="flex flex-wrap gap-2">
      {#if size < ACTION_CONDITION_NODES}
        <Btn
          type="button"
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            change({ ...group, children: [...group.children, createLeaf()] });
          }}>{$t('automation.ruleAddCondition')}</Btn
        >
      {/if}
      {#if depth < ACTION_CONDITION_DEPTH && size + 1 < ACTION_CONDITION_NODES}
        <Btn
          type="button"
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            change({ ...group, children: [...group.children, newGroup(createLeaf())] });
          }}>{$t('automation.addConditionGroup')}</Btn
        >
      {/if}
    </div>
  </fieldset>
{/snippet}
