# Flow: health appointments from Gmail and Google Calendar

For code review. It shows the code as it stands with the uncommitted wider search (steps 4 to 7 of `PLAN_GMAIL_HEALTH.md`), which is still under review.

## 1. Turning the wider search on and off

```mermaid
sequenceDiagram
    actor P as Parent
    participant UI as WiderSearch.tsx
    participant S as widerSearchSession.ts
    participant API as gmailConsent.ts (server)
    participant DB as Turso gmail_consent

    UI->>S: load()
    S->>API: POST /gmailConsent
    API->>DB: read row
    API-->>S: enabled true / false
    Note over S,UI: Read fails: state is unknown, no switch, "Try again"

    P->>UI: switch on
    UI->>P: consent text (nothing preselected)
    alt Not now / close
        UI-->>P: stays off, nothing recorded
    else Turn on
        UI->>S: grant()
        S->>API: POST /grantGmailConsent (version)
        API->>DB: save user, version, time
        UI->>UI: run one Gmail import
    end

    P->>UI: switch off
    S->>API: POST /revokeGmailConsent
    API->>DB: delete row
```

## 2. Import, storage and screen

```mermaid
flowchart TD
    T["Sync Gmail, app opens or returns (30 min limit),<br/>or switch just turned on"] --> R["POST /importAppointments<br/>backend/app.ts, sign-in required"]
    R --> C{"hasGmailConsent?<br/>row with current version<br/>(any failure = no)"}

    C -- "No (today's behaviour)" --> A1["Query A, up to 20<br/>read all"]
    A1 --> A2["Basic prompt<br/>baby doctor visits, no who"]

    C -- Yes --> B1["Query A (20) and query B (30)<br/>merge ids, A first<br/>(query B failure: A only)"]
    B1 --> B2["Skip ids already stored, cap 30,<br/>then read bodies"]
    B2 --> B3["Wider prompt<br/>who: baby / caregiver / unknown"]

    A2 --> M
    B3 --> M["Escaped email text to OpenRouter<br/>data_collection: deny"]
    M --> V["Validate reply: drop bad or unknown ids and past visits,<br/>decode copied text"]
    V --> D{"Consent?"}
    D -- Yes --> D1["withoutDuplicates<br/>same time, who and title,<br/>providers equal or one empty"]
    D -- No --> ST
    D1 --> ST[("appointments table, per user<br/>status: proposed, or review if no time")]

    ST --> L["listAppointments<br/>health flag added (healthTerms.ts)"]
    GC["Google Calendar events<br/>POST /listCalendar"] --> H["health flag added,<br/>location removed"]

    L --> O{"Client sent ?everyone=1?"}
    O -- "No (old app)" --> O1["baby rows only"]
    O -- Yes --> O2["all rows"]

    L --> AS["Assistant gets every row<br/>rule: never record caregiver or unknown<br/>visits as baby events"]

    O1 --> SC
    O2 --> SC{"Visits screen:<br/>confirmed, or health not false?"}
    H --> SC
    SC -- Yes --> UP["Found in your email / Coming up"]
    SC -- No --> OT["Other events (closed)<br/>no notification"]

    UP --> W{"isBabyVisit?<br/>who missing = baby"}
    W -- Yes --> W1["Full alerts, visit prep, Add note"]
    W -- No --> W2["Neutral alerts and notification,<br/>leave-by only, no Add note"]
```

## Where to look

| Part | File |
|---|---|
| Consent check and routes | `backend/gmailConsent.ts` |
| Import route and gate | `backend/app.ts` (`/importAppointments`) |
| Queries, prompts, parsing | `agent/appointments.ts` |
| Gmail list and read | `backend/gmail.ts` |
| Search and health words | `backend/healthTerms.ts`, `healthTerms.seed.ts` |
| Who and duplicates | `src/domain/appointments.ts` |
| Alerts and notification | `src/domain/appointmentAlerts.ts`, `newProposals.ts` |
| Switch and consent sheet | `src/ui/WiderSearch.tsx`, `WiderSearchCard.tsx`, `widerSearchSession.ts` |

## Behaviour worth questioning in review

- In the wider search, a reply with no `who` becomes `unknown`, not baby, so older app versions don't get that visit.
- Disconnecting Google removes the consent row first, so reconnecting asks again.
- Without consent, duplicates are not removed, as before.
- One email gives at most one appointment.
