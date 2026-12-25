import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPrettyLine } from '../src/core/logger.js';

test('pretty logger emits a consistent timestamp, level and inferred component tag', () => {
  const line = formatPrettyLine({
    level: 30,
    time: Date.parse('2026-12-25T08:30:15.123Z'),
    msg: 'WhatsApp connected',
    sessionId: 'primary',
    connected: true
  }, { color: false, timezone: 'Asia/Jakarta' });

  assert.match(line, /25 Dec 26 15:30:15\.123/);
  assert.match(line, /OCARLIZ/);
  assert.match(line, /INFO/);
  assert.match(line, /WHATSAPP/);
  assert.match(line, /sessionId="primary"/);
  assert.match(line, /connected=true/);
});

test('pretty logger supports component labels and distinct full-color ANSI output', () => {
  const line = formatPrettyLine({
    level: 40,
    time: Date.parse('2026-12-25T08:30:15.123Z'),
    msg: 'Owner CLI step completed',
    component: 'owner-cli',
    command: 'npm test',
    durationMs: 1250,
    exitCode: 0
  }, { color: true, timezone: 'Asia/Jakarta' });

  assert.match(line, /\u001b\[38;2;/);
  assert.match(line, /OWNER CLI/);
  assert.match(line, /WARN/);
  const plain = line.replace(/\\u001b\\[[0-?]*[ -/]*[@-~]/g, '');
  assert.match(plain, /durationMs=1250/);
  assert.match(plain, /exitCode=0/);
});

test('pretty logger strips embedded terminal controls from untrusted log values', () => {
  const line = formatPrettyLine({
    level: 30,
    time: Date.now(),
    msg: 'safe message\u001b[31m forged-color',
    component: 'system',
    detail: 'value\u001b[2Jhidden'
  }, { color: false });

  assert.doesNotMatch(line, /\u001b/);
  assert.match(line, /safe message forged-color/);
  assert.match(line, /valuehidden/);
});

test('pretty logger displays error context and a bounded stack trace', () => {
  const line = formatPrettyLine({
    level: 50,
    time: Date.now(),
    msg: 'Command execution failed',
    component: 'whatsapp',
    err: {
      type: 'TypeError',
      message: 'invalid command state',
      stack: 'TypeError: invalid command state\n at handler (handler.js:10:2)\n at process (index.js:4:1)'
    }
  }, { color: false });

  assert.match(line, /ERROR/);
  assert.match(line, /TypeError: invalid command state/);
  assert.match(line, /handler\.js:10:2/);
});
