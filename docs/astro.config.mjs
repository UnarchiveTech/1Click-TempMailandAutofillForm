import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import svelte from '@astrojs/svelte';
import { defineConfig } from 'astro/config';
import { siteBasePath } from '../scripts/lib/site-path.ts';
import { rewriteDocsLinks } from './markdown-links.mjs';

const base = process.env.DOCS_BASE_PATH || siteBasePath();

export default defineConfig({
  site: 'https://docs.unarchive.tech',
  base,
  trailingSlash: 'always',
  markdown: { processor: unified({ remarkPlugins: [rewriteDocsLinks(base)] }) },
  integrations: [
    starlight({
      title: 'AltBox docs',
      favicon: '/favicon.png',
      components: { Footer: './src/components/Footer.astro' },
      sidebar: [
        {
          label: 'Documentation',
          items: [
            { label: 'Overview', slug: '' },
            { label: 'Installation', slug: 'installation' },
            { label: 'Mailbox', slug: 'mailbox' },
            { label: 'Autofill', slug: 'autofill' },
            { label: 'Automation', slug: 'automation' },
            { label: 'Settings', slug: 'settings' },
            { label: 'Privacy', slug: 'privacy' },
            { label: 'WebMCP', slug: 'webmcp' },
          ],
        },
      ],
    }),
    svelte(),
  ],
});
