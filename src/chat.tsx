import {useDirectory} from "./directory";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {ActivityIndicator, AppState, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, useWindowDimensions, View} from "react-native";
import * as Picker from "expo-image-picker";
import {removePickerCopy} from "./photo";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {useApi} from "./api";
import {ChevronLeft, ImagePlus, MessageCircle, Send, X} from "lucide-react-native";
import {Appointment, Doctor, dayText, ident} from "./model";
import {Button, C, Dialog, Person, Problem, T, Tap, panel, row} from "./ui";
import {readableSize, useReading} from "./reading";

type Role = "doctor" | "patient";
type Message = {id:number; sender:Role; text:string; createdAt:string; hasImage:number};
type Batch = {messages:Message[]; more:boolean};

type ChatVisit = Pick<Appointment,"id"|"doctor"|"threadId"|"patientName"|"canChat"|"date"|"time">;
export function chatVisitTime(visit: Pick<Appointment,"date"|"time">) {
  return "Lịch khám " + visit.time + " · " + dayText(visit.date, true);
}
function recipientName(visit:ChatVisit, role:Role, getDoctor:(id:string)=>Doctor) {
  if (role === "doctor") return visit.patientName || "Người bệnh";
  const doctor = getDoctor(visit.doctor);
  return doctor.title + ". " + doctor.name;
}

function chatVisible() {
  return Platform.OS === "web" ? !document.hidden : AppState.currentState === "active";
}
function UnreadDot() {
  return <View pointerEvents="none" style={{position:"absolute",top:2,right:2,width:14,height:14,
    borderRadius:7,borderWidth:2,borderColor:"white",backgroundColor:"#D52836"}}/>;
}
export function FloatingChat({visits,role}:{visits:ChatVisit[];role:Role}) {
  const {getDoctor} = useDirectory();
  const [open,setOpen] = useState(false);
  const [selected,setSelected] = useState<string | null>(null);
  const [onlyUnread,setOnlyUnread] = useState(false);
  const [inbox,setInbox] = useState<(ChatVisit & {unread:number})[] | null>(null);
  const [inboxError,setInboxError] = useState("");
  const threads = useMemo(()=>{
    const result = new Map<string,ChatVisit>();
    if(role==="doctor"){
      for(const v of inbox ?? []) if(v.threadId) result.set(v.threadId,v);
      return result;
    }
    for (const v of visits) if (v.canChat && v.threadId) result.set(v.threadId,v);
    return result;
  },[visits,role,inbox]);
  const api = useApi();
  const [patientUnread,setUnread] = useState<string[]>([]);
  const unread=role==="doctor"?(inbox??[]).filter(v=>v.unread).map(v=>v.id):patientUnread;
  const enabled = role==="doctor" || threads.size > 0;
  useEffect(()=>{
    if (!enabled || selected) return;
    let live = true, timer:ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (chatVisible()) {
          if(role==="doctor"){
            const rows=await api<(ChatVisit & {unread:number})[]>("chat/inbox");
            if(live){setInbox(rows);setInboxError("");}
          }else{
            const ids = await api<string[]>("chat/unread");
            if (live) setUnread(ids);
          }
        }
      } catch(e) { if(live && role==="doctor")setInboxError((e as Error).message); }
      finally { if (live) timer=setTimeout(refresh,open ? 5000 : 15000); }
    }
    void refresh();
    return ()=>{live=false;clearTimeout(timer);};
  },[api,enabled,open,selected,role]);
  if (!enabled) return null;
  const active = selected ? threads.get(selected) : undefined;
  const hasUnread = unread.some(id=>threads.has(id));
  const close = () => {setOpen(false);setSelected(null);};
  return <>
    <Tap label={hasUnread?"Mở tin nhắn, có tin chưa đọc":"Mở tin nhắn"} onPress={()=>{
      setSelected(null);
      setOnlyUnread(false);
      setOpen(true);
    }} style={{position:"absolute",bottom:14,right:16,width:54,height:54,borderRadius:27,
      backgroundColor:C.blue,alignItems:"center",justifyContent:"center",elevation:5,
      shadowColor:C.ink,shadowOpacity:0.24,shadowRadius:5,shadowOffset:{width:0,height:2}}}>
      <MessageCircle color="white" size={26}/>
      {hasUnread && <UnreadDot/>}
    </Tap>
    {open && (active && selected ? <AppointmentChat key={selected} id={selected} role={role}
      recipient={recipientName(active,role,getDoctor)} detail={role === "doctor" ? chatVisitTime(active) : undefined} close={()=>setSelected(null)}/> :
      <Dialog corner title="Cuộc trò chuyện" onClose={close}>
        <Button variant="outline" label={onlyUnread ? "Hiện tất cả hội thoại" : "Chỉ hiện hội thoại chưa đọc"} onPress={()=>setOnlyUnread(!onlyUnread)}/>
        {role==="doctor" && !!inboxError && <Problem message={inboxError}/>}
        {role==="doctor" && !inboxError && inbox===null && <ActivityIndicator color={C.blue}/>}
        {role==="doctor" && !inboxError && inbox?.length===0 && <T color={C.muted}>Chưa có bệnh nhân nào nhắn tin.</T>}
        {onlyUnread && !hasUnread && threads.size>0 && <T color={C.muted}>Bạn đã đọc hết tin nhắn.</T>}
        {[...threads].filter(([id])=>!onlyUnread || unread.includes(id))
          .sort(([a],[b])=>Number(unread.includes(b))-Number(unread.includes(a)))
          .map(([id,v])=>{
            const name = recipientName(v,role,getDoctor);
            const detail = role === "doctor" ? chatVisitTime(v) : v.patientName;
            const isUnread = unread.includes(id);
            return <Tap key={id} label={[name,detail,isUnread && "có tin chưa đọc"].filter(Boolean).join(", ")}
              onPress={()=>setSelected(id)} style={[panel,{padding:12,gap:4}]}>
              <T bold={700}>{name}</T>
              {!!detail && <T size={13} color={C.muted}>{detail}</T>}
              {isUnread && <T size={12} bold={700} color={C.blue}>Chưa đọc</T>}
            </Tap>;
          })}
      </Dialog>)}
  </>;
}

function ChatPhoto({path,open}:{path:string;open:(uri:string)=>void}) {
  const api = useApi();
  const [uri,setUri] = useState("");
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  async function load() {
    setLoading(true);
    setError("");
    try {
      const photo = (await api<{image:string}>(path)).image;
      setUri(photo);
      open(photo);
    }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }
  return uri ? <Tap label="Phóng to ảnh trong tin nhắn" onPress={()=>open(uri)}>
    <Image accessibilityLabel="Ảnh trong tin nhắn" source={{uri}} resizeMode="contain" style={{width:200,height:200}}/>
  </Tap> :
    <View><Button label={loading?"Đang tải ảnh…":"Xem ảnh"} disabled={loading} onPress={load}/><Problem message={error}/></View>;
}

export function AppointmentChat({id, role, recipient, detail, close}: {
  id:string; role:Role; recipient:string; detail?:string; close:()=>void;
}) {
  const api = useApi(), path = "appointments/"+id+"/messages";
  const {width,height} = useWindowDimensions(), compact = width < 600;
  const insets = useSafeAreaInsets(), {large} = useReading();
  const [photo,setPhoto] = useState<string | null>(null);
  useEffect(()=>{
    if (Platform.OS !== "web" || !photo) return;
    const escape = (event:KeyboardEvent)=>{
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type === "keyup") setPhoto(null);
    };
    window.addEventListener("keydown",escape,true);
    window.addEventListener("keyup",escape,true);
    return ()=>{
      window.removeEventListener("keydown",escape,true);
      window.removeEventListener("keyup",escape,true);
    };
  },[photo]);
  const openPhoto = useCallback((uri:string)=>{
    Keyboard.dismiss();
    setPhoto(uri);
  },[]);
  const [webViewport,setWebViewport] = useState<{height:number;top:number} | null>(null);
  useEffect(()=>{
    if (Platform.OS !== "web") return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = ()=>setWebViewport({height:viewport.height,top:viewport.offsetTop});
    resize();
    viewport.addEventListener("resize",resize);
    viewport.addEventListener("scroll",resize);
    return ()=>{
      viewport.removeEventListener("resize",resize);
      viewport.removeEventListener("scroll",resize);
    };
  },[]);
  const [messages,setMessages] = useState<Message[]>([]);
  const [draft,setDraft] = useState(""), [sending,setSending] = useState(false);
  const [image,setImage] = useState<string | null>(null), [picking,setPicking] = useState(false);
  const [ready,setReady] = useState(false), [older,setOlder] = useState(false);
  const [loadingOlder,setLoadingOlder] = useState(false);
  const [loadError,setLoadError] = useState(""), [sendError,setSendError] = useState("");
  const pending = useRef(false), attempt = useRef<{text:string;image:string|null;request:string}|null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), followLatest = useRef(true);
  const [newBelow,setNewBelow] = useState(false);
  function merge(incoming:Message[]) {
    if (!incoming.length) return;
    setMessages(current => {
      if (!current.length || current[current.length-1].id < incoming[0].id) return current.concat(incoming);
      if (incoming[incoming.length-1].id < current[0].id) return incoming.concat(current);
      const byId = new Map(current.map(m=>[m.id,m]));
      for (const m of incoming) byId.set(m.id,m);
      return [...byId.values()].sort((a,b)=>a.id-b.id);
    });
  }
  useEffect(()=>{
    let active = true, cursor:number | undefined, timer:ReturnType<typeof setTimeout>;
    let received = 0, acknowledged = 0;
    async function refresh() {
      let delay = 3000;
      try {
        if (!chatVisible()) return;
        const batch = await api<Batch>(cursor === undefined ? path : path+"?after="+cursor);
        if (!active) return;
        if (cursor === undefined) setOlder(batch.more);
        else if (!followLatest.current && batch.messages.some(m=>m.sender!==role)) setNewBelow(true);
        if (cursor !== undefined && batch.more) delay = 0;
        cursor = batch.messages.at(-1)?.id ?? cursor ?? 0;
        merge(batch.messages);
        setLoadError(""); setReady(true);
        received = Math.max(received,cursor);
        if (received > acknowledged && chatVisible() && followLatest.current) {
          await api(path+"?readThrough="+received,"PUT");
          acknowledged=received;
        }
      } catch (e) {
        if (active) setLoadError((e as Error).message);
      } finally {
        if (active) timer = setTimeout(refresh,delay);
      }
    }
    void refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[api,path,role]);
  async function earlier() {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const batch = await api<Batch>(path+"?before="+messages[0].id);
      followLatest.current = false;
      merge(batch.messages); setOlder(batch.more);
      scroll.current?.scrollTo({y:0,animated:false});
    } catch (e) { setLoadError((e as Error).message); }
    finally { setLoadingOlder(false); }
  }
  async function chooseImage() {
    setPicking(true);
    setSendError("");
    try {
      const result = await Picker.launchImageLibraryAsync({mediaTypes:["images"],quality:0.7,base64:true});
      if (result.canceled) return;
      const asset = result.assets[0];
      removePickerCopy(asset.uri);
      const data = asset.base64;
      if (!data || data.length > 4*1024*1024) throw new Error("Hãy chọn ảnh tối đa 3 MB.");
      const type = data.startsWith("/9j/") ? "jpeg" : data.startsWith("iVBORw0KGgo") ? "png" : null;
      if (!type) throw new Error("Hãy chọn ảnh JPEG hoặc PNG.");
      setImage("data:image/"+type+";base64,"+data);
    } catch (e) { setSendError((e as Error).message); }
    finally { setPicking(false); }
  }
  async function send() {
    const text = draft.trim();
    if ((!text && !image) || picking || pending.current) return;
    pending.current = true; setSending(true); setSendError("");
    try {
      if (!attempt.current || attempt.current.text !== text || attempt.current.image !== image)
        attempt.current = {text,image,request:ident()};
      const message = await api<Message>(path,"POST",attempt.current);
      followLatest.current = true;
      merge([message]); setDraft(""); setImage(null); attempt.current = null;
    } catch (e) { setSendError((e as Error).message); }
    finally { pending.current = false; setSending(false); }
  }
  const messageRows = useMemo(()=>messages.map((m,i)=>{
        const mine=m.sender===role, date=new Date(m.createdAt);
        const showDate=!i || date.toDateString()!==new Date(messages[i-1].createdAt).toDateString();
        return <View key={m.id} style={{gap:8}}>
          {showDate && <T size={12} color={C.muted} style={{textAlign:"center"}}>{date.toLocaleDateString("vi-VN")}</T>}
          <View style={{alignSelf:mine?"flex-end":"flex-start",maxWidth:"84%",borderRadius:18,
            borderBottomLeftRadius:mine?18:4,borderBottomRightRadius:mine?4:18,paddingHorizontal:13,paddingVertical:8,gap:2,backgroundColor:mine?C.blue:"#E9EEF5"}}>
            {!!m.hasImage && <ChatPhoto path={path+"?image="+m.id} open={openPhoto}/>}
            {!!m.text && <T color={mine?"white":C.ink}>{m.text}</T>}
            <T size={11} color={mine?"#E0EBFF":C.muted} style={{alignSelf:"flex-end"}}>{date.toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"})}</T>
          </View>
        </View>;
      }),[messages,role,path,openPhoto]);
  const canSend = ready && !sending && !picking && (!!draft.trim() || !!image);
  return <Modal visible transparent animationType="fade" onRequestClose={()=>photo ? setPhoto(null) : close()}>
    <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":Platform.OS==="android"?"height":undefined}
      style={[{flex:1,alignItems:"flex-end",justifyContent:"flex-end",padding:compact?0:16,backgroundColor:compact?"white":"#14284622"},
        webViewport && {flex:undefined,height:webViewport.height,marginTop:webViewport.top}]}>
    <View accessibilityViewIsModal style={{display:photo?"none":"flex",width:compact?"100%":400,flex:compact?1:undefined,
      height:compact?undefined:Math.min(580,height-32),maxHeight:"100%",minHeight:0,
      paddingTop:compact?insets.top:0,paddingBottom:compact?insets.bottom:0,backgroundColor:"white",
      borderRadius:compact?0:16,borderWidth:compact?0:1,borderColor:C.border,overflow:"hidden"}}>
    <View style={[row,{paddingHorizontal:8,paddingVertical:7,gap:8,borderBottomWidth:1,borderColor:C.border}]}>
      <Tap label="Quay lại" onPress={close} style={{alignItems:"center"}}><ChevronLeft size={25} color={C.blue}/></Tap>
      <Person name={recipient} size={38}/>
      <View style={{flex:1}}><T heading bold={700}>{recipient}</T>
        {!!detail && <T size={13} color={C.muted}>{detail}</T>}
      </View>
    </View>
    <Problem message={loadError}/>
    <ScrollView ref={scroll} style={{flex:1,backgroundColor:"#F8FAFD"}}
      contentContainerStyle={{gap:8,padding:14,flexGrow:1}} keyboardShouldPersistTaps="handled"
      onLayout={()=>{if(followLatest.current) scroll.current?.scrollToEnd({animated:false});}}
      onScroll={({nativeEvent:e})=>{followLatest.current=e.contentOffset.y+e.layoutMeasurement.height>=e.contentSize.height-40; if (followLatest.current) setNewBelow(false);}}
      scrollEventThrottle={100} onContentSizeChange={()=>{if(followLatest.current) scroll.current?.scrollToEnd({animated:false});}}>
      {older && <Button variant="outline" label="Xem tin nhắn trước" disabled={loadingOlder} onPress={earlier}/>}
      {!ready && !loadError && <ActivityIndicator color={C.blue}/>}
      {ready && !messages.length && <View style={{flex:1,justifyContent:"center",alignItems:"center"}}><T color={C.muted}>Chưa có tin nhắn.</T></View>}
      {messageRows}
    </ScrollView>
    {newBelow && <Button variant="soft" label="Xem tin nhắn mới" onPress={()=>{followLatest.current=true;setNewBelow(false);scroll.current?.scrollToEnd({animated:true});}}/>}
    <Problem message={sendError}/>
    {image && <View style={[row,{paddingHorizontal:12,gap:8}]}>
      <Image accessibilityLabel="Ảnh chuẩn bị gửi" source={{uri:image}} resizeMode="contain" style={{width:72,height:72}}/>
      <Tap label="Bỏ ảnh đã chọn" disabled={sending || picking} onPress={()=>setImage(null)}><X color={C.muted} size={20}/></Tap>
    </View>}
    <View style={[row,{alignItems:"flex-end",gap:8,padding:10,borderTopWidth:1,borderColor:C.border}]}>
      <Tap label="Chọn ảnh để gửi" disabled={!ready || sending || picking} onPress={chooseImage} style={{width:44,height:48,alignItems:"center"}}>
        {picking?<ActivityIndicator color={C.blue}/>:<ImagePlus size={24} color={C.blue}/>}
      </Tap>
      <TextInput accessibilityLabel="Nội dung tin nhắn" placeholder="Nhập tin nhắn…" placeholderTextColor={C.muted}
        multiline value={draft} onChangeText={setDraft} maxLength={2000} editable={!sending}
        style={{flex:1,minHeight:48,maxHeight:104,borderRadius:22,backgroundColor:C.bg,color:C.ink,
          fontSize:readableSize(16,large),paddingHorizontal:15,paddingVertical:12}}/>
      <Tap label="Gửi tin nhắn" disabled={!canSend} onPress={send}
        style={{width:48,height:48,borderRadius:24,alignItems:"center",backgroundColor:canSend?C.blue:C.border}}>
        {sending?<ActivityIndicator color={C.blue}/>:<Send size={21} color={canSend?"white":C.muted}/>}
      </Tap>
    </View></View>
    {photo && <View accessibilityViewIsModal style={{position:"absolute",top:0,right:0,bottom:0,left:0,
      backgroundColor:"#10151D",paddingTop:insets.top,paddingBottom:insets.bottom}}>
      <Tap label="Đóng ảnh" onPress={()=>setPhoto(null)} style={{alignSelf:"flex-end",alignItems:"center",margin:6,width:48,height:48}}>
        <X color="white" size={26}/>
      </Tap>
      <Image accessibilityLabel="Ảnh tin nhắn phóng to" source={{uri:photo}} resizeMode="contain" style={{flex:1,width:"100%"}}/>
    </View>}
    </KeyboardAvoidingView>
  </Modal>;
}
