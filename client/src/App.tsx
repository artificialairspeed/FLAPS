import { AppContainer, BreakpointProvider, SWAThemeProvider } from '@jetstream/themes';
import { AppShell } from './components/AppShell';
import type { RoomController } from './room/RoomController';
import { RoomProvider } from './room/RoomContext';
import './styles/app.css';

export interface AppProps {
  /** Created once in main.tsx (outside React) so StrictMode never doubles the socket. */
  controller: RoomController;
}

export function App({ controller }: AppProps) {
  return (
    // SWAThemeProvider calls useBreakpoint(), so BreakpointProvider must be the outer provider.
    <BreakpointProvider>
      <SWAThemeProvider theme="jetstream" forceDark>
        <AppContainer>
          <RoomProvider controller={controller}>
            <AppShell />
          </RoomProvider>
        </AppContainer>
      </SWAThemeProvider>
    </BreakpointProvider>
  );
}
