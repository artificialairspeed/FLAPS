import { io } from 'socket.io-client';
import type { RoomSocket } from './RoomController';

/** The app's Socket.IO connection to the serving origin (same options as app.js). */
export function createSocket(): RoomSocket {
  return io(window.location.origin, {
    transports: ['websocket', 'polling'],
    withCredentials: false,
  });
}
