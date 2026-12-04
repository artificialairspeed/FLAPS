import { ContentAreaContainer, Header, InlineNotification, Link, ToastPortal, type ToastProps } from '@jetstream/core';
import { Breadcrumbs, NavOption, SideNav, Tabs } from '@jetstream/navigation';
import { useBreakpoint } from '@jetstream/themes';
import { useRef, useState } from 'react';
import { TOAST_SECONDS } from '../room/constants';
import { useRoom } from '../room/RoomContext';
import { AppFooter } from './AppFooter';
import { Board } from './Board';
import { RoomBar } from './RoomBar';
import { useFitZoom } from './useFitZoom';

/** TRIO-style frame: SideNav, breadcrumbs, page title, room bar, Estimate tab over the slate panel. */
export function AppShell() {
  const { snap, actions } = useRoom();
  const [navExpanded, setNavExpanded] = useState(true);
  const frameRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  // Phones (sm) scroll the page normally; from md up the room scales to fit.
  const { sm: isPhone } = useBreakpoint();
  useFitZoom(frameRef, fitRef, !isPhone);
  const state = snap.roomState;
  const roomId = state?.roomId || snap.currentRoom;

  const toasts: ToastProps[] = snap.toasts.map((t) => ({
    id: String(t.id),
    messageType: t.kind === 'warn' ? 'warning' : t.kind,
    children: t.message,
    visible: true,
    duration: TOAST_SECONDS,
    // FLAPS auto-dismisses every kind, errors included (as app.js did).
    overridePersistentType: true,
    onClose: () => actions.dismissToast(t.id),
  }));

  return (
    <>
      <SideNav
        id="flaps-nav"
        useBanner={false}
        customProductImageExpanded={
          <img
            // Jetstream spacing token: lift the logo 5px into the SideNav's 24px top gutter.
            className="flaps-nav-logo -mt-5"
            src="/sidenav-logo-expanded.png"
            alt="FLAPS"
            width={136}
            height={136}
          />
        }
        customProductImageCollapsed={
          <img className="flaps-nav-logo" src="/sidenav-logo-collapsed.png" alt="FLAPS" width={32} height={32} />
        }
        height={100}
        expanded={navExpanded}
        onExpandChange={setNavExpanded}
        aria-label="FLAPS navigation"
        primaryActions={[
          <NavOption
            key="nav-room"
            id="nav-room"
            label="Estimation Room"
            icon={{ iconName: 'list' }}
            isPrimaryOption
            expanded={navExpanded}
            active
          />,
        ]}
      />
      <div ref={frameRef} className="flaps-main">
        <div ref={fitRef} className="flaps-fit">
          <main className="flex flex-col gap-4 px-24 pt-24 shrink-0">
            <Breadcrumbs
              id="flaps-breadcrumbs"
              links={[
                <Link key="root" href="/">
                  FLAPS
                </Link>,
                // Breadcrumbs styles the last anchor as the current page. The current
                // crumb does not navigate (plan A9: a plain label); its href is the full
                // current URL so it never drops the facilitator's ?mod= key.
                <Link
                  key="current"
                  href={`${window.location.pathname}${window.location.search}`}
                  aria-current="page"
                  onClick={(e) => e.preventDefault()}
                >
                  {roomId ? `Room ${roomId}` : 'New Room'}
                </Link>,
              ]}
            />
            <Header level={1}>Fibonacci Lean Agile Pointing System</Header>
            <RoomBar />
            {snap.reconnectFailed ? (
              <InlineNotification id="reconnect-failed" messageType="error" visible>
                Unable to rejoin. Please join manually.
              </InlineNotification>
            ) : null}
            {snap.mainVisible ? (
              <Tabs
                id="room-tabs"
                tabs={[
                  {
                    id: 'tab-estimate',
                    tabTitle: 'Estimate',
                    content: (
                      <ContentAreaContainer>
                        <Board />
                      </ContentAreaContainer>
                    ),
                  },
                ]}
              />
            ) : null}
          </main>
          {/*
           * Always rendered: useFitZoom measures main and this wrapper. mt-auto keeps
           * the footer at the bottom when the room is shorter than the column.
           */}
          <div className="mt-auto shrink-0 px-24 pt-4 pb-16">{snap.footerVisible ? <AppFooter /> : null}</div>
        </div>
      </div>
      <ToastPortal toasts={toasts} />
    </>
  );
}
