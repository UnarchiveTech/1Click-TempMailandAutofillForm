export const VIRUS_TOTAL_ORIGIN = 'https://www.virustotal.com/*';
export type ReputationStatus =
  | 'report'
  | 'unknown'
  | 'disabled'
  | 'keyRequired'
  | 'locked'
  | 'rateLimited'
  | 'unavailable'
  | 'permissionRequired'
  | 'tooLarge'
  | 'missing';
export interface AttachmentReputation {
  status: ReputationStatus;
  sha256?: string;
  malicious?: number;
  suspicious?: number;
  undetected?: number;
  analyzedAt?: number;
  checkedAt?: number;
  cached?: boolean;
}
