import { insightBody } from "../domain/insightBody";
import type { StoredInsight } from "../domain/store";
import { SparkIcon } from "./icons";
import { TodayCard } from "./TodayCard";

interface Props {
  cards: StoredInsight[];
  /** How many to show; the rest wait on the Growth screen. */
  limit?: number;
  onDismiss: (id: string) => void;
}

const TOPIC: Record<StoredInsight["topic"], string> = {
  growth: "Growth",
  milestones: "Milestones",
  sleep: "Sleep",
  rhythm: "Rhythm",
  health: "Health",
};

/** Notes the assistant wrote from the baby's own data. They are text only and never replace the pediatrician. */
export function InsightCards({ cards, limit, onDismiss }: Readonly<Props>) {
  const shown = cards.slice(0, limit);
  if (shown.length === 0) return null;
  return (
    <>
      {shown.map((c) => {
        const { lead, points } = insightBody(c.body);
        return (
          <TodayCard
            key={c.id}
            className="ai-insight"
            tone="lilac"
            icon={<SparkIcon />}
            title={c.title}
            label={`Insight: ${c.title}`}
            badge={<span className="muted small">{TOPIC[c.topic]}</span>}
            actions={[
              {
                label: "Got it",
                name: `Got it, ${c.title}`,
                onClick: () => onDismiss(c.id),
              },
            ]}
          >
            <div>
              {lead && <p>{lead}</p>}
              {points.length > 0 && (
                <ul className="insight-points">
                  {points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
              {c.sources.length > 0 && (
                <p className="muted small">
                  Source:{" "}
                  {c.sources.map((s, i) => (
                    <span key={s.url}>
                      {i > 0 && ", "}
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {s.org}
                      </a>
                    </span>
                  ))}
                </p>
              )}
              <p className="muted small">
                Written by the assistant from your log. Not medical advice.
              </p>
            </div>
          </TodayCard>
        );
      })}
    </>
  );
}
