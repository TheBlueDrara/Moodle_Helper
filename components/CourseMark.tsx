/** The course's colour beside its name. A course without a colour class gets nothing. */
export function CourseMark({ colour }: { colour: string }) {
  return /^c[1-9]$/.test(colour) ? <span class={`mark ${colour}`} aria-hidden="true" /> : null;
}
