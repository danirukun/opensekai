import { mount } from 'svelte';
import EditorApp from './EditorApp.svelte';
import './app.css';
import { startTheme } from './editor/theme.svelte';

startTheme();

const target = document.getElementById('app')!;
const isAsyncLoadSpike =
  import.meta.env.DEV &&
  (import.meta.env.VITE_OPENSEKAI_SPIKE === 'async-asset-load' ||
    new URLSearchParams(location.search).get('spike') === 'async-asset-load');

if (isAsyncLoadSpike) {
  void import('./spike/AsyncLoadSpike.svelte').then(({ default: AsyncLoadSpike }) => {
    mount(AsyncLoadSpike, { target });
  });
} else {
  mount(EditorApp, { target });
}
