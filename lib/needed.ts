/** The exam grade needed to reach a course grade. */
export interface Part {
  grade: number;
  /** Percent of the course grade. */
  weight: number;
}

export type Needed =
  | { kind: 'weights' }
  | ({ examWeight: number } & (
      | { kind: 'impossible'; highest: number }
      | { kind: 'minimum' | 'needed'; grade: number }
      | { kind: 'reached' }
    ));

/** Binary fractions leave 72.5 as 72.50000000000001, which must not round to 72.6. */
const EPSILON = 1e-7;

export function neededGrade(parts: Part[], target: number, minimum = 0): Needed {
  const used = parts.reduce((sum, p) => sum + p.weight, 0);
  if (used > 100 - EPSILON) return { kind: 'weights' };
  const earned = parts.reduce((sum, p) => sum + p.grade * p.weight, 0);
  const examWeight = Math.round((100 - used) * 1e6) / 1e6;
  // Up, so the answer is never too low.
  const grade = Math.ceil(((target * 100 - earned) / (100 - used)) * 10 - EPSILON) / 10;
  if (grade > 100) {
    const highest = Math.floor(((earned + 100 * (100 - used)) / 100) * 10 + EPSILON) / 10;
    return { kind: 'impossible', highest, examWeight };
  }
  if (minimum > Math.max(grade, 0)) return { kind: 'minimum', grade: minimum, examWeight };
  if (grade <= 0) return { kind: 'reached', examWeight };
  return { kind: 'needed', grade, examWeight };
}
