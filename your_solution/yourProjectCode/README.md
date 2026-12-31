# הרצת מערך האורקסטרציה (Make + קודים)

תיקייה זו מרכזת את קובצי הקוד, ממשק השליחה והייצואים הנקיים של ה-Blueprints מ-Make (ללא מפתחות, טוקנים, כתובות פריסה מלאות או פרטים אישיים).

## מבנה התיקייה
- `agent_1_eligibility/` — קוד JavaScript של סוכן 1
- `agent3_schedule_dedup_qa/` — קוד JavaScript של סוכן 3
- `agent4_budget_schema_auditor/` — קוד JavaScript של סוכן 4
- `Submission form with a scenario/` — ממשק ה-HTML לשליחת תרחישים והצגת תוצאות (כולל העתקה/הורדה של ה-JSON המלא)
- `blueprints/` (או `make/`) — ה-Blueprints שיוצאו מ-Make לאחר ניקוי:
  - `agent1_eligibility_blueprint.json`
  - `agent2_itinerary_builder_blueprint.json`
  - `agent3_schedule_dedup_qa_blueprint.json`
  - `agent4_budget_schema_auditor_blueprint.json`
  - `orchestrator_trip_pipeline_blueprint.json`
- `.env.example` — תבנית למשתני סביבה (ללא ערכים אמיתיים)

## הכנה לפני הרצה
1. **ייבוא Blueprints ל-Make:** ייבא את קובצי ה-JSON מתיקיית ה-Blueprints לתוך החשבון שלך ב-Make.
2. **חיבורים וכתובות פריסה:**
   - בסוכנים 1, 3 ו-4: החלף את `YOUR_DEPLOYMENT_ID` בכתובת ה-Web App של Google Apps Script שלך.
   - בסוכן 2: חבר מחדש את מודול Gemini (`__IMTCONN__`) לחשבון שלך.
   - ב-Orchestrator: חבר מחדש את מודולי Google Drive (`__IMTCONN__`) ועדכן את מזהי התיקייה/קבצים (`rules.json`, `transport.json`, `hotels.json`, `activities.json`), וודא שחיבורי ה-Subscenarios תואמים.
3. **משתני סביבה:** העתק את `.env.example` לקובץ `.env` מקומי (אם נעשה בו שימוש) והזן בו את הערכים המקומיים שלך.

## הרצת התרחישים (`s1`–`s4`)
1. פתח את קובץ ה-HTML שבתוך `Submission form with a scenario/` בדפדפן.
2. הזן את כתובת ה-Webhook של ה-Orchestrator מ-Make (או ודא שהיא מוגדרת מקומית).
3. טען/הדבק את ה-JSON של התרחיש (`s1`–`s4`) והרץ.
