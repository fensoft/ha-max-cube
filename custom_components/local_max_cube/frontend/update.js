import {localizedError} from './localize-ui.js?v=59a8d670dae9';
import {readMqtt} from './mqtt.js?v=59a8d670dae9';
import {validateImage} from './samba.js?v=59a8d670dae9';
const MAC=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
async function matchingLine(io,match){
  const deadline=Date.now()+10000;let line='';
  while(Date.now()<deadline){const [byte]=await io.read(1);if(byte===10||byte===13){if(match.test(line))return line;line='';}else if(line.length<256)line+=String.fromCharCode(byte);else throw localizedError("Unexpected serial response");}
  throw localizedError("Cube identification timed out");
}
export async function probeUpdateCube(io){
  await readMqtt(io);
  await io.send('V\n');const version=await matchingLine(io,/^V .* CUBe(?: |$)/);
  await io.send('Rim\n');const mac=await matchingLine(io,MAC);
  return {mac,version};
}
export async function enterUpdateBootloader(io,reviewedMac,expectedMac,stillAllowed=()=>true){
  if(!MAC.test(reviewedMac)||!MAC.test(expectedMac)||reviewedMac!==expectedMac)throw localizedError("Cube identity mismatch");
  const fresh=await probeUpdateCube(io);
  if(fresh.mac!==reviewedMac)throw localizedError("Cube identity changed");
  if(!stillAllowed())throw localizedError("Update stopped before bootloader entry");
  await io.send('B01\n');
  return {bootloaderRequested:true}; // Not a flash-success acknowledgement.
}
export function validateApplication(bytes,name){
  if(name!=='CUBE_BL.bin')throw localizedError("Select the standard Cube CUBE_BL.bin application");
  validateImage(bytes,262144-16384,name);
  // CUBe startup's second instruction loads PC from its flash literal table.
  // A bootloader renamed CUBE_BL.bin still points below the application region.
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const jump=view.getUint32(4,true),literal=12+(jump&0xfff);
  if(((jump&0xfffff000)>>>0)!==0xe59ff000||literal+4>bytes.length||view.getUint32(literal,true)!==0x104008||new TextDecoder('latin1').decode(bytes).includes('CUBEx4'))throw localizedError("Not a standard Cube application linked at 0x104000");
}
