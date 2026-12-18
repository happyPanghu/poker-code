import { Pressable } from "./HapticPressable";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { router, useGlobalSearchParams } from "expo-router";
import { useSession } from "./Session";
import { useEnterRoom } from "./enterRoom";
import { Button } from "./ui";
import { Icon, ink, mint, muted } from "./Shell";

const InviteContext = createContext<(code: string) => void>(() => {});
export const useInvitePrompt = () => useContext(InviteContext);

export default function ClipboardInvites({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const enterRoom = useEnterRoom();
  const { code: routeCode } = useGlobalSearchParams<{code?: string}>();
  const [prompt, setPrompt] = useState("");
  const visible = !!prompt && prompt !== me?.room?.code?.toUpperCase() && prompt !== (typeof routeCode === "string" ? routeCode.toUpperCase() : "");
  function accept() {
    const code = prompt;
    setPrompt("");
    if (!me) {
      router.push({pathname:"/flow/[view]", params:{view:"join", code}});
      return;
    }
    void enterRoom({ code });
  }
  return <InviteContext.Provider value={setPrompt}>
    {children}
    {visible && <Modal visible transparent animationType="fade" onRequestClose={() => setPrompt("")}>
      <View style={s.overlay}><Pressable accessibilityRole="button" accessibilityLabel="关闭邀请" style={StyleSheet.absoluteFill} onPress={() => setPrompt("")} /><View style={s.card} accessibilityViewIsModal>
        <Icon name="invite" color={mint} size={28}/>
        <Text accessibilityRole="header" style={s.title}>加入好友的房间？</Text>
        <Text style={s.copy}>剪贴板里有一条好友桌邀请。房间码 {prompt}</Text>
        <View style={s.buttons}><Button title="暂不加入" press={() => setPrompt("")}/><Button primary title="直接进入" press={accept}/></View>
      </View></View>
    </Modal>}
  </InviteContext.Provider>;
}
const s = StyleSheet.create({
  overlay:{flex:1,justifyContent:"center",alignItems:"center",padding:24,backgroundColor:"rgba(9,21,43,.56)"},
  card:{width:"100%",maxWidth:380,padding:24,gap:14,borderRadius:18,backgroundColor:"#fff"},
  title:{color:ink,fontSize:22,fontWeight:"800"}, copy:{color:muted,fontSize:15,lineHeight:22},
  buttons:{flexDirection:"row",justifyContent:"flex-end",gap:10,marginTop:4},
});
