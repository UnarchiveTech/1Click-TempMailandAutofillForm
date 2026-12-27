import type { Snippet } from 'svelte';

export const MANAGEMENT_DIALOG = Symbol('management-dialog');

export interface ManagementStep {
  title: () => string | undefined;
  subtitle: () => string | undefined;
  content: () => Snippet | undefined;
  footer: () => Snippet | undefined;
  close: () => void;
  dirty: () => boolean;
  busy: () => boolean;
}

export interface ManagementDialogContext {
  register: (step: ManagementStep) => () => void;
  back: () => void;
}
