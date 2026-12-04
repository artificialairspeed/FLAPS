import { StoryPanel } from './StoryPanel';
import { UsersPanel } from './UsersPanel';
import { VotePanel } from './VotePanel';
/**
 * Bordered, padded surface for each board column so Story, Vote and Users read
 * as separate areas at every breakpoint (the grid gutter alone is 16px).
 */
const PANEL_CLASS = 'p-24 border border-solid rounded-lg flaps-divider';
/** Three board columns on the AppContainer 12-column grid (decision A8). */
export function Board() {
  return (
    <div className="grid__row">
      <div className={`grid__column-4 grid__column-12--md grid__column-12--sm ${PANEL_CLASS}`}>
        <StoryPanel />
      </div>
      <div className={`grid__column-5 grid__column-6--md grid__column-12--sm ${PANEL_CLASS}`}>
        <VotePanel />
      </div>
      <div className={`grid__column-3 grid__column-6--md grid__column-12--sm ${PANEL_CLASS}`}>
        <UsersPanel />
      </div>
    </div>
  );
}
