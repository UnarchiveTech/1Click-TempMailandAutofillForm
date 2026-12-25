import { expect, test } from 'bun:test';
import { cleanupDom, renderComponent, unmountComponent } from '../../helpers/svelte-harness.js';

test('shared icon geometry keeps instance classes, directions and filled variants independent', async () => {
  const instances: unknown[] = [];
  try {
    const render = async (props: Record<string, unknown>) => {
      const result = await renderComponent('src/ui/components/icons/Icon.svelte', props);
      instances.push(result.instance);
      return result.target.querySelector('svg');
    };
    const left = await render({ name: 'chevronLeft', class: 'left-only' });
    const right = await render({ name: 'chevronRight', class: 'right-only' });
    expect(left?.getAttribute('class')).toContain('left-only');
    expect(left?.getAttribute('style')).toContain('90deg');
    expect(right?.getAttribute('style')).toContain('-90deg');
    const outline = await render({ name: 'star', filled: false, class: 'outline-only' });
    const filled = await render({ name: 'star', filled: true });
    expect(outline?.querySelector('path')?.getAttribute('d')).not.toBe(
      filled?.querySelector('path')?.getAttribute('d')
    );
    const alias = await render({ name: 'gitHub' });
    const original = await render({ name: 'github' });
    expect(alias?.innerHTML).toBe(original?.innerHTML);
    expect(outline?.getAttribute('class')).toContain('outline-only');
    expect(await render({ name: 'unknown-icon' })).toBeNull();
  } finally {
    for (const instance of instances) await unmountComponent(instance);
    cleanupDom();
  }
});
