import { StoryPanel } from './StoryPanel';
import { UsersPanel } from './UsersPanel';
import { VotePanel } from './VotePanel';

/** Three board columns on the AppContainer 12-column grid (decision A8). */
export function Board() {
  return (
    <div className="grid__row">
      <div className="grid__column-5 grid__column-12--md grid__column-12--sm">
        <StoryPanel />
      </div>
      <div className="grid__column-4 grid__column-6--md grid__column-12--sm">
        <VotePanel />
      </div>
      <div className="grid__column-3 grid__column-6--md grid__column-12--sm">
        <UsersPanel />
      </div>
    </div>
  );
}
