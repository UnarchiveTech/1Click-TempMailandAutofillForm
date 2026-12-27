import { describe, expect, test } from 'bun:test';
import { startReadyContext } from '../../e2e/extension-startup';

describe('extension test browser startup', () => {
  test('disposes a context whose worker never starts and returns a fresh one', async () => {
    let opened = 0;
    const disposed: number[] = [];
    const result = await startReadyContext(
      async () => ++opened,
      async (context) => {
        if (context === 1) throw new Error('worker timeout');
      },
      async (context) => {
        disposed.push(context);
      }
    );
    expect(result).toBe(2);
    expect(disposed).toEqual([1]);
  });

  test('reports the last failure after disposing all failed contexts', async () => {
    let opened = 0;
    const disposed: number[] = [];
    await expect(
      startReadyContext(
        async () => ++opened,
        async () => {
          throw new Error('worker timeout');
        },
        async (context) => {
          disposed.push(context);
        },
        2
      )
    ).rejects.toThrow('after 2 attempts');
    expect(disposed).toEqual([1, 2]);
  });
});
