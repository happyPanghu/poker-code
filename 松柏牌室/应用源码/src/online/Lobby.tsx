import JoinRoom from "./JoinRoom";
import RoomEditor from "./RoomEditor";
import { Button, Copy, Panel, type Run } from "./ui";
import type { Profile } from "./types";

export default function Lobby({me,run,initialCode,invitedRoom,mode,initialGameMode}: {
  me:Profile; run:Run; initialCode:string; invitedRoom?:string; mode:"create"|"join"; initialGameMode?:"classic"|"brawl";
}) {
  if(mode==="join")return <JoinRoom initialCode={initialCode} invitedRoom={invitedRoom}/>;
  if(!me.member)return <Panel title="练习会员"><Copy>先激活测试会员即可建房。程序陪练免费，AI 陪练按房间收取金豆。</Copy>
    <Button primary title="激活测试会员" press={()=>void run("activate")}/></Panel>;
  return <RoomEditor me={me} run={run} initialGameMode={initialGameMode}/>;
}
