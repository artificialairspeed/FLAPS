import { Badge, Button, Header, Input, Text } from '@jetstream/core';
import { useRef, useState } from 'react';
import { partitionStoryQueue } from '../room/derive';
import { useRoom } from '../room/RoomContext';
import type { RoomState, Story } from '../room/types';
import { StatusChip } from './StatusChip';
import { StoryCard } from './StoryCard';
import { StoryEditForm } from './StoryEditForm';
import { useJiraField } from './useJiraField';

interface QueueSectionProps {
  id: string;
  title: string;
  listLabel: string;
  emptyText: string;
  stories: Story[];
  state: RoomState;
  editingStoryId: string | null;
}

function QueueSection({ id, title, listLabel, emptyText, stories, state, editingStoryId }: QueueSectionProps) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2">
      <Header level={4}>
        <span className="flex items-center gap-2">
          <span id={`${id}-title`}>{title}</span>
          <span aria-live="polite">
            <Badge id={`${id}-count`} num={stories.length} maxNumberShown={99} />
          </span>
        </span>
      </Header>
      {/* Plain ul: Jetstream List renders only listType/children and drops aria-label (section 9). */}
      <ul className="list-none m-0 p-0 flex flex-col gap-2" aria-label={listLabel}>
        {stories.length ? (
          stories.map((story) => (
            <li key={story.id}>
              {/* A story without an id must never match the idle editingStoryId (null). */}
              {editingStoryId !== null && editingStoryId === story.id ? (
                <StoryEditForm story={story} />
              ) : (
                <StoryCard story={story} state={state} />
              )}
            </li>
          ))
        ) : (
          <li>
            <Text>{emptyText}</Text>
          </li>
        )}
      </ul>
    </section>
  );
}

/** Story column: add form (facilitator), queue sections and export. */
export function StoryPanel() {
  const { snap, actions } = useRoom();
  const state = snap.roomState;
  const isFacilitator = state ? state.youAreModerator : !!snap.modKey;
  const queue = Array.isArray(state?.storyQueue) ? state.storyQueue : [];
  const jira = useJiraField();
  const [title, setTitle] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);

  const add = () => {
    if (actions.addStory(jira.value, title)) {
      jira.setValue('');
      setTitle('');
      titleRef.current?.focus();
    }
  };

  const { pending, done } = partitionStoryQueue(queue, state?.activeStoryId);

  return (
    <section aria-labelledby="storyHeader" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Header level={2}>
          <span id="storyHeader">Story</span>
        </Header>
        <StatusChip id="modePill" pill={snap.modePill} />
      </div>

      {isFacilitator ? (
        <div className="flex flex-col gap-3">
          <Header level={3}>Add a Story</Header>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-160">
              <Input
                ref={jira.ref}
                id="jiraNumber"
                label="Jira Number"
                placeholder="Jira #"
                maxLength={12}
                value={jira.value}
                onChange={jira.onChange}
              />
            </div>
            <div className="shrink-0">
              <Button id="addToQueueBtn" buttonType="primary" iconName="plus" iconPosition="left" onClick={add}>
                Add Story To Queue
              </Button>
            </div>
          </div>
          <Input
            ref={titleRef}
            id="storyTitle"
            label="Story Title"
            placeholder="Story Title"
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
      ) : null}

      <Header level={3}>Story Queue</Header>
      {!queue.length || !state ? (
        <Text>Add A Story</Text>
      ) : (
        <div className="flex flex-col gap-4">
          <QueueSection
            id="queuePending"
            title="Need Estimate"
            listLabel="Stories needing an estimate"
            emptyText="All stories estimated 🎉"
            stories={pending}
            state={state}
            editingStoryId={snap.editingStoryId}
          />
          <QueueSection
            id="queueDone"
            title="Estimate Done"
            listLabel="Stories with a finalized estimate"
            emptyText="No finalized stories"
            stories={done}
            state={state}
            editingStoryId={snap.editingStoryId}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Export story queue">
        <span className="text-sm uppercase font-semibold text-gray-600">Export</span>
        <div className="shrink-0">
          <Button
            id="exportMdBtn"
            buttonType="secondary"
            iconName="download-01"
            iconPosition="left"
            disabled={!queue.length}
            onClick={() => actions.exportMarkdown()}
          >
            Export .md
          </Button>
        </div>
        <div className="shrink-0">
          <Button
            id="exportPdfBtn"
            buttonType="secondary"
            iconName="download-01"
            iconPosition="left"
            disabled={!queue.length}
            onClick={() => actions.exportPdf()}
          >
            Export .pdf
          </Button>
        </div>
      </div>
    </section>
  );
}
