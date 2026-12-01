import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { RoomController, RoomSnapshot } from './RoomController';

const RoomContext = createContext<RoomController | null>(null);

export interface RoomProviderProps {
  controller: RoomController;
  children?: ReactNode;
}

/** Makes the (already created) RoomController available to the tree. */
export function RoomProvider({ controller, children }: RoomProviderProps) {
  return <RoomContext.Provider value={controller}>{children}</RoomContext.Provider>;
}

/** Current room snapshot plus the controller's action methods. */
export function useRoom(): { snap: RoomSnapshot; actions: RoomController } {
  const controller = useContext(RoomContext);
  if (!controller) {
    throw new Error('useRoom must be used within a RoomProvider');
  }
  const snap = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  return { snap, actions: controller };
}
