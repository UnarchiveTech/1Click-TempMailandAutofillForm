import { expect, test } from 'bun:test';
import { getIconSvg } from '@/ui/components/icons/icon-svg.js';

test('SVG paint and size options cannot create attributes, elements or remote paint loads', () => {
  for (const color of [
    '" onload="alert(1)',
    '"><script>alert(1)</script>',
    'url(https://tracker.example/a.svg)',
    'red;stroke:url(https://tracker.example/a)',
  ]) {
    const svg = getIconSvg('logoMark', {
      color,
      size: '16" onload="alert(1)' as unknown as number,
    });
    expect(svg).not.toContain('onload');
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('https:');
    expect(svg).toContain('width="16"');
    expect(svg).toContain('fill="currentColor"');
  }
  for (const size of [NaN, Infinity, -1, 0, 513])
    expect(getIconSvg('mail', { size })).toContain('width="16"');
  for (const color of ['currentColor', '#ffffff', 'var(--md-primary)', 'rgb(12, 34, 56)', 'white'])
    expect(getIconSvg('mail', { color, size: 24 })).toContain(`fill="${color}"`);
});
