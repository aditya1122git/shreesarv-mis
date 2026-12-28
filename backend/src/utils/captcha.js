import crypto from 'node:crypto';
import { sessionCookie } from './session.js';
import { Captcha } from '../models/index.js';
import { config } from '../config/index.js';
import { fail } from './helpers.js';
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// Render outlines so the code is not exposed as selectable SVG text.
const glyphs = {
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01111/10000/10000/10000/10000/10000/01111',
  D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01111/10000/10000/10111/10001/10001/01111',
  H: '10001/10001/10001/11111/10001/10001/10001',
  J: '00111/00010/00010/00010/10010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/11001/11001/10101/10011/10011/10001',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/11011/10001',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  2: '01110/10001/00001/00010/00100/01000/11111',
  3: '11110/00001/00001/01110/00001/00001/11110',
  4: '00010/00110/01010/10010/11111/00010/00010',
  5: '11111/10000/10000/11110/00001/00001/11110',
  6: '01110/10000/10000/11110/10001/10001/01110',
  7: '11111/00001/00010/00100/01000/01000/01000',
  8: '01110/10001/10001/01110/10001/10001/01110',
  9: '01110/10001/10001/01111/00001/00001/01110'
};
function drawGlyph(char, index) {
  let path = '';
  for (const [y, row] of glyphs[char].split('/').entries()) for (const [x, pixel] of [...row].entries()) if (pixel === '1') path += `M${x * 5} ${y * 6}h5v6h-5z`;
  return `<g transform="translate(${23 + index * 46} ${19 + crypto.randomInt(-3, 4)}) rotate(${crypto.randomInt(-12, 13)} 12 21)"><path d="${path}" fill="${index % 2 ? '#0756c8' : '#071b3b'}"/></g>`;
}
const cookieOptions = req => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: Boolean(req.secure),
  path: '/api/auth'
});
const digest = (id, answer) => crypto.createHmac('sha256', config.secret).update(`${id}:${answer.trim()}`).digest('hex');
export async function issueCaptcha(req, res) {
  const previous = req.cookies[sessionCookie(req, 'mis_captcha')];
  if (typeof previous === 'string' && /^[a-f0-9]{48}$/.test(previous)) await Captcha.deleteOne({
    _id: previous
  });
  const id = crypto.randomBytes(24).toString('hex');
  const answer = Array.from({
    length: 5
  }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await Captcha.create({
    _id: id,
    answerHash: digest(id, answer),
    expiresAt
  });
  const lines = Array.from({ length: 7 }, () => `<path d="M${crypto.randomInt(260)} ${crypto.randomInt(80)} Q${crypto.randomInt(260)} ${crypto.randomInt(80)} ${crypto.randomInt(260)} ${crypto.randomInt(80)}" fill="none" stroke="${crypto.randomInt(2) ? '#bdd5f3' : '#f6cda1'}" stroke-width="1.5"/>`).join('');
  const letters = [...answer].map(drawGlyph).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="80" viewBox="0 0 260 80"><rect width="260" height="80" rx="10" fill="#edf6ff"/>${letters}${lines}</svg>`;
  res.cookie(sessionCookie(req, 'mis_captcha'), id, {
    ...cookieOptions(req),
    maxAge: 5 * 60 * 1000
  });
  res.json({
    id,
    image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    expiresIn: 300
  });
}
export async function verifyCaptcha(req, res, id, answer) {
  const cookieId = req.cookies[sessionCookie(req, 'mis_captcha')];
  res.clearCookie(sessionCookie(req, 'mis_captcha'), cookieOptions(req));
  // Atomic consumption works across API processes and prevents answer retries/replay.
  const challenge = typeof cookieId === 'string' ? await Captcha.findOneAndDelete({
    _id: cookieId
  }).select('+answerHash') : null;
  if (!challenge || id !== cookieId || challenge.expiresAt.getTime() <= Date.now()) throw fail(400, 'CAPTCHA expired or missing. Please try the new code.');
  const expected = Buffer.from(challenge.answerHash, 'hex'),
    actual = Buffer.from(digest(id, answer), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) throw fail(400, 'CAPTCHA is incorrect. Please enter the new code.');
}
