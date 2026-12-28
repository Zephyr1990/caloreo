import { render } from 'preact';
import { App } from './app';
import { watchDayChange } from './lib/dates';
import { startServiceWorker } from './lib/pwa';
import './styles.css';

render(<App />, document.getElementById('app')!);

watchDayChange();
startServiceWorker();
