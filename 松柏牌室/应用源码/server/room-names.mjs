// Stable order: small numbers, round numbers, repeated digits, then all four digits.
const memorable = [
  ...Array.from({length:9}, (_,i)=>i+1),
  ...[10,100,1000].flatMap(scale=>Array.from({length:9},(_,i)=>(i+1)*scale)),
  ...Array.from({length:9},(_,i)=>(i+1)*1111),
  1122,1212,1234,2345,3456,4567,5678,6789,2233,3344,4455,5566,6677,7788,8899,
  ...Array.from({length:9999},(_,i)=>i+1),
];
const names = [...new Set(memorable)].map(n=>String(n).padStart(4,"0"));
export function nextRoomTitle(state) {
  const used = new Set(Object.values(state.rooms).flatMap(r=>[r.title,r.autoTitle]));
  return names.find(name=>!used.has(name)) ?? "";
}
