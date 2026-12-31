# סוכן 2 — תכנון מסלול ולינה (Itinerary Builder Agent)

## תפקיד
בונה טיוטת שלד טיול שלמה, מציאותית ומבוססת-נתונים עבור יעד מאושר אחד בלבד מתוך מאגר הנתונים שסופק (תחבורה, מלונות, חדרים ולו"ז יומי), תוך כיבוד מגבלות מטיילים, נעילת תאריכים ותיעוד פשרות.

## קלט
- `eligible_destination` (Type: text) — היעד היחיד שכבר אושר לבניית המסלול
- `traveler_restrictions` (Type: text / JSON) — סטטוס ומגבלות לכל מטייל ביעד (`traveler_id`, `destination`, `status`: `ok | restricted | blocked`, `reasons`)
- `catalog_json` (Type: text / JSON) — מקור האמת היחיד לאפשרויות הזמינות (`transport`, `hotels`, `activities`)
- `revision_notes` (Type: text, אופציונלי) — הוראות תיקון ממוקדות מסבב בדיקה קודם
- `start_date` (Type: text, `YYYY-MM-DD`) — תאריך ההתחלה המדויק של הטיול (צ'ק-אין ויום ראשון במסלול)
- `end_date` (Type: text, `YYYY-MM-DD`) — תאריך הסיום המדויק של הטיול (צ'ק-אאוט ויום אחרון במסלול)

## פלט (מובנה, כך שסוכן אחר יכול לצרוך)
```json
{
  "transport": {
    "outbound": {
      "id": "<exact transport id from catalog_json>",
      "traveler_ids": ["..."],
      "departure": "<exact timestamp>",
      "arrival": "<exact timestamp>",
      "notes": "..."
    },
    "return": {
      "id": "<exact transport id from catalog_json>",
      "traveler_ids": ["..."],
      "departure": "<exact timestamp>",
      "arrival": "<exact timestamp>",
      "notes": "..."
    }
  },
  "lodging": [
    {
      "hotel_id": "<exact hotel id from catalog_json>",
      "room_id": "<exact room id from catalog_json>",
      "check_in": "<YYYY-MM-DD>",
      "check_out": "<YYYY-MM-DD>",
      "traveler_ids": ["..."],
      "restriction_notes": "..."
    }
  ],
  "days": [
    {
      "date": "<YYYY-MM-DD>",
      "items": [
        {
          "activity_id": "<exact activity id from catalog_json>",
          "title": "<exact activity title>",
          "start_time": "<HH:MM>",
          "end_time": "<HH:MM>",
          "traveler_ids": ["..."],
          "notes": "..."
        }
      ]
    }
  ],
  "tradeoffs": ["..."]
}
```

## כלים ונתונים שמותר לו להשתמש בהם
- `eligible_destination`, `traveler_restrictions`, `catalog_json`, `revision_notes`, `start_date` ו-`end_date` בלבד
- מודול LLM (Google Gemini AI ב-Make) עם `Temperature: 0.2` והנחיית מערכת לאיסור המצאות
- שרשרת הפעלה ב-Make: `Google Gemini AI` -> `JSON (Parse JSON)` -> `Scenarios (Return output)`

## מה אסור לו (גבולות - Guardrails)
- לא ממציא, משנה או ממזג מזהים (`id`, `hotel_id`, `room_id`, `activity_id`) שלא קיימים ב-`catalog_json`
- לא מחליף יעד, לא מציע חלופת יעד ולא מערבב פריטים מיעדים אחרים
- לא משבץ מטייל `blocked` (אלא אם הונחה במפורש) ולא מתעלם ממגבלות ללא תיעוד ב-`tradeoffs`
- לא מחשב `budget.total`, לא מחזיר `budget_ok` / `qa_status` / `PASS` / `FAIL` ולא מאשר לעצמו עמידה בלו"ז או בתקציב
- **נעילת תאריכים ומשך לינה:** אסור לשנות תאריכים או לקצר לילות כדי להוריד עלות או להתאים לתקציב (`lodging[0].check_in === start_date`, `lodging[0].check_out === end_date`, וכל התאריכים ב-`days` בטווח הטיול)
- **מבנה `days` תקין בלבד:** `days` חייב לחזור כמערך JSON תקין (`[...]`) של אובייקטי יום, ולעולם לא כרצף אובייקטים מופרדים בפסיק ללא סוגריים מרובעים (אם מחזירים כמחרוזת — חובה `JSON.stringify` של מערך מלא)

## האם הוא רשאי לפסול (וטו)?
לא — תפקידו לבנות שלד טיול ולתעד פשרות ב-`tradeoffs` (או להציע תיקונים בסבב חוזר). וטו והחזרה לתיקון מנוהלים על ידי ה-Orchestrator וסוכני הבקרה (1, 3 ו-4).

## מימוש (קוד / לוגיקה)
המימוש מבוסס על Prompt ו-System Instructions ב-Google Gemini AI בתוך Make (ללא קובץ `.gs` ב-`yourProjectCode`), ומוגדר ב-`SCENARIO INPUTS` / `SCENARIO OUTPUTS` של התרחיש.

## הוראות הפעלה ב-Make
1. להגדיר ב-`Scenario inputs` את `eligible_destination`, `traveler_restrictions`, `catalog_json`, `revision_notes`, `start_date` ו-`end_date` (`Type: text`)
2. להזין למודול `Google Gemini AI` את ההנחיה והקלטים, ולהפעיל `JSON (Parse JSON)` על `1. Result`
3. למפות ב-`Scenarios (Return output)` את `transport`, `lodging`, `days` ו-`tradeoffs` אל `SCENARIO OUTPUTS`

## מה למדנו בבדיקה הבודדת
- הפרדת ההרכבה (סוכן 2) מהבקרות (סוכנים 3 ו-4) מונעת "אישור עצמי" של חפיפות שעות, כפילויות וטעויות תקציב
- חובה להקפיד על פלט JSON נקי (ללא גדרות markdown) ועל `days` כמערך תקין (`[...]`) כדי ש-`Parse JSON`, `Return output` וסוכן 3 יעבדו בלי שבר
- הוספת `start_date` ו-`end_date` כחוק נעילה קשיח מנעה קיצור לילות ואי-התאמות תאריכים (אומת ב-`Bundle 1`, `s1` ו-`s3`)
- הערה לליטוש עתידי: בהרצות נצפו לעיתים שיבוצים שאינם מותאמים במלואם לשעות פתיחה (`opening_hours`) או למגבלת תזונה (`vegetarian_ok`)