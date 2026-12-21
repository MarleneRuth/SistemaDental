// CSP de las páginas (F7): nonce por respuesta, sin eval en producción, sin objetos ni marcos.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { buildCsp, newNonce } from '../src/lib/csp.ts';

test('CSP de producción: nonce, sin eval ni inline en scripts, sin objetos ni marcos', () => {
  const csp = buildCsp('abc123');
  assert.match(csp, /script-src 'self' 'nonce-abc123' 'strict-dynamic'(;|$)/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /connect-src 'self'(;|$)/);
});

test('CSP de desarrollo agrega eval y websocket para la recarga en caliente', () => {
  const csp = buildCsp('n', true);
  assert.match(csp, /script-src[^;]*'unsafe-eval'/);
  assert.match(csp, /connect-src 'self' ws:/);
});

test('el nonce es distinto en cada respuesta y tiene 128 bits', () => {
  const a = newNonce();
  const b = newNonce();
  assert.notEqual(a, b);
  assert.equal(Buffer.from(a, 'base64').length, 16);
});
