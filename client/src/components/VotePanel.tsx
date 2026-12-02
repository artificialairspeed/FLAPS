import { Button, Header, SegmentedControl, ToggleButtonGroup } from '@jetstream/core';
import {
  buildMetrics,
  canFinalize,
  clearDisabled,
  deckLabel,
  isStoryFinalizedForChips,
  numericDeck,
  revealDisabled,
} from '../room/derive';
import { useRoom } from '../room/RoomContext';
import { MetricsRow } from './MetricsRow';
import { StatusChip } from './StatusChip';

const FINAL_PREFIX = 'final-';

/** Vote column: deck, reveal/clear, results and finalize (app.js renderDeck/renderResults/renderFinalPointsChips). */
export function VotePanel() {
  const { snap, actions } = useRoom();
  const state = snap.roomState;
  const isFacilitator = state ? state.youAreModerator : !!snap.modKey;
  const deck = Array.isArray(state?.deck) ? state.deck : [];
  const phase = state?.phase;
  const deckDisabled = !state || phase === 'revealed' || !state.activeStoryId;
  const finalizeDisabled = !canFinalize(state) || isStoryFinalizedForChips(state);

  return (
    <section aria-labelledby="voteHeader" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Header level={2}>
          <span id="voteHeader">Vote</span>
        </Header>
        <StatusChip id="votePill" pill={snap.votePill} />
      </div>

      <Header level={3}>Cast Your Vote</Header>
      <ToggleButtonGroup
        label="Voting deck"
        toggles={deck.map((v, i) => ({
          id: `vote-${i}`,
          label: deckLabel(v),
          selected: v === snap.myVote && phase !== 'revealed',
          disabled: deckDisabled,
          showIndicator: false,
          onChange: () => actions.vote(v),
        }))}
      />

      {isFacilitator ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="shrink-0">
            <Button
              id="revealBtn"
              buttonType="primary"
              disabled={!state || revealDisabled(state)}
              onClick={() => actions.reveal()}
            >
              Reveal
            </Button>
          </div>
          <div className="shrink-0">
            <Button
              id="clearBtn"
              buttonType="secondary"
              disabled={!state || clearDisabled(state)}
              onClick={() => actions.clear()}
            >
              Clear / Revote
            </Button>
          </div>
        </div>
      ) : null}

      <Header level={3}>Estimation Results</Header>
      <MetricsRow metrics={buildMetrics(state)} />

      {isFacilitator ? (
        <div className="flex flex-col gap-2">
          <Header level={3}>Finalize Estimate</Header>
          <span id="finalizeLabel" className="text-sm uppercase font-semibold text-gray-600">
            Select Final Points:
          </span>
          <SegmentedControl
            aria-label="Final points selection"
            buttons={numericDeck(deck).map((v) => ({ id: `${FINAL_PREFIX}${v}`, children: v }))}
            value={snap.selectedFinalPoint ? `${FINAL_PREFIX}${snap.selectedFinalPoint}` : ''}
            disabled={finalizeDisabled}
            onChange={(id) => actions.finalize(id.slice(FINAL_PREFIX.length))}
          />
        </div>
      ) : null}
    </section>
  );
}
