import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { websiteAutofillEnabledViaBg } from '@/utils/content/content-bg-bridge.js';
import { startContentRuntime } from './content/content-runtime.js';

/** Heavy content runtime, injected by the background only into eligible frames. */
export default defineUnlistedScript(async () => {
  if (await websiteAutofillEnabledViaBg()) startContentRuntime();
});
