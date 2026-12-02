import '@jetstream/assets/reset.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { RoomController } from './room/RoomController';
import { createSocket } from './room/socket';

// Created and started once, outside React (decision A4).
const controller = new RoomController({ socket: createSocket() });
controller.start();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element');
}

createRoot(rootElement).render(
  <StrictMode>
    <App controller={controller} />
  </StrictMode>,
);
