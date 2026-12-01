import '@jetstream/assets/reset.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

// Placeholder until FEAT-002 introduces RoomController (created once, outside React).
const controller = null;

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element');
}

createRoot(rootElement).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
