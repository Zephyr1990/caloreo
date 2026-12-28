import { render } from 'preact';
import { App } from './app';
import { startServiceWorker } from './lib/pwa';
import './styles.css';

render(<App />, document.getElementById('app')!);

startServiceWorker();
