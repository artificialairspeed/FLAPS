import { ContentAreaContainer, Header, InlineNotification, Link, ToastPortal, type ToastProps } from '@jetstream/core';
import { Icon } from '@jetstream/icons';
import { Breadcrumbs, NavOption, SideNav, Tabs } from '@jetstream/navigation';
import { useState } from 'react';
import { TOAST_SECONDS } from '../room/constants';
import { useRoom } from '../room/RoomContext';
import { AppFooter } from './AppFooter';
import { Board } from './Board';
import { RoomBar } from './RoomBar';

/** TRIO-style frame: SideNav, breadcrumbs, page title, room bar, Estimate tab over the slate panel. */
export function AppShell() {
  const { snap, actions } = useRoom();
  const [navExpanded, setNavExpanded] = useState(true);
  const state = snap.roomState;
  const me = state ? state.users?.[state.myId] : undefined;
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
        productName="FLAPS"
        height={100}
        expanded={navExpanded}
        onExpandChange={setNavExpanded}
        aria-label="FLAPS navigation"
        beforePrimarySlot={
          me ? (
            <div className="flex items-center gap-2 px-16 py-8">
              <Icon name="user-01-solid" size={20} aria-hidden />
              <span className="truncate">
                {me.emoji ? <span aria-hidden="true">{me.emoji} </span> : null}
                {me.name}
              </span>
            </div>
          ) : undefined
        }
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
      <div className="flaps-main">
        <main className="flex flex-col gap-4 px-24 pt-24 pb-16">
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
          {snap.footerVisible ? <AppFooter /> : null}
        </main>
      </div>
      <ToastPortal toasts={toasts} />
    </>
  );
}
