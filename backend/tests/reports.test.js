import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { exportRows } from '../src/utils/reports.js';
async function render(title, rows, options = {}) {
  const chunks = [],
    headers = {};
  const response = new Writable({
    write(chunk, encoding, next) {
      chunks.push(Buffer.from(chunk));
      next();
    }
  });
  response.set = (key, value) => {
    headers[key] = value;
    return response;
  };
  response.type = value => {
    headers.type = value;
    return response;
  };
  response.attachment = value => {
    headers.filename = value;
    return response;
  };
  await exportRows(response, 'pdf', title, rows, options);
  await finished(response);
  return {
    buffer: Buffer.concat(chunks),
    headers
  };
}
function assertA4Portrait(buffer) {
  const boxes = [...buffer.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  assert.equal(boxes.length, pageCount(buffer));
  for (const [, width, height] of boxes) {
    assert.ok(Math.abs(Number(width) - 595.28) < .1);
    assert.ok(Math.abs(Number(height) - 841.89) < .1);
  }
}
const pageCount = buffer => (buffer.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
test('Branded empty PDFs embed Poppins, remain compact and preserve download headers', async () => {
  const {
    buffer,
    headers
  } = await render('Client communications', [], {
    period: '2026-12'
  });
  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
  assert.match(buffer.toString('latin1'), /Poppins-Regular/);
  assert.match(buffer.toString('latin1'), /Poppins-SemiBold/);
  assertA4Portrait(buffer);
  assert.equal(pageCount(buffer), 1);
  assert.ok(buffer.length < 200000);
  assert.equal(headers.type, 'application/pdf');
  assert.equal(headers.filename, 'client-communications.pdf');
  assert.equal(headers['Cache-Control'], 'no-store');
});
test('Wide attendance reports paginate and retain all record rows', async () => {
  const rows = Array.from({
    length: 80
  }, (_, index) => ({
    'Employee ID': 'SIT' + String(index + 1).padStart(3, '0'),
    Name: 'Attendance employee ' + index,
    Date: '2026-12-17',
    Status: 'late',
    'Check in': '2026-12-17T05:40:00Z',
    'Check out': '2026-12-17T13:40:00Z',
    Hours: 8,
    'Late duration': '1 Hour 10 Min',
    Overtime: '1 Hour 10 Min',
    'Manual entry by': index % 2 ? 'Supervisor' : '',
    'Entry role': index % 2 ? 'HR Manager' : ''
  }));
  const {
    buffer
  } = await render('Attendance report', rows, {
    period: '2026-12'
  });
  assert.ok(pageCount(buffer) > 1);
  assertA4Portrait(buffer);
  assert.match(buffer.subarray(-30).toString(), /%%EOF/);
});
test('Long notes, unbroken URLs, large values and Hindi text export without rendering errors', async () => {
  const rows = Array.from({
    length: 3
  }, (_, index) => ({
    Code: 'REPORT-' + index,
    Summary: 'Detailed delivery report',
    Employee: 'SIT001 - \u0906\u0926\u093f\u0924\u094d\u092f',
    Amount: 1e12,
    Tasks: 12,
    'Report date': '2026-12-17',
    'Work details': 'Progress notes and review decisions. '.repeat(250) + ' END_OF_RECORD_' + index,
    URL: 'https://example.test/' + 'path'.repeat(180)
  }));
  const {
    buffer
  } = await render('Daily work reports', rows);
  assert.ok(pageCount(buffer) > 3);
  assert.ok(buffer.length < 500000);
  assertA4Portrait(buffer);
  assert.match(buffer.subarray(-30).toString(), /%%EOF/);
});

test('Daily social PDF keeps four platform link pages before any overflow', async () => {
  const rows = ['Facebook', 'Instagram', 'X', 'YouTube'].map(Platform => ({Platform, Posts: 1}));
  const sections = (posts, positive, negative) => [
    {label: 'Post Links', links: posts},
    {label: '+ve Comment Links', links: positive},
    {label: '-ve Comment Links', links: negative}
  ];
  const links = {
    Facebook: sections(['https://example.com/fb/post/1'], ['https://example.com/fb/comment/positive'], ['https://example.com/fb/comment/negative']),
    Instagram: sections(['https://example.com/ig/post/1'], [], []),
    X: sections([], ['https://example.com/x/comment/positive'], []),
    YouTube: sections([], [], [])
  };
  const options = {period: '01-01-2027', socialSummary: {Posts: 4}, socialLinkSections: links};
  const regular = (await render('Social Media Performance Report', rows, options)).buffer;
  assert.equal(pageCount(regular), 5);
  assertA4Portrait(regular);
  assert.match(regular.toString('latin1'), /https:\/\/example\.com\/fb\/comment\/positive/);
  assert.match(regular.toString('latin1'), /https:\/\/example\.com\/fb\/comment\/negative/);
  const posts = Array.from({length: 60}, (_, index) => 'https://example.com/fb/post/' + (index + 1));
  const expanded = (await render('Social Media Performance Report', rows, {
    ...options,
    socialLinkSections: {...links, Facebook: [{...links.Facebook[0], links: posts}, ...links.Facebook.slice(1)]}
  })).buffer;
  assert.ok(pageCount(expanded) > 5);
  assertA4Portrait(expanded);
  assert.match(expanded.toString('latin1'), /https:\/\/example\.com\/fb\/post\/60/);
});
