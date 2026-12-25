import { describe, expect, test } from 'bun:test';
import { HorizontalWheelGesture } from '@/utils/ui/horizontal-row-scroll.js';

describe('horizontal row wheel gesture', () => {
  test('requires a deliberate distance and fires once during momentum', () => {
    const gesture = new HorizontalWheelGesture<string>();
    expect(gesture.push('first', -35, 0)).toBe(false);
    expect(gesture.offset('first')).toBe(-35);
    expect(gesture.offset('second')).toBe(0);
    expect(gesture.push('first', -45, 10)).toBe(true);
    expect(gesture.offset('first')).toBe(0);
    expect(gesture.push('first', -100, 20)).toBe(false);
    expect(gesture.push('second', -100, 30)).toBe(false);
    expect(gesture.push('second', -100, 280)).toBe(true);
  });

  test('discards a gesture that crosses rows and resets distance on reversal', () => {
    const gesture = new HorizontalWheelGesture<string>();
    expect(gesture.push('first', 60, 0)).toBe(false);
    expect(gesture.push('second', 90, 10)).toBe(false);
    expect(gesture.push('first', 90, 20)).toBe(false);
    expect(gesture.push('first', 70, 300)).toBe(false);
    expect(gesture.push('first', -20, 310)).toBe(false);
    expect(gesture.push('first', -60, 320)).toBe(true);
  });
});
