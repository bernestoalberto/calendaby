import { useRef, useState, type ReactNode } from "react";
import type { CardId } from "../domain/cardOrder";
import { AddWidget } from "./AddWidget";
import { ComingUpCard } from "./ComingUpCard";
import {
  DuplicateWarningsCard,
  GrowthSummaryCard,
  SleepIssuesCard,
  VaccineSummaryCard,
} from "./HealthCards";
import { InsightCards } from "./InsightCards";
import { ConfiguredLastCard } from "./LastCards";
import { NapCard } from "./NapCard";
import { DashboardSettingsContext } from "./dashboardSettingsContext";
import { Rearrange } from "./Rearrange";
import { SayItCard } from "./SayItCard";
import { HandoffCard, LogGapCard, SolidsTipCard } from "./TipCards";
import { ScheduledCard } from "./ScheduledCard";
import { LAST_CARD_KEYS, type TodayProps } from "./today.model";
import { visibleCards } from "./todayRules";
import { TotalsCard } from "./TotalsCard";
import { TrackersCard } from "./TrackersCard";
import { WhatsNewBanner } from "./WhatsNew";

const LAST_CARDS = Object.fromEntries(
  LAST_CARD_KEYS.map((id) => [
    id,
    (p: TodayProps) => <ConfiguredLastCard id={id} today={p} />,
  ]),
) as Record<(typeof LAST_CARD_KEYS)[number], (p: TodayProps) => ReactNode>;

/** How each card is drawn. Whether it is shown at all is decided by `visibleCards`. */
const CARDS: Record<CardId, (p: TodayProps) => ReactNode> = {
  sayIt: (p) => <SayItCard {...p} />,
  logGap: (p) => p.logGap && <LogGapCard {...p} gap={p.logGap} />,
  solidsTip: (p) => p.solidsTip && <SolidsTipCard {...p} tip={p.solidsTip} />,
  scheduled: (p) => (
    <ScheduledCard
      rows={p.scheduledRows ?? []}
      moreMissed={p.scheduledMoreMissed ?? 0}
      onSkip={p.onSkipScheduled}
    />
  ),
  addWidget: (p) =>
    p.onDismissWidgetPrompt && (
      <AddWidget
        canPin={Boolean(p.canPinWidget)}
        onDismiss={p.onDismissWidgetPrompt}
      />
    ),
  ...LAST_CARDS,
  nap: (p) => <NapCard {...p} />,
  trackers: (p) => <TrackersCard {...p} />,
  insights: (p) => (
    <InsightCards cards={p.insights} limit={2} onDismiss={p.onDismissInsight} />
  ),
  sleepIssues: (p) => <SleepIssuesCard {...p} />,
  growth: (p) => <GrowthSummaryCard {...p} />,
  vaccines: (p) => <VaccineSummaryCard {...p} />,
  totals: (p) => <TotalsCard {...p} />,
  comingUp: (p) => <ComingUpCard {...p} />,
  handoff: (p) => <HandoffCard {...p} />,
};

export function Today(p: Readonly<TodayProps>) {
  const [arranging, setArranging] = useState(false);
  const returnFocus = useRef(false);
  const visible = visibleCards(p);
  const half = new Set(
    p.cards.filter((c) => c.size === "half").map((c) => c.id),
  );

  if (arranging) {
    return (
      <div className="stack">
        <Rearrange
          order={p.order}
          visible={visible}
          cards={p.cards}
          onChange={p.onOrder}
          onReset={p.onResetOrder}
          onDone={() => {
            returnFocus.current = true;
            setArranging(false);
          }}
        />
      </div>
    );
  }

  // The cards are moved in the page itself, not with CSS, so Tab and TalkBack follow what is seen.
  return (
    <DashboardSettingsContext value={p.onDashboardSettings}>
      <div className="today-grid">
        {p.onCustomize && (
          <button
            type="button"
            className="chip-button customize-open"
            onClick={p.onCustomize}
          >
            Customize cards
          </button>
        )}
        {p.duplicateWarnings && p.duplicateWarnings.length > 0 && (
          <div className="slot">
            <DuplicateWarningsCard
              duplicateWarnings={p.duplicateWarnings}
              onReview={p.onReviewSleep}
            />
          </div>
        )}
        {(p.unseenWhatsNewCount ?? 0) > 0 &&
          p.onOpenWhatsNew &&
          p.onDismissWhatsNew && (
            <div className="slot">
              <WhatsNewBanner
                count={p.unseenWhatsNewCount ?? 0}
                onOpen={p.onOpenWhatsNew}
                onDismiss={p.onDismissWhatsNew}
              />
            </div>
          )}
        {p.order.map(
          (id) =>
            visible.has(id) && (
              <div
                key={id}
                data-card={id}
                className={half.has(id) ? "slot small-card" : "slot"}
              >
                {CARDS[id](p)}
              </div>
            ),
        )}
        <button
          type="button"
          className="link muted rearrange-open"
          ref={(el) => {
            if (el && returnFocus.current) {
              returnFocus.current = false;
              el.focus();
            }
          }}
          onClick={() => setArranging(true)}
        >
          Rearrange cards
        </button>
      </div>
    </DashboardSettingsContext>
  );
}
