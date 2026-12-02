import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import { loadRelease, loadGithubRelease, loadSignedRecovery } from './release.js';

test('signed USB download preserves the reported mode and rejects substituted files or corrupt bytes',async()=>{
 const bytes=new Uint8Array(512).fill(85),sha256=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const metadata={tag:'v12.0.1',url:'https://github.com/fensoft/a-culfw/releases/tag/v12.0.1',name:'cube_nocredit.uf2',size:512,sha256,data:Buffer.from(bytes).toString('base64')};
 const requests=[],hass={callWS:async message=>{requests.push(message);return metadata;}};
 const result=await loadSignedRecovery(hass,'disabled');
 assert.deepEqual(requests,[{type:'local_max_cube/recovery_firmware',credit_checks:'disabled'}]);
 assert.equal(result.name,'cube_nocredit.uf2');assert.deepEqual(result.bytes,bytes);
 await assert.rejects(loadSignedRecovery(hass,'unknown'),/credit mode/);
 metadata.name='CUBE_RECOVERY.uf2';await assert.rejects(loadSignedRecovery(hass,'disabled'),/package/);
 metadata.name='cube_nocredit.uf2';metadata.sha256='0'.repeat(64);await assert.rejects(loadSignedRecovery(hass,'disabled'),/checksum/);
});

test('legacy raw firmware loader blocks recovery v4 archives with migration instructions',async()=>{
 await assert.rejects(loadGithubRelease({callWS:async()=>({tag:'v12.0.1',url:'https://github.com/fensoft/a-culfw/releases/tag/v12.0.1',files:{'CUBE_RECOVERY.uf2':{}}})},'CUBE_BL.bin'),/Recovery uses signed UF2 updates/);
});

test('HA GitHub loader accepts verified images and rejects corruption or foreign sources',async()=>{
 const bytes=new Uint8Array(64).fill(85),sha256=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const release={tag:'v11',url:'https://github.com/fensoft/a-culfw/releases/tag/v11',files:{}};
 for(const name of ['bootloader_CUBE.bin','CUBE_BL.bin'])release.files[name]={size:bytes.length,sha256,data:Buffer.from(bytes).toString('base64')};
 const hass={callWS:async message=>{assert.equal(message.type,'local_max_cube/firmware');return release;}};
 assert.equal((await loadGithubRelease(hass,'CUBE_BL.bin')).files.length,2);
 release.files['CUBE_BL.bin'].sha256='0'.repeat(64);
 await assert.rejects(loadGithubRelease(hass,'CUBE_BL.bin'),/checksum mismatch/);
 release.url='https://example.com/firmware';
 await assert.rejects(loadGithubRelease(hass,'CUBE_BL.bin'),/metadata/);
});

test('No credit selects only the explicit GitHub no-credit image, never silently substitutes Normal',async()=>{
 const bytes=new Uint8Array(64).fill(17),sha256=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const release={tag:'v12',url:'https://github.com/fensoft/a-culfw/releases/tag/v12',files:{}};
 const hass={callWS:async()=>release};
 await assert.rejects(loadGithubRelease(hass,'cube_nocredit.bin',{includeBootloader:false}),/No credit.*not available/);
 release.files['cube_nocredit.bin']={size:bytes.length,sha256,data:Buffer.from(bytes).toString('base64')};
 const result=await loadGithubRelease(hass,'cube_nocredit.bin',{includeBootloader:false});
 assert.deepEqual(result.files.map(file=>file.name),['cube_nocredit.bin']);
});

const digest = data => webcrypto.subtle.digest('SHA-256', data);
async function fixture() {
  const bytes = new Uint8Array(64).fill(0x55);
  bytes.set([0x78, 0, 0x9f, 0xe5]);
  const sha256 = Array.from(new Uint8Array(await digest(bytes)), b => b.toString(16).padStart(2, '0')).join('');
  const manifest = { tag: 'v1.2.3', url: 'https://github.com/fensoft/a-culfw/releases/tag/v1.2.3', files: {} };
  for (const name of ['bootloader_CUBE.bin', 'CUBE_BL.bin', 'CUBEx4_BL.bin']) manifest.files[name] = { size: bytes.length, sha256 };
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push(url); assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => manifest, arrayBuffer: async () => bytes.slice().buffer };
  };
  return { bytes, manifest, calls, fetcher };
}
test('loads bootloader and chosen application from the same release with verified bytes', async () => {
  const { bytes, calls, fetcher } = await fixture();
  const release = await loadRelease('CUBEx4_BL.bin', fetcher, digest);
  assert.equal(release.tag, 'v1.2.3');
  assert.deepEqual(calls, ['./firmware/release.json', './firmware/bootloader_CUBE.bin', './firmware/CUBEx4_BL.bin']);
  assert.deepEqual(new Uint8Array(await release.files[1].arrayBuffer()), bytes);
  const copy = new Uint8Array(await release.files[1].arrayBuffer()); copy[0] = 0;
  assert.equal(new Uint8Array(await release.files[1].arrayBuffer())[0], 0x78);
});
test('bootloader-only selection downloads no application', async () => {
  const { calls, fetcher } = await fixture();
  const release = await loadRelease('', fetcher, digest);
  assert.equal(release.files.length, 1); assert.equal(calls.length, 2);
});
test('unavailable deployment and failed binary download return actionable errors', async () => {
  await assert.rejects(loadRelease('', async () => ({ ok: false }), digest), /Deploy.*or select local files/);
  const { fetcher } = await fixture();
  await assert.rejects(loadRelease('', async (url, options) => url.endsWith('.bin') ? { ok: false } : fetcher(url, options), digest), /Could not download/);
});
test('corrupt bytes, size mismatch and missing files cannot be selected for flashing', async () => {
  for (const failure of ['checksum', 'size', 'missing']) {
    const { manifest, fetcher } = await fixture();
    if (failure === 'checksum') manifest.files['CUBE_BL.bin'].sha256 = '0'.repeat(64);
    if (failure === 'size') manifest.files['CUBE_BL.bin'].size++;
    if (failure === 'missing') delete manifest.files['CUBE_BL.bin'];
    await assert.rejects(loadRelease('CUBE_BL.bin', fetcher, digest), /mismatch|no valid/);
  }
});
test('invalid metadata and unknown variants never fetch arbitrary asset URLs', async () => {
  const { manifest, calls, fetcher } = await fixture();
  await assert.rejects(loadRelease('../other.bin', fetcher, digest), /Unknown/); assert.equal(calls.length, 0);
  manifest.url = 'https://evil.example/';
  await assert.rejects(loadRelease('', fetcher, digest), /Invalid release metadata/); assert.equal(calls.length, 1);
});

 test('application-only update never requires or downloads a bootloader',async()=>{const {manifest,calls,fetcher}=await fixture();delete manifest.files.bootloader_CUBE;delete manifest.files['bootloader_CUBE.bin'];const r=await loadRelease('CUBE_BL.bin',fetcher,digest,{includeBootloader:false});assert.equal(r.files.length,1);assert.deepEqual(calls,['./firmware/release.json','./firmware/CUBE_BL.bin']);await assert.rejects(loadRelease('',fetcher,digest,{includeBootloader:false}),/application/);});

test('flat HACS release assets use only their allowlisted same-origin base',async()=>{const {calls,fetcher}=await fixture();await loadRelease('CUBE_BL.bin',fetcher,digest,{includeBootloader:false,firmwareBase:'./'});assert.deepEqual(calls,['./release.json','./CUBE_BL.bin']);await assert.rejects(loadRelease('CUBE_BL.bin',fetcher,digest,{firmwareBase:'https://example.com/'}),/asset location/);});
