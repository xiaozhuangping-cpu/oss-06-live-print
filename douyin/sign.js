// 推送签名校验（抖音开放平台 · 直播玩法 · 数据开放说明）
// 1. 取除 x-signature、content-type 外的 x-* 请求头，按 key 字典序升序，拼成 key=value&key=value
// 2. 直接拼上原始 body 字符串，再直接拼上密钥（都没有分隔符），UTF-8
// 3. MD5（16 字节）后标准 Base64
import { createHash, timingSafeEqual } from 'node:crypto';

const SIGNED_HEADERS = ['x-msg-type', 'x-nonce-str', 'x-roomid', 'x-timestamp'];

export function signPush(headers, rawBody, secret) {
  const h = lowerKeys(headers);
  const pairs = SIGNED_HEADERS.filter((k) => h[k] != null)
    .sort()
    .map((k) => `${k}=${h[k]}`)
    .join('&');
  return createHash('md5').update(pairs + rawBody + secret, 'utf8').digest('base64');
}

export function verifyPush(headers, rawBody, secret) {
  const got = lowerKeys(headers)['x-signature'];
  if (!got || !secret) return false;
  const want = signPush(headers, rawBody, secret);
  const a = Buffer.from(String(got)), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

function lowerKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) out[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  return out;
}
