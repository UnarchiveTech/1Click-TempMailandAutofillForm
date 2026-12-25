import type { AddressLabel } from '@/utils/types.js';

export type PreviewValue = string | boolean | number | { key: string } | undefined;

export type PreviewChange = {
  labelKey: string;
  before: PreviewValue;
  after: PreviewValue;
};

export function previewChange(
  labelKey: string,
  before: PreviewValue,
  after: PreviewValue
): PreviewChange[] {
  return before === after ? [] : [{ labelKey, before, after }];
}

export function previewAddressLabel(before?: AddressLabel, after?: AddressLabel): PreviewChange[] {
  return [
    ...previewChange('automation.addressLabel', before?.text, after?.text),
    ...previewChange('automation.previewAddressLabelColor', before?.color, after?.color),
  ];
}
