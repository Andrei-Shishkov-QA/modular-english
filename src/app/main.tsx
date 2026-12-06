import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { createPlatform } from './platform';
import { Router } from './router';
import './styles.css';

// Сервис-воркер: кэширует приложение для работы офлайн и тихо обновляет его.
registerSW({ immediate: true });

const platform = createPlatform();
const root = document.getElementById('root');
if (root) render(<Router platform={platform} />, root);
