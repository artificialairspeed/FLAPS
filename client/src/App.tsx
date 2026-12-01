import { AppContainer, BreakpointProvider, SWAThemeProvider } from '@jetstream/themes';
import { Header } from '@jetstream/core';

export interface AppProps {
  /** Placeholder until FEAT-002 introduces RoomController. */
  controller?: unknown;
}

export function App(_props: AppProps) {
  return (
    // SWAThemeProvider calls useBreakpoint(), so BreakpointProvider must be the outer provider.
    <BreakpointProvider>
      <SWAThemeProvider theme="jetstream" forceDark>
        <AppContainer>
          <Header level={1}>Fibonacci Lean Agile Pointing System</Header>
        </AppContainer>
      </SWAThemeProvider>
    </BreakpointProvider>
  );
}
