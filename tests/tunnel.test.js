import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  createLineSplitter,
  buildBroadcastUrls,
  cloudflaredAssetFor,
  extractFileFromTar,
  findReleaseSha256,
  isTunnelConnectedLine,
  parseQuickTunnelUrl,
  readTunnelConfig,
  unpackCloudflared
} from '../scripts/tunnel.js';

/** Builds a minimal ustar archive (enough for extractFileFromTar). */
function makeTar(entries) {
  const blocks = [];
  for (const { name, data, type = '0', prefix = '' } of entries) {
    const header = Buffer.alloc(512, 0);
    header.write(name, 0, 'utf8');
    if (prefix) header.write(prefix, 345, 'utf8');
    header.write('0000755\0', 100, 'ascii');
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 'ascii');
    header.write(type, 156, 'ascii');
    header.write('ustar\0', 257, 'ascii');
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0));
  }
  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

describe('scripts/tunnel.js: Cloudflare Tunnel helper', () => {
  it('picks the official cloudflared build for Windows, macOS and Linux', () => {
    assert.deepEqual(cloudflaredAssetFor('win32', 'x64'), {
      asset: 'cloudflared-windows-amd64.exe',
      binary: 'cloudflared.exe',
      archive: false
    });
    assert.equal(cloudflaredAssetFor('win32', 'arm64').asset, 'cloudflared-windows-amd64.exe');
    assert.equal(cloudflaredAssetFor('darwin', 'arm64').asset, 'cloudflared-darwin-arm64.tgz');
    assert.equal(cloudflaredAssetFor('darwin', 'x64').asset, 'cloudflared-darwin-amd64.tgz');
    assert.equal(cloudflaredAssetFor('darwin', 'x64').archive, true);
    assert.equal(cloudflaredAssetFor('linux', 'x64').asset, 'cloudflared-linux-amd64');
    assert.equal(cloudflaredAssetFor('freebsd', 'x64'), null);
  });

  it('reads the trycloudflare.com address and the connected line from cloudflared logs', () => {
    assert.equal(
      parseQuickTunnelUrl('2026-12-12T10:00:00Z INF |  https://Sunny-Hill-Example.trycloudflare.com    |'),
      'https://sunny-hill-example.trycloudflare.com'
    );
    assert.equal(parseQuickTunnelUrl('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel"'), null);
    assert.equal(parseQuickTunnelUrl('INF Requesting new quick Tunnel on trycloudflare.com...'), null);
    assert.equal(isTunnelConnectedLine('INF Registered tunnel connection connIndex=0 location=ist01'), true);
    assert.equal(isTunnelConnectedLine('INF Starting tunnel'), false);
  });

  it('finds the SHA-256 checksum from the asset digest or the release notes', () => {
    const hash = 'a'.repeat(64);
    assert.equal(
      findReleaseSha256({ assets: [{ name: 'cloudflared-darwin-arm64.tgz', digest: `sha256:${hash}` }] }, 'cloudflared-darwin-arm64.tgz'),
      hash
    );
    const body = `### SHA256 Checksums:\n\`\`\`\ncloudflared-darwin-amd64.tgz: ${'b'.repeat(64)}\ncloudflared-windows-amd64.exe: ${'c'.repeat(64)}\n\`\`\``;
    assert.equal(findReleaseSha256({ assets: [], body }, 'cloudflared-windows-amd64.exe'), 'c'.repeat(64));
    assert.equal(findReleaseSha256({ assets: [], body }, 'cloudflared-linux-amd64'), null);
    assert.equal(findReleaseSha256(null, 'x'), null);
  });

  it('extracts the cloudflared binary from a .tgz tar stream without external tools', () => {
    const binary = Buffer.from('#!fake-cloudflared\n'.repeat(40));
    const tar = makeTar([
      { name: 'README', data: Buffer.from('hello') },
      { name: 'cloudflared', data: binary }
    ]);
    assert.deepEqual(extractFileFromTar(tar, 'cloudflared'), binary);
    assert.equal(extractFileFromTar(tar, 'missing'), null);
  });

  it('builds TikTok LIVE Studio links and reads the tunnel configuration', () => {
    const urls = buildBroadcastUrls('https://abc.trycloudflare.com/');
    assert.equal(urls.studioDark, 'https://abc.trycloudflare.com/?layout=9x16&obs=1');
    assert.equal(urls.studioTransparent, 'https://abc.trycloudflare.com/?layout=9x16&obs=1&bg=transparent');
    assert.equal(urls.phone, 'https://abc.trycloudflare.com/?phone=1');

    const quick = readTunnelConfig([], { PORT: '4000' });
    assert.equal(quick.mode, 'quick');
    assert.equal(quick.originUrl, 'http://127.0.0.1:4000');
    assert.equal(quick.startServer, true);

    const named = readTunnelConfig(['--no-server'], {
      CLOUDFLARE_TUNNEL_TOKEN: 'tok',
      PUBLIC_URL: 'https://oyun.example.com/'
    });
    assert.equal(named.mode, 'named');
    assert.equal(named.publicUrl, 'https://oyun.example.com');
    assert.equal(named.startServer, false);
  });
});

describe('cloudflared output', () => {
  it('finds the tunnel URL even when it arrives split across two chunks', () => {
    const lines = [];
    const push = createLineSplitter((line) => lines.push(line));
    push('2026 INF |  https://ornek-tunel-ab');
    push('c.trycloudflare.com  |\r\n2026 INF Registered tunnel');
    push(' connection\nyarim');
    assert.equal(parseQuickTunnelUrl(lines[0]), 'https://ornek-tunel-abc.trycloudflare.com');
    assert.equal(lines.length, 2);
    push.flush();
    assert.deepEqual(lines.slice(1), ['2026 INF Registered tunnel connection', 'yarim']);
  });
});

describe('cloudflared .tgz (macOS download)', () => {
  it('unpacks the executable from a real gzip-compressed tar, also from a folder', () => {
    const binary = Buffer.from('#!fake-cloudflared-darwin\n'.repeat(100));
    const tgz = zlib.gzipSync(
      makeTar([
        { name: 'cloudflared-2026/', data: Buffer.alloc(0), type: '5' },
        { name: 'LICENSE', data: Buffer.from('Apache-2.0'), prefix: 'cloudflared-2026' },
        { name: 'cloudflared', data: binary, prefix: 'cloudflared-2026' }
      ])
    );
    assert.deepEqual(unpackCloudflared(tgz, true), binary);
  });

  it('passes Windows / Linux executables through and rejects broken archives', () => {
    const exe = Buffer.from('MZ fake windows exe');
    assert.equal(unpackCloudflared(exe, false), exe);
    // A .tgz without a cloudflared file, and bytes that are not gzip at all.
    assert.equal(unpackCloudflared(zlib.gzipSync(makeTar([{ name: 'README', data: Buffer.from('x') }])), true), null);
    assert.throws(() => unpackCloudflared(Buffer.from('not gzip'), true));
  });
});
