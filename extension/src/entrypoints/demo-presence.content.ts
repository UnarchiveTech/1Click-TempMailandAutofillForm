import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: ['https://demo.unarchive.tech/*'],
  runAt: 'document_start',
  main() {
    // This is a presentation hint for the install links on our demo site.
    document.documentElement.setAttribute('data-1click-installed', '');
  },
});
