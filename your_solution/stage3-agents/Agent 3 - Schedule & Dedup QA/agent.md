# סוכן 3 — בקרת לו"ז וכפילויות (Schedule & Dedup QA Agent)

## תפקיד
מבצע בדיקה דטרמיניסטית של שלד המסלול (חפיפות זמנים, כפילויות פעילויות והתנגשויות עם זמני תחבורה) ומחזיר `PASS` או `FAIL` עם פירוט הפרות והנחיות תיקון ממוקדות (`revision_notes`).

## קלט
- `days` (Type: text / JSON) — מערך הימים והפעילויות מפלט סוכן 2 (מערך JSON תקין `[...]` או `JSON.stringify` של מערך מלא; לא רצף אובייקטים מופרד בפסיק)
- `traveler_ids` (Type: text / JSON) — מזהי המטיילים הרלוונטיים לבדיקה
- `transport` (Type: text / JSON) — זמני הגעה/יציאה של הלוך וחזור (`outbound.arrival`, `return.departure`), כולל תמיכה במחרוזת JSON ממוסגרת מסוכן 2
- `buffer_minutes` (Type: number, ברירת מחדל: `60`) — מרווח דקות מינימלי מול תחבורה

## פלט (מובנה, כך שסוכן אחר יכול לצרוך)
```json
{
  "qa_status": "PASS | FAIL",
  "violations": [
    {
      "type": "time_overlap | duplicate_activity | transport_conflict",
      "traveler_id": "t1",
      "date": "2027-03-15",
      "activity_ids": ["A-ETH-01"],
      "reason": "..."
    }
  ],
  "revision_notes": "..."
}
```

## כלים ונתונים שמותר לו להשתמש בהם
- `days`, `transport`, `traveler_ids` ו-`buffer_minutes` בלבד (עם פיענוח אוטומטי של מחרוזות JSON מוברחות דרך `parseIfJsonString_`)
- Google Apps Script Web App (`doPost`) + מודול `HTTP` ב-Make (`POST`, `Content-Type: application/json`)
- שרשרת הפעלה ב-Make: `HTTP` -> `JSON (Parse JSON)` (`Agent3_QA_Output`) -> `Scenarios (Return output)`

## מה אסור לו (גבולות - Guardrails)
- לא משכתב ולא מתקן בעצמו את הלו"ז או את רשימת הפעילויות
- לא מכריע לפי העדפה אישית או דירוג איכות בין פעילויות
- לא בודק עלויות, תקציב, נגישות/מדרגות או כללי זכאות של יעד (באחריות סוכנים 1 ו-4)

## האם הוא רשאי לפסול (וטו)?
כן — רשאי להחזיר `qa_status: "FAIL"` ולחסום המשך/אישור על `time_overlap`, `duplicate_activity`, `transport_conflict` או טווחי שעות לא תקינים.

## מימוש (קוד / לוגיקה)
המימוש המלא ב-Google Apps Script כולל:
- `doPost(e)` — פרסור גוף הבקשה, פיענוח בטוח של שדות JSON מוברחים דרך `parseIfJsonString_`, הפעלת הבדיקות והחזרת JSON ב-`ContentService`
- `runScheduleAndDedupQA_(transport, days, bufferMinutes)` — בדיקת כפילויות פעילויות למטייל (`duplicate_activity`), התנגשויות עם זמני הגעה/יציאה של תחבורה (`transport_conflict`) כולל מרווח `buffer_minutes`, וחפיפות שעות יומיות (`time_overlap`)
- קוד מלא: `your_solution/yourProjectCode/agent3_schedule_dedup_qa/Code.gs`

## הוראות הפעלה ב-Make
1. להגדיר ב-`SCENARIO INPUTS` את `days`, `traveler_ids`, `transport` (`Type: text`) ו-`buffer_minutes` (`Type: number`).
2. להפעיל במודול `HTTP` קריאת `POST` לכתובת ה-Web App עם `Content-Type: application/json` ו-`Parse response: Yes`.
3. להריץ `JSON (Parse JSON)` על `1. Data` עם Data structure `Agent3_QA_Output`, ולמפות ב-`Scenarios (Return output)` את `qa_status`, `violations` ו-`revision_notes`.

## מה למדנו בבדיקה הבודדת
- הפונקציה `parseIfJsonString_` ממשיכה לספוג מחרוזות JSON מוברחות (`transport` / `lodging`) כשמופיעות מסוכן 2, במקביל לכך שסוכן 2 עודכן לנעילת תאריכים ולאכיפת `days` כמערך JSON תקין.
- בדיקות הכפילות והחפיפות נשענות על `traveler_ids` שבתוך כל `item` ב-`days` (הפרמטר `traveler_ids` ברמת ה-payload מתקבל בקלט אך לא נאכף בנפרד).