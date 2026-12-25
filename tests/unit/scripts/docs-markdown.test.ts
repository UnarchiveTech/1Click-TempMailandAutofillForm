import { expect, test } from 'bun:test';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { rewriteDocsLinks } from '../../../docs-site/markdown-links.mjs';

test('renders Markdown and rewrites legacy links for a custom docs base', async () => {
  const processor = await createMarkdownProcessor({
    remarkPlugins: [rewriteDocsLinks('/future-mail/')],
  });
  const result = await processor.render(
    '# Title\n\n1. First\n2. Second\n\n[Mailbox](/1click/mailbox/)'
  );
  expect(result.code).toContain('<ol>');
  expect(result.code).toContain('href="/future-mail/mailbox/"');
  expect(result.code).not.toContain('<h1');
});
