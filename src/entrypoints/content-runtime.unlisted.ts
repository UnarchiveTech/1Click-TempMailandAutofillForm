import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { websiteAutofillEnabled } from '@/features/settings/feature-mode.js';
import { startContentRuntime } from './content/content-runtime.js';

/** Heavy content runtime, injected by the background only into eligible frames. */
export default defineUnlistedScript(async () => {
  if (await websiteAutofillEnabled()) startContentRuntime();
});
