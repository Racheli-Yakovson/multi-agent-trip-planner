# סוכן 1 — חוקים, דרכונים וזכאות (Eligibility & Rules Agent)

## תפקיד
מנוע בדיקה דטרמיניסטי ב-Google Apps Script (מופעל מ-Make דרך HTTP POST) שבודק התאמת יעדים, תוקף דרכונים, מגבלות מדרגות ותמיכה תזונתית לכל מטייל לפי חוקי הכניסה.

## קלט
- `scenario_json` (Type: text / JSON) — פרטי התרחיש, היעדים המותרים (`destinations_allowed`), תאריך חזרה (`trip.end_date`, עם fallback ל-`return_date`), דגל `abroad_only` (כשמוגדר ברמת התרחיש), ורשימת המטיילים (`travelers`, כולל `max_steps` / `max_stairs` ו-`dietary`)
- `rules_json` (Type: text / JSON) — חוקי היעדים (`destination_rules`), תמיכה תזונתית (`dietary_support`), דגל `abroad_only` ומספר ימי תוקף דרכון נדרשים אחרי החזרה (`require_passport_valid_after_return_days`)
- `run_id` (Type: text) — מזהה ריצה למעקב (מוגדר בממשק הקלט של התרחיש ב-Make; נשמר ליומן ה-`trace` של ה-Orchestrator ולא מנוצל כרגע בתוך גוף ה-POST של ה-HTTP)

*הערת מיפוי (למען קריאות):* ב-Body של ה-HTTP השדות נקראים `scenario` ו-`rules`, וממופים אליהם בהתאמה `scenario_json` ו-`rules_json`.

## פלט (מובנה, כך שסוכן אחר יכול לצרוך)
```json
{
  "eligible_destinations": ["..."],
  "blocked_destinations": [
    { "destination": "...", "reasons": ["..."] }
  ],
  "traveler_restrictions": [
    {
      "traveler_id": "...",
      "destination": "...",
      "status": "ok | restricted | blocked",
      "reasons": ["..."]
    }
  ],
  "notes": ["..."]
}
```

## כלים ונתונים שמותר לו להשתמש בהם
- קובץ/אובייקט `scenario_json` ו-`rules_json` בלבד
- נקודת קצה של Google Apps Script Web App (`POST`, `Content-Type: application/json`) המריצה את `doPost(e)` ו-`evaluateEligibility(scenario, rules)`

## מה אסור לו (גבולות - Guardrails)
- לא ממציא יעדים, חוקים או תאריכי תוקף דרכון שלא קיימים בקלט
- לא בוחר טיסות, מלונות או פעילויות ולא משנה תקציב
- לא מריץ LLM לצורך החלטת זכאות או וטו
- ב-`catch` מחזיר מבנה פלט תקין עם מערכים ריקים והודעת שגיאה ב-`notes` במקום להפיל את הזרימה

## האם הוא רשאי לפסול (וטו)?
כן — **שער וטו מיידי**. חוסם יעד (`blocked_destinations`) כאשר:
- `rules.abroad_only` (או `scenario.abroad_only`) פעיל והיעד אינו דורש דרכון (`requires_passport === false`)
- לפחות מטייל אחד נכשל בתוקף הדרכון הנדרש (`return_date + require_passport_valid_after_return_days`) עבור יעד שדורש דרכון
מגבלות מדרגות (`max_stairs` / `max_steps`) ותזונה (`dietary`) מסומנות כ-`restricted` (או `blocked` אם כבר נחסם מדרכון) ומועברות ל-Orchestrator.

## מימוש (קוד / לוגיקה)
המימוש המלא ב-Google Apps Script כולל:
- `doPost(e)` — פרסור בטוח של `body.scenario` ו-`body.rules` (תומך גם במחרוזת JSON וגם באובייקט) והחזרת JSON ב-`ContentService`
- `evaluateEligibility(scenario, rules)` — חישוב `minPassportDate`, בדיקת דרכון רוחבית, בדיקת `abroad_only`, בדיקת `max_stairs` / `max_steps` מול `max_stairs_supported`, ובדיקת `dietary_support`
- קוד מלא: `your_solution/yourProjectCode/agent_1_eligibility/Code.gs`

## הוראות הפעלה ב-Make
1. במודול ה-HTTP (`POST`): הגדרת `Content-Type: application/json` ו-Body בפורמט `{"scenario": ..., "rules": ...}` עם `Parse response: Yes`
2. מיפוי 4 שדות הפלט (`eligible_destinations`, `blocked_destinations`, `traveler_restrictions`, `notes`) אל `SCENARIO OUTPUTS` של התרחיש

## מה למדנו בבדיקה הבודדת
- בדיקת הדרכון היא חסימה רוחבית לכל יעד שדורש דרכון, כך שאפילו מטייל אחד חסר תוקף מונע יציאה ליעד כזה
- ה-Body של מודול ה-HTTP משתמש במפתחות `scenario` ו-`rules`, בעוד ש-`Scenario inputs` מגדיר `scenario_json`, `rules_json` ו-`run_id` — נשמר מיפוי מכוון למען קריאות ויש לוודא שכל הקלטים ממופים בפועל
- הצלבה עם `eligible_destinations` ב-Orchestrator (מול `destinations_allowed` של התרחיש) נדרשת לפני הפעלת סוכן 2 או פנייה לאדם (`infeasible` + חלופות + `question_for_human`)
- **אימות מהרצות הקצה-לקצה (`s1`, `s3`, `s4`):** הסינון אומת בפועל — בתרחישים `s1` ו-`s3` התקבל `eligible=ETH,LON` (פסילת `ATH` בגלל תוקף דרכון יעל), ובתרחיש `s4` התקבל `eligible=LON` (פסילת `ETH` בגלל `abroad_only: true` ופסילת `ATH` בגלל דרכון יעל)
- ביומן ה-`trace` של ה-Orchestrator נרשם סיכום קצר (`agent_1: PASS | eligible=...`), בעוד ש-`run_id` נשמר ברמת ההרצה הכללית