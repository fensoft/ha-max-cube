// Synthetic MAX! home automation serialization; no personal backup data.
const utf8 = value => [...new TextEncoder().encode(value)];
const natural = value => {
  const bytes = [];
  do { const byte = value % 128; value = Math.floor(value / 128); bytes.push(byte | (value ? 128 : 0)); } while (value);
  return bytes;
};
const address = value => [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16));
export function backupFixture({devices = [{address:'ABCDEF',serial:'TEST000001',name:'Valve',kind:1,roomId:1}], metadata = true, room = 'Living room', wallVersion} = {}) {
  const rooms = utf8(room), thermostats = devices.filter(d => d.kind <= 3);
  const bytes = [...natural(thermostats.length), ...natural(thermostats.length + (metadata ? 876361 : 231261))];
  for (const d of thermostats) {
    const name = utf8(d.name), kind = d.kind === 3 ? (wallVersion ?? 254) : d.kind;
    const s={comfort:42,eco:34,max:61,min:9,offset:0,window:24,windowMinutes:15,boostMinutes:5,boost:255,decalc:0,maxValve:255,valveOffset:0,...d.settings};
    bytes.push(kind, name.length, rooms.length, d.roomId ?? 1, ...address(d.address), ...utf8(d.serial), ...name, s.comfort,s.eco,s.max,s.min);
    for (let day = 0; day < 7; day++) {
      const points=d.days?.[day] ?? [{temp:21,until:1440}];
      bytes.push(points.length);
      for (const point of points) { const word=point.word ?? point.temp*2*512+point.until/5; bytes.push(word>>8,word&255); }
    }
    if (d.kind <= 2) bytes.push(s.offset,s.window,...natural(s.windowMinutes),...natural(s.boostMinutes),s.boost,s.decalc,s.maxValve,s.valveOffset);
    else if (kind === 254) bytes.push(s.offset,s.window);
    else if (kind === 255) bytes.push(s.offset);
    bytes.push(...rooms);
  }
  if (metadata) {
    const topology = [86,2,1,1,rooms.length,...rooms,...address(devices[0]?.address || 'ABCDEF'),devices.length];
    for (const d of devices) { const name=utf8(d.name); topology.push(d.kind,...address(d.address),...utf8(d.serial),name.length,...name,d.roomId ?? 1); }
    topology.push(1); // Get_Metadata_Unchecked writes this final marker.
    bytes.push(...natural(topology.length),...topology);
  }
  return Uint8Array.from(bytes);
}
