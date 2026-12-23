import { expect, test } from 'vitest';
import { normalizeMoodleUrl, originPattern } from '../../lib/moodle/moodleUrl';

test.each([
  ['https://moodle.colman.ac.il', 'https://moodle.colman.ac.il'],
  ['  moodle.colman.ac.il/  ', 'https://moodle.colman.ac.il'],
  ['https://moodle.colman.ac.il/my/', 'https://moodle.colman.ac.il'],
  ['https://moodle.colman.ac.il/course/view.php?id=1#x', 'https://moodle.colman.ac.il'],
  ['https://a.example.ac.il/moodlestandalone/my/', 'https://a.example.ac.il/moodlestandalone'],
  ['https://a.example.ac.il:8443/x', 'https://a.example.ac.il:8443/x'],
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
])('rejects %s', (input, error) => {
  expect(normalizeMoodleUrl(input)).toEqual({ ok: false, error });
});

test('permission pattern covers one host', () => {
  expect(originPattern('https://a.example.ac.il:8443/x')).toBe('https://a.example.ac.il/*');
});
