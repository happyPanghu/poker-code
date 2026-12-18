import {adviceDecision} from "../poker/adviceDecision";
import {adviceStyleLabel} from "../poker/adviceStyle";
import type {Action} from "../poker/table";
import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { Pressable } from "./HapticPressable";
import { request, serverNow } from "./client";
import { useSession } from "./Session";
import { club } from "./TableTheme";
import type { Hand, Room } from "./types";

export function useWarmAdvice(room:Room) {
  const {token,offline}=useSession();
  const revision=room.hand?.legal ? room.hand.revision : undefined;
  const roster=room.members.filter(m=>!m.watching).map(m=>m.id).join("/");
  useEffect(()=>{
    if (offline) return;
    let cancelled=false;
    let retry:ReturnType<typeof setTimeout>;
    async function warm() {
      try {
        await request("warmAdvice",{room:room.id},token);
      } catch {
        if (!cancelled) retry=setTimeout(warm,1500);
      }
    }
    void warm();
    return ()=>{cancelled=true; clearTimeout(retry);};
  },[room.id,room.number,revision,roster,offline,token]);
}

type Execute = (action:Action)=>void;
export default function TableAdvice({room,execute}:{room:Room;execute:Execute}) {
  const {token,offline}=useSession();
  const hand=room.hand, legal=hand?.legal;
  const turnKey=[room.id,room.number,hand?.revision,legal?.call,legal?.min,legal?.max,legal?.canRaise,token,offline].join("/");
  return <TurnButton key={turnKey} roomId={room.id} number={room.number} execute={execute}
    revision={hand?.revision} deadline={room.deadline} legal={legal ?? null}/>;
}

function TurnButton({ roomId, number, revision, deadline, legal, execute }: {
  roomId:string; number:number; revision?:number; deadline:number | null; legal:Hand["legal"]; execute:Execute;
}) {
  const { token, me, recharge, notice, offline }=useSession();
  const [expiredDeadline,setExpiredDeadline]=useState<number | null>(null), [loading,setLoading]=useState(false), [answer,setAnswer]=useState<{code:string;local:boolean;style:string;reason:string} | null>(null);
  const active=useRef(false), pending=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(()=>{
    active.current=true;
    return ()=>{active.current=false; clearTimeout(timer.current);};
  },[]);
  useEffect(()=>{
    if (deadline==null) return;
    const close=setTimeout(()=>setExpiredDeadline(deadline),Math.max(0,deadline-serverNow()+1));
    return ()=>clearTimeout(close);
  },[deadline]);
  const enabled=!offline && !!legal && revision!=null && deadline!=null && deadline!==expiredDeadline;
  async function ask() {
    if (!enabled || !legal || deadline==null || pending.current || serverNow()>=deadline) return;
    if ((me?.availableBeans ?? 0)<1) { recharge("beans"); return; }
    pending.current=true;
    setLoading(true);
    setAnswer(null);
    const localAnswer={code:legal.call ? "F" : "X",local:true,style:adviceStyleLabel(me?.adviceStyle),reason:"网络或分析超时，先采用保守参考"};
    let timedOut=false;
    timer.current=setTimeout(()=>{
      timedOut=true;
      setLoading(false);
      setAnswer(localAnswer);
    },4850);
    try {
      const result=await request("tableAdvice",{room:roomId,number,revision,expires:serverNow()+4700},token);
      if (active.current && !timedOut) {
        if (!result.adviceCode || !adviceDecision(result.adviceCode,legal)) throw Error("SERVICE");
        const style=result.adviceStyleLabel ?? localAnswer.style, reason=result.adviceReason ?? "结合当前牌局判断";
        setAnswer({code:result.adviceCode,local:result.source==="local",style,reason});
      }
    } catch (error) {
      if (!active.current) return;
      const code=(error as Error).message;
      if(code==="BEANS") recharge("beans");
      else if(["NETWORK","SERVICE","AI_CONFIG"].includes(code)) {
        setAnswer(localAnswer);
        if(code==="AI_CONFIG") notice("AI 服务尚未配置，本次未扣豆");
      } else if(code!=="STALE" && !timedOut) notice("建议请求失败");
    } finally {
      clearTimeout(timer.current);
      pending.current=false;
      if(active.current) setLoading(false);
    }
  }
  const decision=answer && legal ? adviceDecision(answer.code,legal) : null;
  function press() {
    if (!enabled || loading || deadline==null || serverNow()>=deadline) return;
    if (decision) execute(decision.action);
    else void ask();
  }
  const caption=decision ? (answer?.local ? "本地 · 点此执行" : "点此执行") : "1 金豆";
  return <Pressable accessibilityRole="button" accessibilityLabel={decision ? "执行"+decision.label : "AI 建议，1 金豆"}
    accessibilityHint={answer ? `${answer.style}：${answer.reason}` : "获取建议后，再点一次执行"}
    accessibilityState={{disabled:!enabled || loading}} disabled={!enabled || loading} hitSlop={{top:2,bottom:6,left:5,right:5}} onPress={press}
    style={{opacity:enabled ? 1 : 0.55,minHeight:34,paddingHorizontal:7,paddingVertical:2,justifyContent:"center",
      alignItems:"center",borderRadius:9,backgroundColor:"rgba(17, 33, 63, 0.92)",borderColor:"rgba(255, 214, 107, 0.52)",borderWidth:1}}>
    <Text accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit style={{fontWeight:"800",fontSize:11,lineHeight:14,color:club.gold,fontVariant:["tabular-nums"]}}>
      {loading ? "分析中…" : decision?.label || "AI 建议"}
    </Text>
    <Text numberOfLines={1} style={{fontSize:9,lineHeight:11,color:club.dim}}>{caption}</Text>
  </Pressable>;
}
