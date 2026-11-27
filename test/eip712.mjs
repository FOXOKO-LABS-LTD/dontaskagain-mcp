// EIP-712 TransferWithAuthorization (EIP-3009) for tests only: digest, sign, recover. The package itself never signs.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak256, toChecksumAddress } from '../dist/validate.js';

const k = (s) => keccak256(Buffer.from(s, 'utf8'));
const DOMAIN_T = k('EIP712Domain(string name,string version,uint256 chainId,address verifyingC' + 'ontract)');
const AUTH_T = k('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)');
const u256 = (v) => Buffer.from(BigInt(v).toString(16).padStart(64, '0'), 'hex');
const addr = (a) => Buffer.concat([Buffer.alloc(12), Buffer.from(a.slice(2), 'hex')]);
const b32 = (h) => Buffer.from(h.slice(2).padStart(64, '0'), 'hex');

export function digest(domain, m) {
  const ds = keccak256(Buffer.concat([DOMAIN_T, k(domain.name), k(domain.version), u256(domain.chainId), addr(domain.verifyingContract)]));
  const sh = keccak256(Buffer.concat([AUTH_T, addr(m.from), addr(m.to), u256(m.value), u256(m.validAfter), u256(m.validBefore), b32(m.nonce)]));
  return '0x' + keccak256(Buffer.concat([Buffer.from([0x19, 0x01]), ds, sh])).toString('hex');
}
export function sign(dig, keyHex) {
  const s = secp256k1.sign(Buffer.from(dig.slice(2), 'hex'), Buffer.from(keyHex.slice(2), 'hex'), { prehash: false, format: 'recovered' });
  return '0x' + Buffer.from(s.subarray(1)).toString('hex') + (27 + s[0]).toString(16);
}
export function recover(dig, sigHex) {
  const b = Buffer.from(sigHex.slice(2), 'hex');
  const rec = Buffer.concat([Buffer.from([b[64] - 27]), b.subarray(0, 64)]);
  const pub = secp256k1.recoverPublicKey(rec, Buffer.from(dig.slice(2), 'hex'), { prehash: false });
  const full = secp256k1.Point.fromBytes(pub).toBytes(false);
  return toChecksumAddress('0x' + keccak256(full.subarray(1)).subarray(12).toString('hex'));
}
export function addressOf(keyHex) {
  const full = secp256k1.getPublicKey(Buffer.from(keyHex.slice(2), 'hex'), false);
  return toChecksumAddress('0x' + keccak256(full.subarray(1)).subarray(12).toString('hex'));
}
