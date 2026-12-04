import {localizedError} from './localize-ui.js?v=8e2f3445c139';
const NAMES = ['bootloader_CUBE.bin', 'CUBE_BL.bin', 'CUBEx4_BL.bin'];

// HA authenticates the UF2 signature with its pinned public release key.
// Check the returned variant and transfer checksum again in the browser.
export async function loadSignedRecovery(hass, mode) {
  const name={enabled:'CUBE_RECOVERY.uf2',disabled:'cube_nocredit.uf2'}[mode];
  if(!name)throw localizedError("Unknown original credit mode. Refresh Cube diagnostics.");
  const release=await hass.callWS({type:'local_max_cube/recovery_firmware',credit_checks:mode});
  if(typeof release.tag!=='string'||!/^v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(release.tag)||release.url!=='https://github.com/fensoft/a-culfw/releases/tag/'+encodeURIComponent(release.tag))throw localizedError("Invalid signed release metadata.");
  if(release.name!==name||!Number.isInteger(release.size)||release.size<512||release.size>392704||release.size%512||typeof release.data!=='string'||release.data.length>4*Math.ceil(release.size/3)||!/^[a-f0-9]{64}$/.test(release.sha256))throw localizedError("Invalid signed recovery package.");
  const bytes=Uint8Array.from(atob(release.data),char=>char.charCodeAt(0));
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(bytes.length!==release.size||sha!==release.sha256)throw localizedError("Signed firmware checksum mismatch.");
  return {name,bytes,tag:release.tag};
}

// Home Assistant fetches the official GitHub archive, avoiding release CORS.
export async function loadGithubRelease(hass, application, {includeBootloader=true}={}) {
  if(application&&![...NAMES.slice(1),'cube_nocredit.bin'].includes(application))throw localizedError("Unknown Cube application.");
  const release=await hass.callWS({type:'local_max_cube/firmware'});
  if(typeof release.tag!=='string'||!release.tag||release.url!=='https://github.com/fensoft/a-culfw/releases/tag/'+encodeURIComponent(release.tag))throw localizedError("Invalid GitHub release metadata.");
  if(release.files?.['CUBE_RECOVERY.uf2'])throw localizedError("Recovery uses signed UF2 updates. Use the Maintenance firmware update controls; first installation requires the documented recovery migration.");
  const files=[];
  for(const name of [...(includeBootloader?[NAMES[0]]:[]),...(application?[application]:[])]){
    const entry=release.files?.[name],limit=name===NAMES[0]?16384:524288-16384;
    if(!entry&&name==='cube_nocredit.bin')throw localizedError('No credit firmware is not available in GitHub release {tag}.',{tag:release.tag});
    if(!entry||!Number.isInteger(entry.size)||entry.size<32||entry.size>limit||typeof entry.data!=='string'||entry.data.length>4*Math.ceil(limit/3)||!/^[a-f0-9]{64}$/.test(entry.sha256))throw localizedError('Invalid GitHub firmware: {name}',{name});
    const bytes=Uint8Array.from(atob(entry.data),char=>char.charCodeAt(0));
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(bytes.length!==entry.size||sha!==entry.sha256)throw localizedError('GitHub firmware checksum mismatch: {name}',{name});
    files.push({name,arrayBuffer:async()=>bytes.slice().buffer});
  }
  return {tag:release.tag,url:release.url,files};
}

// GitHub release downloads do not offer the CORS contract needed by a static
// flasher. Pages stages the release's unmodified Cube binaries on the same origin.
export async function loadRelease(application, fetcher = fetch, digest = bytes => crypto.subtle.digest('SHA-256', bytes), {includeBootloader = true,firmwareBase='./firmware/'} = {}) {
  if (application && !NAMES.slice(1).includes(application)) throw localizedError("Unknown Cube application.");
  if (!includeBootloader && !application) throw localizedError("Select a Cube application.");
  if(!['./','./firmware/'].includes(firmwareBase))throw localizedError("Invalid firmware asset location");
  const response = await fetcher(firmwareBase+'release.json', { cache: 'no-store' });
  if (!response.ok) throw localizedError("Release firmware is unavailable. Deploy the Cube web flasher workflow, or select local files.");
  const manifest = await response.json();
  const officialRelease=typeof manifest.url==='string'&&manifest.url.startsWith('https://github.com/fensoft/a-culfw/releases/tag/');
  const localBuild=manifest.kind==='local-build'&&manifest.url==='https://github.com/fensoft/a-culfw';
  if (typeof manifest.tag !== 'string' || !manifest.tag || (!officialRelease&&!localBuild)) {
    throw localizedError("Invalid release metadata.");
  }
  const files = [];
  for (const name of [...(includeBootloader ? [NAMES[0]] : []), ...(application ? [application] : [])]) {
    const entry = manifest.files?.[name];
    const max = name === NAMES[0] ? 16384 : 524288 - 16384;
    if (!entry || !Number.isInteger(entry.size) || entry.size < 32 || entry.size > max || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
      throw localizedError("Release {tag} has no valid {name}.",{tag:manifest.tag,name:name});
    }
    const result = await fetcher(firmwareBase+name, { cache: 'no-store' });
    if (!result.ok) throw localizedError("Could not download {name} from release {tag}.",{name:name,tag:manifest.tag});
    const bytes = new Uint8Array(await result.arrayBuffer());
    if (bytes.length !== entry.size) throw localizedError("{name}: release size mismatch. Reload the page and try again.",{name:name});
    const sha = Array.from(new Uint8Array(await digest(bytes)), b => b.toString(16).padStart(2, '0')).join('');
    if (sha !== entry.sha256) throw localizedError("{name}: release checksum mismatch. Reload the page and try again.",{name:name});
    files.push({ name, arrayBuffer: async () => bytes.slice().buffer });
  }
  return { tag: manifest.tag, url: manifest.url, files };
}
