export type AdviceLevel = 0 | 1 | 2;
export type AdvicePreset = "balanced" | "tightAggressive" | "looseAggressive" | "tightPassive" | "loosePassive" | "tanXuan" | "wangYe" | "eltonTsang";
export type AdviceStyle = {
  preset: AdvicePreset;
  looseness: AdviceLevel;
  aggression: AdviceLevel;
  bluff: AdviceLevel;
  sizing: AdviceLevel;
};

export const advicePresets: {id:AdvicePreset; name:string; description:string; short?:string; player?:boolean; values:Omit<AdviceStyle,"preset">}[] = [
  {id:"balanced",name:"均衡",description:"根据牌面和对手，灵活选择进攻或退让。",values:{looseness:1,aggression:1,bluff:1,sizing:1}},
  {id:"tightAggressive",name:"紧凶",description:"更挑牌，参与后倾向主动下注、加注。",values:{looseness:0,aggression:2,bluff:1,sizing:1}},
  {id:"looseAggressive",name:"松凶",description:"更多牌愿意参与，倾向主动进攻、施压。",values:{looseness:2,aggression:2,bluff:2,sizing:1}},
  {id:"tightPassive",name:"紧弱",description:"更挑牌，参与后偏谨慎，面对加注更容易弃牌。",values:{looseness:0,aggression:0,bluff:0,sizing:0}},
  {id:"loosePassive",name:"松弱",description:"更多牌愿意参与，偏向跟注，较少主动加注。",values:{looseness:2,aggression:0,bluff:0,sizing:0}},
  // Product reference presets, not measured probabilities or replicas of players.
  {id:"tanXuan",name:"谭轩",player:true,short:"敢打，敢诈唬",description:"多参与、主动进攻，愿意尝试诈唬和较大下注。",values:{looseness:2,aggression:2,bluff:2,sizing:2}},
  {id:"wangYe",name:"王烨",player:true,short:"主动争取底池",description:"多参与、主动加注，采用标准尺度与适量诈唬。",values:{looseness:2,aggression:2,bluff:1,sizing:1}},
  {id:"eltonTsang",name:"Elton",player:true,short:"敢下大注施压",description:"曾加威 · 主动进攻，偏好较大下注向对手施压。",values:{looseness:2,aggression:2,bluff:1,sizing:2}},
];
export const adviceControls = [
  {key:"looseness",name:"参与范围",hint:"愿意用多宽的牌参与、继续跟进",labels:["紧","适中","松"]},
  {key:"aggression",name:"进攻倾向",hint:"更倾向过牌跟注，还是下注加注",labels:["被动","适中","主动"]},
  {key:"bluff",name:"诈唬倾向",hint:"有施压机会时，愿意用弱牌或听牌进攻",labels:["低","中","高"]},
  {key:"sizing",name:"下注尺度",hint:"决定进攻后，偏好使用多大的下注",labels:["小","标准","大"]},
] as const;
export function presetStyle(preset:AdvicePreset):AdviceStyle {
  const item=advicePresets.find(p=>p.id===preset) ?? advicePresets[0];
  return {preset:item.id,...item.values};
}
export function validAdviceStyle(value:unknown):value is AdviceStyle {
  if (!value || typeof value!=="object" || Array.isArray(value)) return false;
  const v=value as Record<string,unknown>;
  return advicePresets.some(p=>p.id===v.preset) && adviceControls.every(({key})=>[0,1,2].includes(v[key] as number));
}
export function normalizeAdviceStyle(value:unknown):AdviceStyle {
  if (!validAdviceStyle(value)) return presetStyle("balanced");
  return {preset:value.preset,looseness:value.looseness,aggression:value.aggression,bluff:value.bluff,sizing:value.sizing};
}
export function adviceStyleLabel(value:unknown) {
  const style=normalizeAdviceStyle(value), preset=advicePresets.find(p=>p.id===style.preset)!;
  const custom=adviceControls.some(({key})=>style[key]!==preset.values[key]);
  return preset.name+(custom ? "·自定义" : "");
}
