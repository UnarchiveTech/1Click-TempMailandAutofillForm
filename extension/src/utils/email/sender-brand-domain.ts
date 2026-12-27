import { getDomainName, getRootDomain } from '@/utils/security/root-domain.js';
import { isPersonalEmailDomain } from './personal-email-domains.js';

/** Display/icon hint only; never an authorization or ownership boundary. */
export function mailRemovedDomain(domain: string): string {
  const root = getRootDomain(domain);
  const label = getDomainName(root);
  if (isPersonalEmailDomain(root) || !/^[a-z0-9-]+$/i.test(label) || label.startsWith('xn--'))
    return domain;
  const stripped = label
    .replace(/^email-/i, '')
    .replace(/mail/gi, '')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return stripped === label || stripped.length < 2
    ? domain
    : `${stripped}${root.slice(label.length)}`;
}
