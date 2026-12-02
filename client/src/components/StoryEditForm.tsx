import { Button, Input } from '@jetstream/core';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRoom } from '../room/RoomContext';
import type { Story } from '../room/types';
import { useJiraField } from './useJiraField';

/** Inline edit of a queue story (app.js enterStoryEditMode). */
export function StoryEditForm({ story }: { story: Story }) {
  const { actions } = useRoom();
  const jira = useJiraField(story.number || '');
  const [title, setTitle] = useState(story.title || '');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const save = () => {
    actions.saveEdit(story.id, jira.value, title);
  };

  const saveOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-160">
          <Input
            ref={jira.ref}
            id={`edit-number-${story.id}`}
            label="Jira Number"
            placeholder="Jira #"
            maxLength={12}
            value={jira.value}
            onChange={jira.onChange}
            onKeyDown={saveOnEnter}
          />
        </div>
        <div className="flex-1 min-w-48">
          <Input
            ref={titleRef}
            id={`edit-title-${story.id}`}
            label="Story Title"
            placeholder="Story Title"
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={saveOnEnter}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="shrink-0">
          <Button id={`edit-save-${story.id}`} buttonType="primary" onClick={save}>
            Save
          </Button>
        </div>
        <div className="shrink-0">
          <Button id={`edit-cancel-${story.id}`} buttonType="tertiary" onClick={() => actions.cancelEdit()}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
