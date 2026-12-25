/** A board post's topic, from its title only: the post itself is never read. */
import { isMarathon } from './marathons';
import { isGradeTitle } from './moodleClient';

export type Topic = 'dates' | 'grades' | 'review' | 'help' | 'exams' | 'lessons' | 'general';

// \b does not know Hebrew letters. A whole word, with its usual prefixes (ה, ו, ב, ל, של...).
export const words = (list: string) => new RegExp(`(?<![א-ת])[והשבלכמ]{0,3}(?:${list})(?![א-ת])`);

// What a "change" or an "update" must be about to be about the schedule.
const WHAT =
  '(?:ה?מועד|ה?תאריך|ה?שעה|שעת|ה?שעות|ה?חדר|ה?כיתה|ה?מיקום|ה?שיעור|ה?הרצאה|ה?תרגול|ה?הגשה|ה?מבחן|ה?בחינה|ה?בוחן|ה?מרתון)';
const DATES = new RegExp(
  [
    'דחיי?ת|נדח[הת]|נדחו|הוקדמ|הקדמת|הארכת|הוארך|בוטל|ביטול|מתבטל',
    // Is not or will not be taking place: מתקיים, יתקיימו, תתקיים...
    'לא [מית]תקיי?[םמ]',
    `(?:שינוי|שינויים|עדכון) ב?${WHAT}`,
    'שיעור השלמה|מעבר ל-?(?:זום|Zoom)',
  ].join('|'),
  'i',
);
const RESULTS = /תוצאות ה?(?:מבחן|בחינה|בוחן)/;
const REVIEW = /תגבור|שיעור(?:י)? (?:חזרה|עזר)|חזרה (?:לקראת|למבחן|לבחינה)/;
const HELP = /שע(?:ת|ות) (?:ה)?קבלה|עזרה|תמיכה|שאלות ותשובות|שו["״]ת|מתרגל/;
const EXAMS = words('בוחן|בחנים|מבחן|מבחנים|בחינה|בחינות');
const LESSONS = words(
  'מפגש(?:ים)?|יחידה|יחידות|יחידת|שיעור(?:ים|י)?|הרצאה|הרצאות|הרצאת|תרגיל(?:ים)?|תרגול(?:ים)?|מטלה|מטלות|מטלת|מצגת|מצגות|בקיאות',
);

/** First match wins, so a title has exactly one topic. */
export function topicOf(title: string): Topic {
  if (DATES.test(title)) return 'dates';
  if (isGradeTitle(title) || RESULTS.test(title)) return 'grades';
  if (isMarathon(title) || REVIEW.test(title)) return 'review';
  if (HELP.test(title)) return 'help';
  if (EXAMS.test(title)) return 'exams';
  return LESSONS.test(title) ? 'lessons' : 'general';
}
