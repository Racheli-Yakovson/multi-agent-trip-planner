# סוכן 4 — בקרת תקציב ואימות מבנה (Budget & Schema Auditor Agent)

## תפקיד
מחשב מחדש עלויות לפי מזהי הפריטים ומחירוני הבסיס, ומאמת סכומים, תקרות תקציב (קבוצתית ואישית) ותקינות מבנה/נתונים (`budget_ok`, `schema_ok`), עם פירוט הפרות והנחיות תיקון ממוקדות (`revision_notes`).

## קלט
- `itinerary` (Type: text / JSON) — אובייקט המסלול המלא מפלט סוכן 2 (`transport`, `lodging`, `days` במבנה מערך JSON תקין `[...]`, ו-`budget` אם הועבר לבדיקת התאמה)
- `catalog` (Type: text / JSON) — מחירוני הבסיס (`transport`, `hotels`, `activities` כולל `price` ו-`pricing_mode`)
- `budget_caps` (Type: text / JSON) — תקרות תקציב (`group_max` ו-`per_traveler`)
- `traveler_ids` (Type: text / JSON) — רשימת מזהי המטיילים לחישוב חלוקה אישית (`per_traveler`)

## פלט (מובנה, כך שסוכן אחר יכול לצרוך)
```json
{
  "budget_ok": true,
  "schema_ok": true,
  "budget": {
    "transport": 0,
    "lodging": 0,
    "activities": 0,
    "total": 0,
    "per_traveler": {
      "t1": 0,
      "t2": 0
    }
  },
  "violations": [
    {
      "type": "schema_error | unverified_zero_or_missing_price | budget_mismatch | group_budget_exceeded | traveler_budget_exceeded",
      "field": "budget.total",
      "traveler_id": "all",
      "expected": 11700,
      "actual": 14000,
      "reason": "..."
    }
  ],
  "revision_notes": "..."
}
```

## כלים ונתונים שמותר לו להשתמש בהם
- `itinerary`, `catalog`, `budget_caps` ו-`traveler_ids` בלבד (עם פיענוח אוטומטי של מחרוזות JSON מוברחות דרך `parseIfJsonString_`)
- Google Apps Script Web App (`doPost`) + מודול `HTTP` ב-Make (`POST`, `Content-Type: application/json`)
- שרשרת הפעלה ב-Make: `HTTP (1)` -> `JSON (Parse JSON) (2)` -> `Scenarios (Return output) (5)`

## מה אסור לו (גבולות - Guardrails)
- לא מחליף או מתקן בעצמו פעילויות, מלונות או תחבורה במסלול
- לא מתעלם ממחירים חסרים, לא מאומתים או מערכי `0` לא תקינים
- לא מכריע לפי העדפה אישית ולא בודק חפיפות לו"ז/כפילויות או כללי זכאות (באחריות סוכנים 1 ו-3)

## האם הוא רשאי לפסול (וטו)?
כן — רשאי להחזיר `budget_ok: false` ו/או `schema_ok: false` ולחסום המשך/אישור על `schema_error`, `unverified_zero_or_missing_price`, `budget_mismatch`, `group_budget_exceeded` או `traveler_budget_exceeded`.

## מימוש (קוד / לוגיקה)
המימוש המלא ב-Google Apps Script כולל:
- `doPost(e)` — פרסור גוף הבקשה, פיענוח בטוח של שדות JSON מוברחים דרך `parseIfJsonString_`, הפעלת הביקורת והחזרת JSON ב-`ContentService`
- `runBudgetAndSchemaAudit_(itinerary, catalog, budgetCaps, travelerIds)` — אימות מבנה בסיסי, חישוב מחדש של תחבורה, לינה ופעילויות (`per_person` / `flat`) כולל חלוקה ל-`per_traveler`, השוואה ל-`budget.total` המדווח ובדיקת תקרות קבוצתיות ואישיות
- קוד מלא: `your_solution/yourProjectCode/agent4_budget_schema_auditor/Code.gs`

## הוראות הפעלה ב-Make
1. להגדיר ב-`SCENARIO INPUTS` את `itinerary`, `catalog`, `budget_caps` ו-`traveler_ids` (`Type: text`), וב-`SCENARIO OUTPUTS` את `budget_ok` (`boolean`), `schema_ok` (`boolean`), `budget` (`collection`), `violations` (`array`) ו-`revision_notes` (`text`).
2. להפעיל במודול `HTTP (1)` קריאת `POST` לכתובת ה-Web App (`<Web App URL>`) עם Header `Content-Type: application/json`, גוף המכיל `itinerary`, `catalog`, `budget_caps`, `traveler_ids` ו-`Parse response: Yes`.
3. להריץ `JSON (Parse JSON) (2)` על `1. Data` (עם Data structure מתאים לפלט), ולמפות ב-`Scenarios (Return output) (5)` את `budget_ok`, `schema_ok`, `budget` (כולל `transport`, `lodging`, `activities`, `total` ו-`per_traveler`), `violations` ו-`revision_notes`.

## מה למדנו בבדיקה הבודדת
- הפונקציה `parseIfJsonString_` ממשיכה לספוג מחרוזות JSON מוברחות (`transport` / `lodging`) כשמופיעות מסוכן 2, במקביל לכך שסוכן 2 עודכן לנעילת תאריכים ולאכיפת `days` כמערך JSON תקין.
- במיפוי `Scenarios (Return output)` עבור `budget.per_traveler` מופיעים מפתחות מטיילים קבועים (כמו `t1`, `t2`), ולכן כדאי לוודא שה-Data structure תואם לכל המזהים האפשריים או לבדוק גם את `violations`.