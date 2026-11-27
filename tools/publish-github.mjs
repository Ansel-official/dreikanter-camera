#!/usr/bin/env node
/**
 * Publish Dreikanter Camera 1.0.0 to GitHub.
 *
 *   node tools/publish-github.mjs --dry
 *   node tools/publish-github.mjs
 *
 * The token is read from GITHUB_TOKEN, or from %TEMP%\dc-gh-token.txt.
 * It is never printed and is deleted from disk immediately after reading.
 * Git pushes use SSH (the user's GitHub key), not the token.
 */
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const OWNER = 'Ansel-official';
const REPO = 'dreikanter-camera';
const TAG = 'v1.0.0';
const RELEASE_NAME = 'Dreikanter Camera 1.0.0';
const TOKEN_FILE = join(tmpdir(), 'dc-gh-token.txt');
const ZIP = 'dist/Dreikanter-Camera-1.0.0-win-x64.zip';
const APK = 'dist/android/Dreikanter-Camera-1.0.0-android.apk';
const SUMS = 'dist/CHECKSUMS.txt';
const API = 'https://api.github.com';
const UPLOAD = 'https://uploads.github.com';
const dry = process.argv.includes('--dry');

function readToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  if (!existsSync(TOKEN_FILE)) {
    throw new Error(`缺少 token。把 classic PAT 写入 ${TOKEN_FILE} 后重试。`);
  }
  const token = readFileSync(TOKEN_FILE, 'utf8').trim();
  try { unlinkSync(TOKEN_FILE); } catch {}
  return token;
}

const token = dry ? '' : readToken();

const headers = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'Dreikanter-Camera-Publisher',
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { res, data, text };
}

function git(args, opts = {}) {
  const r = spawnSync('git', args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20',
    },
    ...opts,
  });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed:\n${(r.stderr || r.stdout || '').trim()}`);
  }
  return (r.stdout || '').trim();
}

function releaseBody() {
  return `Dreikanter Camera 1.0.0 —— 本地优先的摄影显影台。

## 下载

- **Windows 10/11（便携 EXE）**：\`Dreikanter-Camera-1.0.0-win-x64.zip\` — 解压后双击 \`Dreikanter Camera.exe\`。
- **Android 7.0+（APK）**：\`Dreikanter-Camera-1.0.0-android.apk\` — 侧载安装；调试签名，未做真机安装验证。
- 所有文件的 SHA256 见 \`CHECKSUMS.txt\`。

## 亮点

- WebGL2 实时显影：光线、白平衡、8 区 HSL、清晰度、颗粒、光晕、暗角、镜头畸变。
- Dreikanter 三面相机（Feld / See / Nacht）与完整可调的三面色面、切分、边棱、折射、褪色。
- 5 个自制 3D LUT、LUT 导入、33³ 当前外观烘焙；7 个内置外观与自定义 JSON。
- 插件 API v1：GLSL 效果 + 命令，内置半调、灰尘、相纸边框。
- 相机、裁切、直方图、EXIF、撤销/重做、命令面板、IndexedDB 本机图库、PWA。
- 无账号、无上传、无生成式模型、无遥测。MIT License。

## 已知边界

- 不支持 RAW/DNG。
- APK 当前使用调试签名，适合本地测试与自用；上架需要更换签名。
- Android 相机能力受 WebView 与硬件限制。
- 本仓库的 Windows 包已在 Windows 10 19045 上启动并载入示例；当前没有 Android 真机/模拟器可做安装验证。

完整说明：[README](https://github.com/${OWNER}/${REPO}#readme) · 插件 API：[docs/PLUGINS.md](https://github.com/${OWNER}/${REPO}/blob/main/docs/PLUGINS.md)`;
}

async function ensureRepo() {
  const existing = await api(`/repos/${OWNER}/${REPO}`);
  if (existing.res.ok) {
    console.log(`repo exists: ${existing.data.full_name}`);
    if (existing.data.size > 0) {
      throw new Error(`仓库 ${OWNER}/${REPO} 已存在且有内容；为避免覆盖，请先确认是否应使用新名字。`);
    }
    return existing.data;
  }
  if (existing.res.status !== 404) {
    throw new Error(`查询仓库失败：HTTP ${existing.res.status} ${existing.text.slice(0, 200)}`);
  }
  console.log(`creating repo ${OWNER}/${REPO}…`);
  const created = await api('/user/repos', {
    method: 'POST',
    body: JSON.stringify({
      name: REPO,
      description: 'Dreikanter Camera — a quiet, local-first photography darkroom. WebGL2, 3D LUT, tri-facet camera, plugins, EXE/APK/PWA. MIT.',
      homepage: `https://github.com/${OWNER}/${REPO}`,
      private: false,
      has_issues: true,
      has_projects: false,
      has_wiki: false,
      auto_init: false,
    }),
  });
  if (!created.res.ok) throw new Error(`创建仓库失败：HTTP ${created.res.status} ${created.text.slice(0, 300)}`);
  return created.data;
}

async function ensureMetadata() {
  await api(`/repos/${OWNER}/${REPO}`, {
    method: 'PATCH',
    body: JSON.stringify({
      description: 'Dreikanter Camera — a quiet, local-first photography darkroom. WebGL2, 3D LUT, tri-facet camera, plugins, EXE/APK/PWA. MIT.',
      homepage: `https://github.com/${OWNER}/${REPO}`,
    }),
  });
  const topics = await fetch(`${API}/repos/${OWNER}/${REPO}/topics`, {
    method: 'PUT',
    headers: {
      ...headers,
      Accept: 'application/vnd.github.mercy-preview+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      names: ['photography', 'photo-editor', 'lut', 'webgl', 'android', 'windows', 'pwa', 'plugin-system', 'open-source', 'camera'],
    }),
  });
  if (!topics.ok) console.warn(`topics: HTTP ${topics.status}`);
}

async function pushSource() {
  const remotes = git(['remote']).split(/\s+/).filter(Boolean);
  if (!remotes.includes('origin')) {
    git(['remote', 'add', 'origin', `git@github.com:${OWNER}/${REPO}.git`]);
  }
  const remote = git(['remote', 'get-url', 'origin']);
  if (!remote.includes(`${OWNER}/${REPO}`)) {
    throw new Error(`origin 指向了 ${remote}，不是本次发布目标。`);
  }
  git(['push', '-u', 'origin', 'main']);
  git(['push', 'origin', TAG]);
}

async function ensureRelease() {
  let rel = await api(`/repos/${OWNER}/${REPO}/releases/tags/${TAG}`);
  if (rel.res.status === 404) {
    rel = await api(`/repos/${OWNER}/${REPO}/releases`, {
      method: 'POST',
      body: JSON.stringify({
        tag_name: TAG,
        name: RELEASE_NAME,
        body: releaseBody(),
        draft: false,
        prerelease: false,
      }),
    });
  }
  if (!rel.res.ok) {
    throw new Error(`创建 Release 失败：HTTP ${rel.res.status} ${rel.text.slice(0, 300)}`);
  }
  return rel.data;
}

async function upload(release, file) {
  const name = file.split(/[\\/]/).pop();
  const assets = await api(`/repos/${OWNER}/${REPO}/releases/${release.id}/assets`);
  if (assets.res.ok && assets.data.some((a) => a.name === name)) {
    console.log(`asset already present: ${name}`);
    return;
  }
  const body = readFileSync(file);
  const url = `${UPLOAD}/repos/${OWNER}/${REPO}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.length),
    },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`上传 ${name} 失败：HTTP ${res.status} ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  console.log(`uploaded: ${name} → ${data.browser_download_url}`);
}

try {
  if (dry) {
    console.log('DRY — would create/publish:');
    console.log(`  repo: ${OWNER}/${REPO}`);
    console.log(`  tag: ${TAG}`);
    console.log(`  assets: ${ZIP}, ${APK}, ${SUMS}`);
    console.log(`  token file (if live): ${TOKEN_FILE}`);
    process.exit(0);
  }
  if (!token) throw new Error('缺少 GitHub token。');
  const me = await api('/user');
  if (!me.res.ok) throw new Error(`token 无效：HTTP ${me.res.status}`);
  const scopes = me.res.headers.get('x-oauth-scopes') || '';
  console.log(`authenticated: ${me.data.login}`);
  if (!/public_repo|repo/.test(scopes)) {
    console.warn(`token scopes: ${scopes || '(none)'} — 创建公开仓库需要 classic PAT 的 public_repo/repo 权限。`);
  }
  await ensureRepo();
  await ensureMetadata();
  pushSource();
  const release = await ensureRelease();
  for (const file of [ZIP, APK, SUMS]) {
    if (!existsSync(file)) throw new Error(`缺少发布产物：${file}`);
    await upload(release, file);
  }
  const result = {
    repo: `https://github.com/${OWNER}/${REPO}`,
    release: `https://github.com/${OWNER}/${REPO}/releases/tag/${TAG}`,
    assets: [`${ZIP}`, `${APK}`, `${SUMS}`],
    publishedAt: new Date().toISOString(),
  };
  writeFileSync('dist/publish-result.json', JSON.stringify(result, null, 2));
  console.log(`\nDONE\n  repo: ${result.repo}\n  release: ${result.release}`);
} catch (err) {
  console.error(`\nPUBLISH FAILED: ${err.message}`);
  if (existsSync(TOKEN_FILE)) console.error(`token file left for retry: ${TOKEN_FILE}`);
  process.exitCode = 1;
}
