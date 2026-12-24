import { expect, test } from 'vitest';
import { normalizeMoodleUrl, originPattern } from '../../lib/moodle/moodleUrl';

test.each([
  ['https://moodle.colman.ac.il', 'https://moodle.colman.ac.il'],
  ['  moodle.colman.ac.il/  ', 'https://moodle.colman.ac.il'],
  ['https://moodle.colman.ac.il/my/', 'https://moodle.colman.ac.il'],
  ['https://moodle.colman.ac.il/course/view.php?id=1#x', 'https://moodle.colman.ac.il'],
  ['https://a.colman.ac.il/moodlestandalone/my/', 'https://a.colman.ac.il/moodlestandalone'],
  ['https://a.colman.ac.il:8443/x', 'https://a.colman.ac.il:8443/x'],
])('normalizes %s', (input, baseUrl) => {
  expect(normalizeMoodleUrl(input)).toEqual({ ok: true, baseUrl });
});

test.each([
  ['', 'invalid'],
  ['not a url', 'invalid'],
  ['https://*.ac.il', 'invalid'],
  ['https://*/', 'invalid'],
  ['https://user:pw@moodle.colman.ac.il', 'invalid'],
  ['http://moodle.colman.ac.il', 'notHttps'],
  ['ftp://moodle.colman.ac.il', 'notHttps'],
  ['https://moodle.example.ac.il', 'notCollege'],
  ['https://notcolman.ac.il', 'notCollege'],
  ['https://moodle.colman.ac.il.example.com', 'notCollege'],
])('rejects %s', (input, error) => {
  expect(normalizeMoodleUrl(input)).toEqual({ ok: false, error });
});

test('permission pattern covers one host', () => {
  expect(originPattern('https://a.colman.ac.il:8443/x')).toBe('https://a.colman.ac.il/*');
});
