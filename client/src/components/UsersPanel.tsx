import { Badge, Chip, Header } from '@jetstream/core';
import {
  DataTable,
  DataTableColumn,
  DataTableHeader,
  DataTableRow,
  type DataTableHeaderOption,
} from '@jetstream/tables';
import { splitUsers, userAriaLabel, userStatus } from '../room/derive';
import { useRoom } from '../room/RoomContext';
import type { KeyedUser, UserRole } from '../room/types';

const HEADER_OPTIONS: DataTableHeaderOption[] = [
  { id: 'user', title: 'User' },
  { id: 'role', title: 'Role' },
  { id: 'vote', title: 'Vote' },
];

/** Users column: facilitators then voters, each sorted by name (app.js renderUsers). */
export function UsersPanel() {
  const { snap } = useRoom();
  const state = snap.roomState;
  const phase = state?.phase ?? 'voting';
  const users = state?.users ?? {};
  const { facilitators, voters } = splitUsers(users);
  const count = Object.keys(users).length;

  // React keys are user ids, so a row keeps its node when another user is inserted before it.
  // Element ids stay positional, which also keeps clientIds out of the DOM.
  const rows: Array<{ user: KeyedUser; role: UserRole; elementId: string }> = [
    ...facilitators.map((user, i) => ({ user, role: 'facilitator' as const, elementId: `user-facilitator-${i}` })),
    ...voters.map((user, i) => ({ user, role: 'voter' as const, elementId: `user-voter-${i}` })),
  ];

  return (
    <section aria-labelledby="usersHeader" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Header level={2}>
          <span id="usersHeader">Users</span>
        </Header>
        <span aria-live="polite">
          <Badge id="usersPill" num={count} maxNumberShown={99} />
        </span>
      </div>
      <DataTable aria-label="Connected users" consolidated tall>
        <DataTableHeader dataTableHeaderOptions={HEADER_OPTIONS} />
        {rows.map(({ user, role, elementId }) => (
          <DataTableRow
            key={user.id}
            id={elementId}
            // aria-label names the row.
            aria-label={userAriaLabel(user, phase, role)}
          >
            <DataTableColumn>
              <span className="flex items-center gap-2">
                {user.emoji ? <span aria-hidden="true">{user.emoji}</span> : null}
                <span>{user.name ?? ''}</span>
                {user.connected === false ? <Chip color="yellow">Away</Chip> : null}
              </span>
            </DataTableColumn>
            <DataTableColumn>{role === 'facilitator' ? '👑 Facilitator' : '👤 Voter'}</DataTableColumn>
            <DataTableColumn>{userStatus(user, phase).display}</DataTableColumn>
          </DataTableRow>
        ))}
      </DataTable>
    </section>
  );
}
