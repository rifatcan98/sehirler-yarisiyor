#!/usr/bin/env node
/**
 * Cloudflare Tunnel for TikTok LIVE Studio (Windows + macOS + Linux).
 *
 * TikTok LIVE Studio refuses `http://localhost` links, so this script gives
 * the game a public `https://` address:
 *
 *   1. Finds `cloudflared` (CLOUDFLARED_PATH, .tools/, PATH) or downloads the
 *      official binary from github.com/cloudflare/cloudflared (SHA-256 checked
 *      when GitHub publishes the checksum).
 *   2. Opens a tunnel to http://127.0.0.1:PORT:
 *      - quick tunnel (default, no account): random https://*.trycloudflare.com
 *        address that changes on every start;
 *      - named tunnel (fixed address): CLOUDFLARE_TUNNEL_TOKEN + PUBLIC_URL.
 *   3. Starts the game server with PUBLIC_URL (unless it is already running),
 *      so the streamer panel shows the TikTok LIVE Studio link.
 *   4. Prints the links and stops everything on Ctrl+C.
 *
 * Usage: npm run tunnel [-- --no-server] [-- --verbose]
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');
const SERVER_ENTRY = path.join(ROOT_DIR, 'server', 'index.js');
export const TOOLS_DIR = path.join(ROOT_DIR, '.tools', 'cloudflared');

const RELEASE_API = 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest';
const RELEASE_DOWNLOAD = 'https://github.com/cloudflare/cloudflared/releases/latest/download';
const TUNNEL_START_TIMEOUT_MS = 60_000;
const SERVER_START_TIMEOUT_MS = 20_000;

// ---------------------------------------------------------------------------
// Pure helpers (unit tested in tests/tunnel.test.js)
// ---------------------------------------------------------------------------

/**
 * Official cloudflared release asset for a platform, or null if unsupported.
 * Windows on ARM runs the amd64 build through emulation.
 */
export function cloudflaredAssetFor(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') {
    return {
      asset: arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe',
      binary: 'cloudflared.exe',
      archive: false
    };
  }
  if (platform === 'darwin') {
    return {
      asset: arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz',
      binary: 'cloudflared',
      archive: true
    };
  }
  if (platform === 'linux') {
    const linuxArch = { x64: 'amd64', arm64: 'arm64', arm: 'arm', ia32: '386' }[arch];
    if (!linuxArch) return null;
    return { asset: `cloudflared-linux-${linuxArch}`, binary: 'cloudflared', archive: false };
  }
  return null;
}

/** Extracts the quick-tunnel address from a cloudflared log line. */
export function parseQuickTunnelUrl(line) {
  const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(String(line || ''));
  // api.trycloudflare.com is the endpoint cloudflared calls, not the tunnel.
  if (!match || /^https:\/\/api\./i.test(match[0])) return null;
  return match[0].toLowerCase();
}

/** True once cloudflared reports a live connection to Cloudflare's edge. */
export function isTunnelConnectedLine(line) {
  return /Registered tunnel connection/i.test(String(line || ''));
}

/** SHA-256 of an asset from a GitHub release (asset digest or release notes). */
/**
 * Returns a `(chunk) => void` that calls `onLine` once per complete line.
 * A pipe chunk can end in the middle of a line (the tunnel URL split in
 * two): the tail is kept until the next chunk, or until `flush()`.
 */
export function createLineSplitter(onLine) {
  let rest = '';
  const push = (chunk) => {
    const parts = (rest + String(chunk)).split(/\r?\n/);
    rest = parts.pop();
    for (const line of parts) onLine(line);
  };
  push.flush = () => {
    if (rest) onLine(rest);
    rest = '';
  };
  return push;
}

/**
 * The cloudflared executable from a downloaded release asset: macOS ships a
 * gzip-compressed tar (.tgz), unpacked here in pure Node; Windows and Linux
 * assets are the executable itself. Returns null when the archive holds no
 * `cloudflared` file.
 */
export function unpackCloudflared(downloaded, isArchive) {
  return isArchive ? extractFileFromTar(zlib.gunzipSync(downloaded), 'cloudflared') : downloaded;
}

export function findReleaseSha256(release, assetName) {
  const asset = Array.isArray(release?.assets) ? release.assets.find((a) => a?.name === assetName) : null;
  const digest = typeof asset?.digest === 'string' ? /^sha256:([a-f0-9]{64})$/i.exec(asset.digest) : null;
  if (digest) return digest[1].toLowerCase();
  const escaped = assetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fromBody = new RegExp(`${escaped}\\s*:\\s*([a-f0-9]{64})`, 'i').exec(String(release?.body || ''));
  return fromBody ? fromBody[1].toLowerCase() : null;
}

/** Returns the bytes of the regular file `fileName` (basename) inside a .tar buffer. */
export function extractFileFromTar(tarBuffer, fileName) {
  let offset = 0;
  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const readString = (start, length) => {
      const raw = header.subarray(start, start + length);
      const end = raw.indexOf(0);
      return raw.subarray(0, end === -1 ? raw.length : end).toString('utf8');
    };
    const name = readString(0, 100);
    const prefix = readString(345, 155);
    const size = Number.parseInt(readString(124, 12).trim() || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const dataStart = offset + 512;
    if ((type === '0' || type === '\0') && path.posix.basename(fullName) === fileName) {
      return Buffer.from(tarBuffer.subarray(dataStart, dataStart + size));
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** Links to give TikTok LIVE Studio / OBS for a public base address. */
export function buildBroadcastUrls(baseUrl) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return {
    studioDark: `${base}/?layout=9x16&obs=1`,
    studioTransparent: `${base}/?layout=9x16&obs=1&bg=transparent`,
    studioChroma: `${base}/?layout=9x16&obs=1&bg=chroma`,
    landscape: `${base}/?layout=16x9&obs=1`,
    phone: `${base}/?phone=1`
  };
}

/** Reads `--flag` options and environment variables into a config object. */
export function readTunnelConfig(argv = process.argv.slice(2), env = process.env) {
  const port = Number.parseInt(env.PORT || '3000', 10) || 3000;
  const token = (env.CLOUDFLARE_TUNNEL_TOKEN || env.TUNNEL_TOKEN || '').trim();
  const publicUrl = (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  return {
    port,
    originUrl: `http://127.0.0.1:${port}`,
    mode: token ? 'named' : 'quick',
    token,
    publicUrl,
    startServer: !argv.includes('--no-server'),
    verbose: argv.includes('--verbose') || argv.includes('-v'),
    help: argv.includes('--help') || argv.includes('-h'),
    cloudflaredPath: (env.CLOUDFLARED_PATH || '').trim()
  };
}

// ---------------------------------------------------------------------------
// cloudflared lookup & download
// ---------------------------------------------------------------------------

function canRun(command) {
  try {
    const result = spawnSync(command, ['--version'], { stdio: 'ignore', timeout: 15_000, windowsHide: true });
    return result.status === 0;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 120_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadCloudflared(target) {
  const release = await fetchWithTimeout(
    RELEASE_API,
    { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'sehirler-yarisiyor-tunnel' } },
    15_000
  )
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);

  const asset = release?.assets?.find((a) => a?.name === target.asset);
  const url = asset?.browser_download_url || `${RELEASE_DOWNLOAD}/${target.asset}`;
  const expectedSha = release ? findReleaseSha256(release, target.asset) : null;

  log(`⬇️  cloudflared indiriliyor (${release?.tag_name || 'son sürüm'}, ${target.asset})...`);
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'sehirler-yarisiyor-tunnel' } });
  if (!res.ok) throw new Error(`İndirme başarısız (HTTP ${res.status}): ${url}`);
  const downloaded = Buffer.from(await res.arrayBuffer());

  const actualSha = crypto.createHash('sha256').update(downloaded).digest('hex');
  if (expectedSha && expectedSha !== actualSha) {
    throw new Error('İndirilen cloudflared dosyasının SHA-256 özeti tutmuyor; dosya kullanılmadı.');
  }
  if (!expectedSha) {
    log('⚠️  GitHub sağlama özeti alınamadı; dosya yalnızca HTTPS ile doğrulandı.');
  }

  const binary = unpackCloudflared(downloaded, target.archive);
  if (!binary || binary.length === 0) throw new Error('cloudflared arşivden çıkarılamadı.');

  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  const finalPath = path.join(TOOLS_DIR, target.binary);
  const tempPath = `${finalPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, binary, { mode: 0o755 });
  fs.renameSync(tempPath, finalPath);
  if (process.platform !== 'win32') fs.chmodSync(finalPath, 0o755);
  log(`✅ cloudflared kuruldu: ${path.relative(ROOT_DIR, finalPath)}`);
  return finalPath;
}

export async function resolveCloudflared(config) {
  if (config.cloudflaredPath) {
    if (canRun(config.cloudflaredPath)) return config.cloudflaredPath;
    throw new Error(`CLOUDFLARED_PATH çalıştırılamadı: ${config.cloudflaredPath}`);
  }

  const target = cloudflaredAssetFor();
  if (target) {
    const local = path.join(TOOLS_DIR, target.binary);
    if (fs.existsSync(local) && canRun(local)) return local;
  }

  // Installed with winget / Homebrew / apt.
  if (canRun('cloudflared')) return 'cloudflared';

  if (!target) {
    throw new Error(
      `Bu sistem (${process.platform}/${process.arch}) için otomatik indirme yok. cloudflared kurup CLOUDFLARED_PATH ile belirtin.`
    );
  }
  return downloadCloudflared(target);
}

// ---------------------------------------------------------------------------
// Processes
// ---------------------------------------------------------------------------

function log(message = '') {
  console.log(`  ${message}`);
}

async function isServerUp(port) {
  try {
    const res = await fetchWithTimeout(`http://127.0.0.1:${port}/api/health`, {}, 1500);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function waitFor(check, timeoutMs, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return null;
}

function startTunnel(binary, config) {
  const args = ['tunnel', '--no-autoupdate'];
  const env = { ...process.env };
  if (config.mode === 'named') {
    // The token goes through the environment, never the command line
    // (other programs can read process command lines).
    env.TUNNEL_TOKEN = config.token;
    args.push('run');
  } else {
    args.push('--url', config.originUrl);
  }

  const child = spawn(binary, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const recentLines = [];

  const ready = new Promise((resolve, reject) => {
    let url = config.mode === 'named' ? config.publicUrl : null;
    let connected = false;
    const timer = setTimeout(() => {
      reject(new Error('Cloudflare tüneli 60 saniyede açılamadı.'));
    }, TUNNEL_START_TIMEOUT_MS);

    const onLine = (line) => {
      if (!line.trim()) return;
      recentLines.push(line);
      if (recentLines.length > 40) recentLines.shift();
      if (config.verbose) console.log(`  [cloudflared] ${line}`);
      url = url || parseQuickTunnelUrl(line);
      connected = connected || isTunnelConnectedLine(line);
      if (url && connected) {
        clearTimeout(timer);
        resolve(url);
      }
    };
    // One splitter per pipe: stdout and stderr chunks must not be joined.
    child.stdout.on('data', createLineSplitter(onLine));
    child.stderr.on('data', createLineSplitter(onLine));
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`cloudflared kapandı (çıkış kodu ${code}).`));
    });
  });

  return { child, ready, recentLines };
}

function startServer(config, publicUrl) {
  return spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: String(config.port), PUBLIC_URL: publicUrl },
    stdio: 'inherit',
    windowsHide: true
  });
}

function printHelp() {
  console.log(`
  Şehirler Yarışıyor — TikTok LIVE Studio için Cloudflare tüneli

  Kullanım:
    npm run tunnel                  Tüneli ve oyun sunucusunu birlikte başlatır
    npm run tunnel -- --no-server   Yalnızca tünel (sunucu başka pencerede açık)
    npm run tunnel -- --verbose     cloudflared çıktısını da gösterir

  Ortam değişkenleri:
    PORT                     Oyun portu (varsayılan 3000)
    CLOUDFLARE_TUNNEL_TOKEN  Sabit adresli (named) tünelin token'ı
    PUBLIC_URL               Named tünelin adresi, ör. https://oyun.alanadiniz.com
    CLOUDFLARED_PATH         Elle kurulmuş cloudflared dosyasının yolu
`);
}

function printLinks(publicUrl, config) {
  const urls = buildBroadcastUrls(publicUrl);
  console.log('');
  log('════════════════════════════════════════════════════════════════════');
  log('🌐 TikTok LIVE Studio linkiniz hazır (bunu "Link" kaynağına yapıştırın):');
  log('');
  log(`   ${urls.studioDark}`);
  log('');
  log('   Diğer seçenekler:');
  log(`   • Şeffaf arka plan : ${urls.studioTransparent}`);
  log(`   • Yeşil perde      : ${urls.studioChroma}`);
  log(`   • Yatay 16:9       : ${urls.landscape}`);
  log('');
  log(`📱 Telefondan yayın (ekran paylaşımı): ${urls.phone}`);
  log('');
  log(`🎛️  Yayıncı paneli (yalnızca bu bilgisayar): http://localhost:${config.port}`);
  log(`🧪 Admin / Test paneli:                     http://localhost:${config.port}/admin`);
  if (config.mode === 'quick') {
    log('');
    log('ℹ️  Bu link tünel her açıldığında DEĞİŞİR. Sabit link için README → "Sabit Link".');
  }
  log('🔒 Tünel linkinden oyun yalnızca izlenebilir; kontrol bu bilgisayardan yapılır.');
  log('⏹️  Kapatmak için bu pencerede Ctrl + C');
  log('════════════════════════════════════════════════════════════════════');
  console.log('');
}

async function verifyPublicUrl(publicUrl) {
  // A new trycloudflare.com name can take a few seconds to resolve.
  return waitFor(
    async () => {
      try {
        const res = await fetchWithTimeout(`${publicUrl}/api/health`, {}, 5000);
        return res.ok;
      } catch {
        return false;
      }
    },
    30_000,
    2000
  );
}

async function main() {
  const config = readTunnelConfig();
  if (config.help) {
    printHelp();
    return;
  }
  if (config.mode === 'named' && !/^https?:\/\//.test(config.publicUrl)) {
    throw new Error('Named tünel için PUBLIC_URL gerekli (ör. https://oyun.alanadiniz.com).');
  }

  if (config.startServer && !fs.existsSync(path.join(ROOT_DIR, 'node_modules', 'express'))) {
    throw new Error('Bağımlılıklar kurulu değil. Önce bu klasörde "npm install" çalıştırın.');
  }

  console.log('');
  log('🏙️  Şehirler Yarışıyor — TikTok LIVE Studio tüneli başlatılıyor...');

  const running = await isServerUp(config.port);
  if (!config.startServer && !running) {
    log(`⚠️  ${config.port} portunda oyun sunucusu bulunamadı; tünel açılıyor ama sunucuyu ayrıca başlatın (npm start).`);
  }

  const binary = await resolveCloudflared(config);
  const tunnel = startTunnel(binary, config);
  const children = [tunnel.child];
  let serverChild = null;
  let stopping = false;

  const isAlive = (child) => child.exitCode === null && child.signalCode === null;
  // The game server saves its state on SIGINT; Windows can only hard-kill a
  // child, but there Ctrl+C already reaches every process in the console.
  const askToStop = (child) => {
    if (!isAlive(child)) return;
    child.kill(child === serverChild && process.platform !== 'win32' ? 'SIGINT' : 'SIGTERM');
  };
  const stopAll = (exitCode = 0, { fromCtrlC = false } = {}) => {
    if (stopping) return;
    stopping = true;
    const finish = () => process.exit(exitCode);
    const alive = children.filter(isAlive);
    if (alive.length === 0) return finish();
    Promise.all(alive.map((child) => new Promise((resolve) => child.once('exit', resolve)))).then(finish);
    // Ctrl+C in a terminal is delivered to the children too: give them a moment first.
    setTimeout(() => children.forEach(askToStop), fromCtrlC ? 1500 : 0).unref();
    setTimeout(() => {
      for (const child of children) if (isAlive(child)) child.kill('SIGKILL');
      finish();
    }, 6000).unref();
  };
  process.on('SIGINT', () => stopAll(0, { fromCtrlC: true }));
  process.on('SIGTERM', () => stopAll(0));

  let publicUrl;
  try {
    publicUrl = await tunnel.ready;
  } catch (err) {
    console.error('');
    log(`❌ ${err.message}`);
    if (tunnel.recentLines.length) {
      log('Son cloudflared mesajları:');
      for (const line of tunnel.recentLines.slice(-12)) log(`   ${line}`);
    }
    log('İpuçları: internet bağlantısını ve güvenlik duvarını kontrol edin; şirket/okul ağında');
    log('Cloudflare engelli olabilir. ~/.cloudflared/config.yml varsa geçici olarak taşıyın.');
    stopAll(1);
    return;
  }

  tunnel.child.on('exit', (code) => {
    if (stopping) return;
    log(`❌ cloudflared beklenmedik şekilde kapandı (kod ${code}). TikTok Studio linki artık çalışmaz.`);
    stopAll(1);
  });

  if (config.startServer && !running) {
    serverChild = startServer(config, publicUrl);
    children.push(serverChild);
    serverChild.on('exit', (code) => {
      if (stopping) return;
      log(`Oyun sunucusu kapandı (kod ${code}); tünel de kapatılıyor.`);
      stopAll(code || 0);
    });
    const up = await waitFor(() => isServerUp(config.port), SERVER_START_TIMEOUT_MS);
    if (!up) {
      log('❌ Oyun sunucusu başlatılamadı.');
      stopAll(1);
      return;
    }
  } else if (running) {
    log(`ℹ️  Oyun sunucusu zaten açık (port ${config.port}); yalnızca tünel eklendi.`);
    if (running.publicUrl !== publicUrl) {
      log('   Yayıncı panelinde TikTok Studio linkini görmek için sunucuyu kapatıp npm run tunnel ile açın.');
    }
  }

  printLinks(publicUrl, config);

  const verified = await verifyPublicUrl(publicUrl);
  if (stopping) return;
  log(
    verified
      ? '✅ Link internetten doğrulandı; TikTok LIVE Studio\'da kullanabilirsiniz.'
      : '⚠️  Link henüz doğrulanamadı (DNS birkaç dakika sürebilir). Tarayıcıda açıp kontrol edin.'
  );
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMainModule) {
  main().catch((err) => {
    console.error('');
    console.error(`  ❌ ${err?.message || err}`);
    process.exit(1);
  });
}
