/**
 * Word-boundary field classification. Substring selectors such as
 * `[name*="city"]` or `[name*="age"]` also match `capacity` or `message`, so
 * attribute text is split into words (camelCase, `_`, `-`, digits) and each
 * word is matched whole.
 */
import { safeId, safeName } from '@/utils/security/dom-safe.js';

export function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
}

/** Words of a control's name, id and autocomplete token (plus any extra text). */
export function fieldWords(el: Element, extra = ''): string[] {
  const input = el as HTMLInputElement;
  return splitWords(
    `${safeName(input)} ${safeId(input)} ${el.getAttribute('autocomplete') || ''} ${extra}`
  );
}

/** Qualifiers that sites glue in front of a field name (`billingcity`). */
const QUALIFIER =
  '(?:billing|shipping|ship|bill|home|mailing|user|customer|contact|current|primary|applicant)?';
const word = (stems: string): RegExp => new RegExp(`^${QUALIFIER}(?:${stems})$`);

export const CITY_WORD = word('city|town|cityname');
export const ZIP_WORD = word('zip|zipcode|postal|postalcode|postcode|pincode');
export const STATE_WORD = word('state|province|statecode|statename');
export const REGION_WORD = word('region');
export const COUNTRY_WORD = word('country|nation|nationality|citizenship|countrycode|countryname');
export const GENDER_WORD = word('gender|sex');
export const DOB_WORD = /^(?:dob|bday|birth|birthday|birthdate|dateofbirth)$/;
const STREET_WORD = word('address|addr|street|streetaddress|addressline');
/** An "address" that is not a postal one. */
const NOT_POSTAL_WORD =
  /^(?:email|mail|ip|wallet|mac|web|url|site|crypto|bitcoin|btc|eth|contract|username|password|phone|mobile)$/;

export const anyWord = (words: string[], re: RegExp): boolean => words.some((w) => re.test(w));

export function isStreetAddressWords(words: string[]): boolean {
  return (
    anyWord(words, STREET_WORD) &&
    ![NOT_POSTAL_WORD, CITY_WORD, ZIP_WORD, STATE_WORD, COUNTRY_WORD].some((re) =>
      anyWord(words, re)
    )
  );
}

/** True when `needle` occurs in `haystack` as whole word(s): "male" is not in "female". */
export function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(haystack);
}
