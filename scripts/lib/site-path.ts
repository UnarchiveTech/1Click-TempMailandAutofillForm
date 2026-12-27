/** Shared deployment slug for the documentation and interactive demo. */
export function siteSlug(value = process.env.SITE_SLUG || 'temp-mail'): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new Error('SITE_SLUG must contain lowercase letters, digits and single hyphens');
  }
  return value;
}

export function siteBasePath(): string {
  return `/${siteSlug()}/`;
}

/** Keep previously published paths working when SITE_SLUG changes. */
export function previousSiteSlugs(
  current = siteSlug(),
  extra = process.env.SITE_PREVIOUS_SLUGS || ''
): string[] {
  return [
    ...new Set([
      '1click',
      'temp-mail',
      ...extra
        .split(',')
        .map((slug) => slug.trim())
        .filter(Boolean),
    ]),
  ]
    .map((slug) => siteSlug(slug))
    .filter((slug) => slug !== current);
}

export function demoRedirects(current = siteSlug(), previous = previousSiteSlugs(current)): string {
  return previous
    .map((slug) => `/${slug} /${current}/ 301\n/${slug}/* /${current}/:splat 301\n`)
    .join('');
}
