// 0.1.9: weak Ed25519 / X25519 keys are refused (node:crypto alone accepts them).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as c from '../dist/crypto.js';

const hex = (h) => Buffer.from(h, 'hex');
const TORSION = [
  '0100000000000000000000000000000000000000000000000000000000000000', 'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  '0000000000000000000000000000000000000000000000000000000000000000', '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a', '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa', '0000000000000000000000000000000000000000000000000000000000000080',
];

test('torsion points (both sign bits) and y ≥ p are weak; honest keys are not', () => {
  for (const h of TORSION) {
    assert.equal(c.weakEd25519(hex(h)), true, h);
    const b = hex(h); b[31] ^= 0x80;
    assert.equal(c.weakEd25519(b), true, h + '^sign');
  }
  assert.equal(c.weakEd25519(hex('edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f')), true);
  assert.equal(c.weakX25519(Buffer.alloc(32)), true);
  for (let i = 0; i < 200; i++) {
    const k = c.generateKeys();
    assert.equal(c.weakEd25519(k.sig) || c.weakX25519(k.kex), false);
  }
});

test('the identity key cannot «sign» an envelope; a bundle with it is refused', () => {
  const A = Buffer.alloc(32); A[0] = 1;
  const w = c.generateKeys(), a = c.generateKeys();
  const env = c.seal({ wallet_id: 'wal_x', from: 'wallet', to: 'ag_x', payload: { t: 'status' }, senderSigPriv: w.sig_priv, recipientKexPub: a.kex });
  assert.equal(c.verify(env, w.sig), true);
  const sig = Buffer.alloc(64); sig[0] = 1;
  // node:crypto alone accepts the forgery for any message …
  const pk = crypto.createPublicKey({ key: Buffer.concat([hex('302a300506032b6570032100'), A]), format: 'der', type: 'spki' });
  assert.equal(crypto.verify(null, Buffer.from('anything'), pk, sig), true);
  // … the agent does not
  assert.equal(c.verify({ ...env, sig: sig.toString('base64url') }, A), false);
  assert.throws(() => c.parseBundle(`${A.toString('base64url')}.${a.kex.toString('base64url')}`), /E2E_WEAK_KEY/);
});
