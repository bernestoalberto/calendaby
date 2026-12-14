import type { InsightBody } from "./insightBody.model.js";

const BULLET = /^\s*[-*•]\s+(.*)$/;
const SENTENCE_END = /(?<=[.!?])\s+/;
const EXAMPLES =
  /^(.*?)[;,]?\s*(?:examples include|for example|such as|e\.g\.,?)\s+(.+?)\.?$/i;

// A comma (or ", and") that is not inside parentheses, so "(7th percentile), length" splits but "(a, b)" does not.
const OUTER_COMMA = /,\s*(?:and\s+)?(?![^()]*\))/;
const MEASURED = /\(/;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const withStop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** "a, b, and c" as three items. */
function splitList(list: string): string[] {
  return list
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** One sentence as points: a trailing "examples include a, b and c" becomes its own "Examples: a, b, c" point. */
function sentencePoints(sentence: string): string[] {
  const m = EXAMPLES.exec(sentence.replace(/[.!?]$/, ""));
  if (!m || !m[1].trim()) return [withStop(capital(sentence))];
  return [
    withStop(capital(m[1].trim())),
    `Examples: ${splitList(m[2]).join(", ")}.`,
  ];
}

/**
 * "Weight is 5.94 kg (7th percentile), length 63.5 cm (39th), and head 38.1 cm (0th); there is no earlier reading."
 * as one point per reading, then the rest. Undefined when the sentence is not a run of readings.
 */
function readingPoints(sentence: string): string[] | undefined {
  const [readings, ...rest] = sentence.replace(/[.!?]$/, "").split(/;\s*/);
  const parts = readings.split(OUTER_COMMA).map((p) => p.trim());
  if (parts.length < 2 || parts.filter((p) => MEASURED.test(p)).length < 2)
    return undefined;
  return [...parts, ...rest].filter(Boolean).map((p) => withStop(capital(p)));
}

/**
 * Splits an insight into a lead and bullet points. Lines starting with "- " are used as written; otherwise the first
 * sentence leads and every other sentence is a point. A first sentence that is a run of readings with percentiles becomes one point per reading and no lead.
 * A one-sentence card has no points.
 */
export function insightBody(body: string): InsightBody {
  const lines = body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const bullets = lines.map((l) => BULLET.exec(l)?.[1]);
  if (bullets.some(Boolean)) {
    const lead = lines.filter((_, i) => !bullets[i]).join(" ");
    return { lead, points: bullets.filter((b): b is string => Boolean(b)) };
  }
  const [lead = "", ...rest] = body
    .replaceAll(/\s+/g, " ")
    .trim()
    .split(SENTENCE_END);
  const readings = readingPoints(lead);
  if (readings)
    return { lead: "", points: [...readings, ...rest.flatMap(sentencePoints)] };
  return { lead, points: rest.flatMap(sentencePoints) };
}
