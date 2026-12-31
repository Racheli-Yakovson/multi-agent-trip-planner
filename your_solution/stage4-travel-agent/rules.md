# כללי עצירה, פסילה ופנייה לאדם

## מגבלת סבבים
מספר הסבבים המקסימלי בלולאת התיקון (`Repeater`) הוא **3 סבבים** (`max_retries = 3`). בכל סבב נרשמת רשומה ב-`trace` ומועברות `revision_notes` מהשלב הפוסל.

## מתי התוכנית מוכנה (`feasible` / `approved`)
התוכנית מסומנת כ-`feasible` כאשר מתקיימים כל התנאים הבאים:
- סוכן 1 אישר לפחות יעד זכאי אחד (`eligible_destinations`).
- סוכן 2 הפיק מסלול מלא (`transport`, `lodging`, `days`, `tradeoffs`) נעול לתאריכי `start_date`–`end_date`, כאשר `days` הוא מערך JSON תקין (`[...]`) והמבנה מפוענח בהצלחה (כולל `parseIfJsonString_` לשדות ממוסגרים).
- סוכן 3 החזיר `qa_status = "PASS"` ללא חפיפות, כפילויות או הפרות `buffer_minutes`.
- סוכן 4 החזיר `budget_ok = true` ו-`schema_ok = true` עם אימות מזהים ומחירים מול הקטלוג.

## מתי עוצרים ופונים לנועה (`infeasible` / `blocked`)
עוצרים ומחזירים מצב `infeasible` (או `blocked` / `qa_failed_max_retries` / `budget_or_schema_failed_max_retries`) כאשר:
- אין יעדים זכאים בסוכן 1 (`blocked_destinations` / `traveler_restrictions`).
- לאחר 3 סבבים עדיין קיימות הפרות QA (`qa_status = "FAIL"`), חריגות תקציב (`budget_ok = false`), כשל סכימה (`schema_ok = false`) או מזהי/מחירי קטלוג חסרים/לא מאומתים.

במצב זה הפלט כולל:
- `violated_constraints`: רשימת ההפרות והמזהים הבעייתיים מתוך `violations` ו-`revision_notes`.
- לפחות 2 חלופות מלאות עם `relaxes` (למשל: הרחבת תקציב / החלפת מלון או טיסה / הורדת פעילות / התאמת יעד מאושר).
- שאלה אחת ממוקדת ב-`question_for_human` (למשל: איזה אילוץ נועה מעדיפה לרכך כדי להמשיך).
- `trace`: יומן הסבבים המלא עד העצירה.

## מה הוא לא עושה
- לא מתפשר בשקט על תקציב, תזמון, כפילויות או כשל סכימה.
- לא ממציא מחירים או מזהים שאינם קיימים בקטלוג (`transport.json`, `hotels.json`, `activities.json`).
- לא מריץ `Webhook response` כפול באותה ריצה.