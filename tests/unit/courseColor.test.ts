import { expect, test } from 'vitest';
import { assignSlots } from '../../lib/courseColor';

const course = (id: number, name = `קורס ${id}`) => ({ id, name: `2027 א ${name}` });
const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => course(id));

test('a course keeps its slot when the list is reordered, grows or shrinks', () => {
  const first = assignSlots({}, [course(1), course(2), course(3)]);
  expect(first).toEqual({ 1: 1, 2: 2, 3: 3 });
  expect(assignSlots(first, [course(3), course(1), course(2)])).toEqual(first);
  // The removed course's slot is free for the next new one.
  expect(assignSlots(first, [course(4), course(3), course(1)])).toEqual({ 1: 1, 3: 3, 4: 2 });
});

test('self-study units take 8 and 9, others only after 1 to 7', () => {
  const units = [course(1, 'לומדה: א'), course(2, 'לומדה: ב'), course(3, 'לומדה: ג')];
  expect(assignSlots({}, units)).toEqual({ 1: 8, 2: 9, 3: 1 });
  expect(Object.values(assignSlots({}, nine))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('with all nine taken, the least used slot, lowest first', () => {
  const full = assignSlots({}, nine);
  const ten = assignSlots(full, [...nine, course(10, 'לומדה: א')]);
  expect(ten[10]).toBe(1);
  expect(assignSlots(ten, [...nine, course(10), course(11)])[11]).toBe(2);
});
