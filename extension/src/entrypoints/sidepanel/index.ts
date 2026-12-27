import { mount } from 'svelte';
import { watchUiPresence } from '@/utils/storage/mail-expected.js';
import App from './Sidepanel.svelte';
import '../../styles.css';

const api =
  (window as { browser?: unknown }).browser ?? (window as { chrome?: unknown }).chrome ?? {};
(window as { browser?: unknown; chrome?: unknown }).browser = api;
(window as { browser?: unknown; chrome?: unknown }).chrome = api;

const target = document.getElementById('app');
if (target) {
  mount(App, { target });
  watchUiPresence();
}
