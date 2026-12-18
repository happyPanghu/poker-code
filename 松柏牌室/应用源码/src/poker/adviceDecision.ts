import type { Action } from "./table.ts";

type Legal = {call:number; min:number; max:number; canRaise:boolean};
export function adviceDecision(code:unknown, legal:Legal): {action:Action; label:string} | null {
  if (code==="X" && legal.call===0) return {action:{kind:"call"},label:"过牌"};
  if (code==="C" && legal.call>0) return {action:{kind:"call"},label:"跟注 "+legal.call};
  if (code==="F" && legal.call>0) return {action:{kind:"fold"},label:"弃牌"};
  const match=typeof code==="string" && /^R\s*(\d+)$/.exec(code);
  if (!match || !legal.canRaise) return null;
  const to=Number(match[1]);
  if (!Number.isSafeInteger(to) || to>legal.max || (to<legal.min && to!==legal.max)) return null;
  return {action:{kind:"raise",to},label:"加注至 "+to};
}
