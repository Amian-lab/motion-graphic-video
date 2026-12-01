#!/usr/bin/env node
// 한 영상을 판형(화면 크기)별로 찍는다 (우리 fork 추가 · 원본 render.mjs·mix.py 는 고치지 않고 그대로 부른다).
// 기본 판형은 video.json 의 width×height 이고, 나머지는 video.json 의 "formats": { "tall": [1080, 1920], "square": [1080, 1080] } 에 적는다.
// 화면 코드는 하나다(src/index.html). 페이지가 화면 크기를 보고 배치를 고른다 (templates/starter-formats, references/formats.md).
//   node scripts/formats.mjs videos/<id>                      → 판형마다 렌더 + 믹스 → renders/video-<판형>.mp4
//   node scripts/formats.mjs videos/<id> --only tall           → 그 판형만
//   node scripts/formats.mjs videos/<id> --snap 1,5.5 [--det]  → 판형마다 검수 시트 → renders/sheet-<판형>.png (렌더는 하지 않는다)
// 방법 · videos/<id>/.fmt/<판형>/ 에 크기만 바꾼 video.json 을 두고 src·assets 를 링크로 건다. 그 폴더를 원본 스크립트에 넘긴다.
// 소리는 기본 판형과 같은 파일·같은 시간표를 쓴다. 다시 만들지 않는다.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dir = resolve(args[0] ?? '');
const flag = n => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : null; };
const only = flag('--only'), snap = flag('--snap'), det = args.includes('--det');
if (!existsSync(resolve(dir, 'video.json'))) { console.error('video.json 이 없다 · 사용: node scripts/formats.mjs videos/<id> [--only 판형] [--snap 시각들 [--det]]'); process.exit(1); }
const cfg = JSON.parse(readFileSync(resolve(dir, 'video.json'), 'utf8'));
const formats = Object.entries(cfg.formats ?? {});
if (!formats.length) { console.error('video.json 에 "formats" 가 없다. 예 · "formats": { "tall": [1080, 1920] }'); process.exit(1); }
const html = readFileSync(resolve(dir, 'src/index.html'), 'utf8');
if (!/data-fmt|dataset\.fmt/.test(html)) console.warn('src/index.html 에 판형 배치(data-fmt)가 없다. 기본 판형의 배치가 그대로 찍혀 잘리거나 빈 곳이 생긴다 (references/formats.md).');

const python = process.platform === 'win32' ? 'python' : 'python3';
const run = (cmd, a) => execFileSync(cmd, a, { stdio: 'inherit' });
let failed = 0;
for (const [name, size] of formats) {
  if (only && only !== name) continue;
  if (!/^[a-z0-9-]+$/.test(name) || !Array.isArray(size) || size.length !== 2 || size.some(n => !Number.isInteger(n) || n < 100 || n % 2)) { console.error(`판형 ${name} · 이름은 영어 소문자·숫자·하이픈, 크기는 [가로, 세로] 짝수 정수로 적는다`); failed++; continue; }
  const [width, height] = size;
  const sub = resolve(dir, '.fmt', name);
  mkdirSync(sub, { recursive: true });
  const { formats: _drop, ...rest } = cfg;
  writeFileSync(resolve(sub, 'video.json'), JSON.stringify({ ...rest, width, height }, null, 2) + '\n');
  for (const d of ['src', 'assets']) {
    const link = resolve(sub, d);
    rmSync(link, { recursive: false, force: true });  // 옛 링크만 지운다 (링크라 원본 폴더는 남는다)
    if (existsSync(resolve(dir, d))) symlinkSync(resolve(dir, d), link, process.platform === 'win32' ? 'junction' : 'dir');
  }
  console.log(`\n== ${name} · ${width}×${height}`);
  try {
    if (snap) {
      run('node', [resolve(HERE, 'render.mjs'), sub, '--snap', snap, ...(det ? ['--det'] : [])]);
      copyFileSync(resolve(sub, 'renders/sheet.png'), resolve(dir, 'renders', `sheet-${name}.png`));
      console.log(`검수 시트 · ${resolve(dir, 'renders', `sheet-${name}.png`)} (원본 크기 PNG 는 ${resolve(sub, 'renders/snaps')})`);
    } else {
      run('node', [resolve(HERE, 'render.mjs'), sub]);
      run(python, [resolve(HERE, 'mix.py'), sub]);
      mkdirSync(resolve(dir, 'renders'), { recursive: true });
      copyFileSync(resolve(sub, 'renders/video.mp4'), resolve(dir, 'renders', `video-${name}.mp4`));
      console.log(`완성 · ${resolve(dir, 'renders', `video-${name}.mp4`)}`);
    }
  } catch (e) { console.error(`판형 ${name} 실패 · ${String(e.message).split('\n')[0]}`); failed++; }
}
process.exit(failed ? 1 : 0);
