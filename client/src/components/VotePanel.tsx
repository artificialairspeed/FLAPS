import { Button, Header, ToggleButtonGroup } from '@jetstream/core';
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
      {/*
       * max-w-sm (384px) holds exactly 7 of the 14 deck buttons per row (each
       * at least 48px plus an 8px gap), so the deck wraps into 2 even rows
       * instead of spilling one almost-full row plus a near-empty second row.
       * flaps-deck-scale enlarges the buttons beyond the page's own zoom
       * (set on .flaps-main) so the deck still grows faster than the rest of
       * the column; width and button size scale together, so the 7-per-row
       * split holds at every size.
       */}
      <div className="max-w-sm flaps-deck-scale">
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
      </div>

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
          {/*
           * Same wrapping box and scale as the voting deck. SegmentedControl
           * keeps every segment on one row (scrolling the overflow), so the
           * final points use ToggleButtonGroup, which wraps: the 12 numeric
           * values split 7 + 5. Choosing a value finalizes at once, so
           * un-pressing a selected button does nothing.
           */}
          <div className="max-w-sm flaps-deck-scale">
            <ToggleButtonGroup
              label="Select final points"
              toggles={numericDeck(deck).map((v) => ({
                id: `${FINAL_PREFIX}${v}`,
                label: v,
                selected: snap.selectedFinalPoint === v,
                disabled: finalizeDisabled,
                showIndicator: false,
                onChange: (next: boolean) => {
                  if (next) actions.finalize(v);
                },
              }))}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
