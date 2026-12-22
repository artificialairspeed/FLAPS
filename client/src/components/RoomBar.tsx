import { Button, Dropdown, Input, type NormalizedDropdown } from '@jetstream/core';
import { useEffect, useRef } from 'react';
import { EMOJI_GROUPS } from '../room/constants';
import { useRoom } from '../room/RoomContext';

// Grouped by Unicode category; the label carries the emoji name so search works by name.
const EMOJI_OPTIONS = EMOJI_GROUPS.map((g) => ({
  label: g.name,
  options: g.emojis.map((e): NormalizedDropdown => ({ value: e.emoji, label: `${e.emoji} ${e.name}` })),
}));

/** Emoji, name, Create/Join and Share; every control is driven by snap.controls. */
export function RoomBar() {
  const { snap, actions } = useRoom();
  const { controls } = snap;
  const nameRef = useRef<HTMLInputElement>(null);

  // A fresh participant landing focuses the name field (app.js, 100 ms after load).
  useEffect(() => {
    if (snap.focusNameRequested) nameRef.current?.focus();
  }, [snap.focusNameRequested]);

  return (
    <div className="flex flex-wrap items-end gap-4" role="group" aria-label="Room and user controls">
      {controls.emoji.visible ? (
        <div className="w-128">
          <Dropdown
            id="emoji"
            label="Choose your emoji"
            options={EMOJI_OPTIONS}
            allowSearch
            value={snap.emoji ? { value: snap.emoji, label: snap.emoji } : null}
            disabled={!controls.emoji.enabled}
            onChange={(option) => {
              if (!Array.isArray(option)) actions.setEmoji(option.value);
            }}
          />
        </div>
      ) : null}
      {controls.name.visible ? (
        <div className="w-xs">
          <Input
            ref={nameRef}
            id="name"
            name="name"
            label="Your Name"
            placeholder="Your Name"
            autoComplete="name"
            maxLength={20}
            autoFocus={snap.focusNameRequested}
            value={snap.name}
            disabled={!controls.name.enabled}
            onChange={(e) => actions.setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                actions.submitEntry();
              }
            }}
          />
        </div>
      ) : null}
      {controls.create.visible ? (
        <div className="shrink-0">
          <Button
            id="createRoomBtn"
            buttonType="primary"
            disabled={!controls.create.enabled}
            isLoading={snap.createLoading}
            loadingText="Loading..."
            onClick={() => actions.createRoom()}
          >
            {controls.create.label}
          </Button>
        </div>
      ) : null}
      {controls.join.visible ? (
        <div className="shrink-0">
          <Button
            id="joinBtn"
            buttonType="primary"
            disabled={!controls.join.enabled}
            isLoading={snap.joinLoading}
            loadingText="Loading..."
            onClick={() => actions.join()}
          >
            {controls.join.label}
          </Button>
        </div>
      ) : null}
      {snap.shareVisible ? (
        <div className="shrink-0">
          <Button
            id="shareParticipantBtn"
            buttonType="secondary"
            iconName="link-03"
            iconPosition="left"
            onClick={() => {
              void actions.copyShareLink();
            }}
          >
            Share Participant Link
          </Button>
        </div>
      ) : null}
    </div>
  );
}
