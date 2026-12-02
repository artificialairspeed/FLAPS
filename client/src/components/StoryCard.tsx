import { Button, Card, Chip, DestructiveIconButton, IconButton } from '@jetstream/core';
import { Icon } from '@jetstream/icons';
import type { SyntheticEvent } from 'react';
import { isFinalizedValue } from '../../../public/story-revote.js';
import { displayNumber, truncateTitle } from '../room/derive';
import { useRoom } from '../room/RoomContext';
import type { RoomState, Story } from '../room/types';

export interface StoryCardProps {
  story: Story;
  state: RoomState;
}

/**
 * Card 5.4 keeps its own selected state and toggles the selected outline on every
 * click or Enter that reaches it. The outline must mark only the active story, so
 * the card body stops both before they reach the Card container.
 */
const keepCardSelectionStill = (e: SyntheticEvent) => e.stopPropagation();

/** One queue story (app.js createQueueItemElement + createQueueActions). */
export function StoryCard({ story, state }: StoryCardProps) {
  const { actions } = useRoom();
  const finalized = isFinalizedValue(story.finalPoints);
  const isActive = state.activeStoryId === story.id && !finalized;
  const isFacilitator = state.youAreModerator;

  const deleteButton = (
    <DestructiveIconButton
      id={`delete-${story.id}`}
      buttonType="tertiary"
      customIcon={<Icon name="trash-01-line" aria-label="Delete story" role="img" />}
      onClick={(e) => {
        e?.stopPropagation();
        actions.removeStory(story.id);
      }}
    />
  );

  return (
    <Card id={`story-${story.id}`} status={isActive ? 'selected' : undefined} contentPadding="0">
      <div className="p-24" onClick={keepCardSelectionStill} onKeyDown={keepCardSelectionStill}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-semibold text-gray-600">{displayNumber(story.number)}</span>
            <span className="truncate">{truncateTitle(story.title)}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {finalized ? (
              <>
                <span className="shrink-0 whitespace-nowrap">
                  <Chip color="blue">{`Final ${story.finalPoints}`}</Chip>
                </span>
                {isFacilitator ? (
                  <>
                    {deleteButton}
                    <div className="shrink-0">
                      <Button
                        id={`revote-${story.id}`}
                        buttonType="secondary"
                        iconName="refresh-cw-02"
                        iconPosition="left"
                        onClick={(e) => {
                          e?.stopPropagation();
                          actions.requestRevote(story.id);
                        }}
                      >
                        Re-Vote
                      </Button>
                    </div>
                  </>
                ) : null}
              </>
            ) : isFacilitator ? (
              <>
                {deleteButton}
                <IconButton
                  id={`edit-${story.id}`}
                  buttonType="secondary"
                  customIcon={<Icon name="edit-02-line" aria-label="Edit story" role="img" />}
                  onClick={(e) => {
                    e?.stopPropagation();
                    actions.startEdit(story.id);
                  }}
                />
                <div className="shrink-0">
                  <Button
                    id={`vote-story-${story.id}`}
                    buttonType="primary"
                    disabled={state.activeStoryId === story.id || !!story.finalPoints}
                    onClick={() => actions.setActiveStory(story.id)}
                  >
                    Vote
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}
