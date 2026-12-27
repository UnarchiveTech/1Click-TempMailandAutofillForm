# 1Click documentation POC

This is an Astro Starlight documentation site with Svelte component support, generated at `/temp-mail/` by default. Source Markdown and MDX files live in `content/`. Set `SITE_SLUG` to change the path for both the docs and demo; use lowercase letters, digits and single hyphens.

## Local workflow

```bash
bun run build
bun run docs:screenshots
bun run docs:validate
```

`docs:screenshots` loads the real unpacked Chrome extension in Playwright at the popup viewport size of `360×600`, seeds deterministic demo storage, and writes light/dark screenshots to `docs-site/public/screenshots/`. `docs:build` copies those assets and renders Markdown content into `docs-site/dist/`.

## Hosting

The main-branch workflow builds the real extension screenshots, validates the site, and deploys the generated files under `/$SITE_SLUG/` on the `gh-pages` branch with the custom domain `docs.unarchive.tech`. The default production path is `/temp-mail/`. Set the GitHub repository variable `SITE_SLUG` to change both sites' paths.

Enable GitHub Pages with **Deploy from a branch** using `gh-pages`, then configure the `docs.unarchive.tech` DNS record and custom-domain settings. The PR workflow uses the same branch and preserves its `pr-preview/` directory while publishing previews such as `/pr-preview/pr-123/`.

The generated site uses absolute asset and page URLs under the configured slug in production. The PR workflow sets a temporary base path so preview navigation and screenshots resolve correctly there too. The root URL and existing pages under `1click` and `temp-mail` redirect to the current slug. When retiring another slug, add it to the comma-separated `SITE_PREVIOUS_SLUGS` repository variable before deployment; retain all earlier custom slugs in that list. GitHub Pages redirects cover generated documentation pages, not arbitrary old asset URLs.
