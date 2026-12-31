
# תרשים זרימה

> תרשים זרימה המציג את תיאום 4 הסוכנים ב-Make, לולאת סבבי התיקון (עד 3 סבבים), ניהול `trace` וענפי הסיום (`feasible` / `infeasible` / `blocked`).

```mermaid


flowchart TD
    S[Webhook כניסה + Parse scenario_json] --> D[Drive: rules, transport, hotels, activities + Compose/Parse + SetVariables]
    D --> A1[Agent 1: Eligibility & Rules]
    A1 --> R1{יש יעדים מאושרים?}
    R1 -->|לא| BLK[WebhookRespond: status blocked + trace]
    R1 -->|כן| LP[Repeater: עד 3 סבבים + נעילת start_date/end_date]
    LP --> A2[Agent 2: Itinerary Builder - days כמערך JSON]
    A2 --> A3[Agent 3: Schedule & Dedup QA]
    A3 --> R2{qa_status == PASS?}
    R2 -->|לא| REV3[SetVariables: revision_notes + append trace]
    REV3 -->|סבב < 3| LP
    REV3 -->|סבב = 3| F3[WebhookRespond: infeasible / qa_failed_max_retries + trace]
    R2 -->|כן| CAT[TransformToJSON: catalog]
    CAT --> A4[Agent 4: Budget & Schema Auditor]
    A4 --> R3{budget_ok ו-schema_ok?}
    R3 -->|לא| REV4[SetVariables: revision_notes + append trace]
    REV4 -->|סבב < 3| LP
    REV4 -->|סבב = 3| F4[WebhookRespond: infeasible / budget_or_schema_failed_max_retries + trace]
    R3 -->|כן| OK[WebhookRespond: status feasible / approved + JSON + trace]
