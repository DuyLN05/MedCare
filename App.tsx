import {ProposalActions,type ProposalReply} from "./src/slot-picker";
import {paymentLabels,money} from "./src/model";
import {DirectoryProvider,useDirectory} from "./src/directory";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  ScrollView,
  StatusBar,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import {
  ArrowRight,
  LogOut,
  Bell,
  BookHeart,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Heart,
  House,
  LayoutDashboard,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  Star,
  Stethoscope,
  Sun,
  UsersRound,
  UserRound,
  X,
} from "lucide-react-native";
import {AssistantWorkspace} from "./src/assistant-workspace";
import {DoctorWorkspace} from "./src/doctor-workspace";
import { Dashboard } from "./src/dashboard";
import { Booking, AppointmentDetails } from "./src/booking";
import { Family } from "./src/family";
import { Vault, VaultAction } from "./src/vault";
import { FloatingChat } from "./src/chat";
import { useApi } from "./src/api";
import { AccountGate } from "./src/signin";
import { useAccount, scoped } from "./src/session";
import { ReadingProvider, useReading, readableSize } from "./src/reading";
import { readKV, writeKV } from "./src/local";
import {
  Appointment,
  dayLong,
  dayText,
  defaultMembers,
  Doctor,

  folded,

  isUpcoming,
  appointmentLabel,
  keyOfDay,
  Member,
  Page,
  shortName,
} from "./src/model";
import {
  Avatar,
  Badge,
  Brand,
  Button,
  C,
  Chip,
  Dialog,
  DoctorCard,
  Empty,
  IconBox,
  Person,
  Problem,
  ReadingControl,
  specialties,
  T,
  Tap,
  panel,
  row,
} from "./src/ui";

const routes = [
  { id: "home", label: "Tổng quan", short: "Trang chủ", icon: LayoutDashboard },
  { id: "doctors", label: "Tìm bác sĩ", short: "Bác sĩ", icon: Stethoscope },
  {
    id: "appointments",
    label: "Lịch hẹn",
    short: "Lịch hẹn",
    icon: CalendarDays,
  },
  {
    id: "records",
    label: "Sổ y bạ điện tử",
    short: "Sổ y bạ",
    icon: BookHeart,
  },
  {
    id: "family",
    label: "Hồ sơ gia đình",
    short: "Gia đình",
    icon: UsersRound,
  },
  { id: "favorites", label: "Bác sĩ đã lưu", short: "Đã lưu", icon: Heart },
] as const;
const subtitle: Record<Page, string> = {
  home: "Theo dõi lịch khám và chăm sóc sức khỏe gia đình bạn.",
  doctors: "Tìm bác sĩ phù hợp theo chuyên khoa và đánh giá.",
  appointments: "Theo dõi và quản lý lịch khám của từng thành viên.",
  records:
    "Quản lý bệnh án, đơn thuốc và kết quả xét nghiệm ngay trên thiết bị.",
  family: "Quản lý thông tin người thân để đặt lịch và lưu hồ sơ.",
  favorites: "Đặt lịch nhanh với những bác sĩ bạn đã lưu.",
};
const basePath = () =>
  Platform.OS === "web" ? window.location.hash.slice(1) : "";
function initialPage(): Page {
  return routes.find((r) => r.id === basePath())?.id ?? "home";
}
type AppointmentNotice = {
  id: number | string;
  doctor: string;
  patientName: string;
  date: string;
  time: string;
} & ({kind: "affected" | "confirmed" | "awaiting_payment";appointment?:string} | {kind:"payment";event:string;amount:number;ref:string} | {kind:"reminder";remaining:number} | {kind:"declined";reason?:string|null} | {kind:"completed";appointment:string} | {kind: "rescheduled"; previousDate: string; previousTime: string}
  | {kind:"proposal";proposalId:number;previousDate:string;previousTime:string;reason:string});

function Shell() {
  const {doctors,getDoctor} = useDirectory();
  const { session, signOut } = useAccount();
  const { large } = useReading();
  const api = useApi();
  const [notice, setNotice] = useState<AppointmentNotice | null>(null);
  const [noticeBusy,setNoticeBusy] = useState(false);
  const [noticeError,setNoticeError] = useState("");
  const noticeVersion = useRef(0);
  const acknowledging = useRef(false);
  const respondToNotice:ProposalReply=async(action,choice)=>{
    if (notice?.kind!=="proposal" || acknowledging.current) return false;
    acknowledging.current=true;
    noticeVersion.current++;
    setNoticeBusy(true);
    setNoticeError("");
    try {
      applyList(await api<Appointment[]>("proposals/"+notice.proposalId+"/"+action,"PUT",choice));
      setNotice(null);
    } catch (error) {
      setNoticeError((error as Error).message);
      return false;
    } finally {
      acknowledging.current=false;
      setNoticeBusy(false);
    }
    await sync();return true;
  };
  async function acknowledgeNotice() {
    if (!notice || acknowledging.current) return;
    acknowledging.current = true;
    noticeVersion.current++;
    setNoticeBusy(true);
    setNoticeError("");
    try {
      setNotice(await api<AppointmentNotice | null>("appointment-notices/" + notice.id, "DELETE"));
      return true;
    } catch {
      setNoticeError("Chưa thể đánh dấu đã đọc. Vui lòng thử lại khi có mạng.");
    } finally {
      acknowledging.current = false;
      setNoticeBusy(false);
    }
  }
  const initialMembers: Member[] =
    session.kind === "device"
      ? defaultMembers
      : [{ id: "self", name: session.name, relation: "Bản thân", year: "" }];
  const { width } = useWindowDimensions(),
    desktop = width >= 900,
    small = width < 650;
  const [page, setPage] = useState<Page>(initialPage),
    [members, setMembers] = useState<Member[]>(initialMembers),
    [favorites, setFavorites] = useState<string[]>([]),
    [appointments, setAppointments] = useState<Appointment[]>([]),
    [online, setOnline] = useState(true),
    [hydrated, setHydrated] = useState(false),
    [warning, setWarning] = useState("");
  const [history,setHistory]=useState(false);
  const [booking, setBooking] = useState<Doctor | null>(null),
    [details, setDetails] = useState<Appointment | null>(null),
    [overlay, setOverlay] = useState<"bell" | "profile" | "help" | "filters" | null>(null);
  const [query, setQuery] = useState(""),
    [specialty, setSpecialty] = useState("Tất cả"),
    [rating, setRating] = useState(0),
    [resultId,setResultId]=useState<string|null>(null),
    [listTab, setListTab] = useState("Sắp tới"),
    [vaultAction, setVaultAction] = useState<VaultAction>("all");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    syncId = useRef(0);
  const cachedAppointments = useRef<string | null>(null);
  function applyList(list: Appointment[]) {
    syncId.current++;
    setOnline(true);
    const encoded = JSON.stringify(list);
    if (encoded === cachedAppointments.current) return;
    cachedAppointments.current = encoded;
    setAppointments(list);
    writeKV(scoped(session, "appointments"), encoded).catch(() => {
      if (cachedAppointments.current === encoded) cachedAppointments.current = null;
      setWarning("Chưa thể lưu bản lịch hẹn ngoại tuyến.");
    });
  }
  async function sync() {
    const run = ++syncId.current;
    try {
      const list = await api<Appointment[]>("session", "POST");
      if (run !== syncId.current) return;
      applyList(list);
      if (!acknowledging.current) {
        const version = ++noticeVersion.current;
        try {
          const next = await api<AppointmentNotice | null>("appointment-notices");
          if (version === noticeVersion.current) setNotice(next);
        } catch {
          if (version === noticeVersion.current) setWarning("Chưa tải được thông báo lịch khám. Hãy làm mới lịch hẹn để thử lại.");
        }
      }
    } catch {
      if (run === syncId.current) setOnline(false);
    }
  }
  useEffect(() => {
    if (!hydrated) return;
    const timer = setInterval(() => {
      if (Platform.OS === "web" ? !document.hidden : AppState.currentState === "active") void sync();
    }, 30000);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void sync();
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [hydrated, api]);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [m, f, a] = await Promise.all(
          ["members", "favorites", "appointments"].map((key) =>
            readKV(scoped(session, key)),
          ),
        );
        if (!mounted) return;
        if (m) setMembers(JSON.parse(m));
        if (f) setFavorites(JSON.parse(f));
        if (a) {
          const cached: Array<Omit<Appointment,"status"> & {status:Appointment["status"]|"checked_in"}> = JSON.parse(a);
          setAppointments(cached.map(visit=>({...visit,status:visit.status==="checked_in"?"confirmed":visit.status})));
          cachedAppointments.current = a;
        }
      } catch {
        if (mounted) setWarning("Chưa đọc được dữ liệu đã lưu trên thiết bị.");
      }
      if (mounted) {
        setHydrated(true);
        void sync();
      }
    })();
    return () => {
      mounted = false;
      syncId.current++;
      noticeVersion.current++;
    };
  }, []);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const back = () => {
      setPage(initialPage());
      setOverlay(null);
      setBooking(null);
      setDetails(null);
    };
    const reconnect = () => {
      void sync();
    };
    const offline = () => setOnline(false);
    window.addEventListener("hashchange", back);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("hashchange", back);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", offline);
    };
  }, []);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (Platform.OS === "web")
      document.title =
        (routes.find((r) => r.id === page)?.label || "Tổng quan") +
        " · MedCare";
    if ((page === "appointments" || page === "records") && hydrated) void sync();
  }, [page, hydrated]);
  function go(p: Page) {
    setOverlay(null);
    setPage(p);
    if (Platform.OS === "web" && basePath() !== p)
      window.history.pushState(null, "", "#" + p);
  }
  function find(s = "Tất cả") {
    setQuery("");
    setRating(0);
    setSpecialty(s);
    go("doctors");
  }
  function vault(a: VaultAction) {
    setResultId(null);
    setVaultAction(a);
    go("records");
  }
  function nav(p: Page) {
    if (p === "doctors") find();
    else if (p === "records") vault("all");
    else go(p);
  }
  const favRef = useRef<string[]>([]);
  favRef.current = favorites;
  const favQueue = useRef(Promise.resolve());
  function toggle(id: string) {
    const next = favRef.current.includes(id)
      ? favRef.current.filter((x) => x !== id)
      : [...favRef.current, id];
    favRef.current = next;
    setFavorites(next);
    favQueue.current = favQueue.current
      .then(() => writeKV(scoped(session, "favorites"), JSON.stringify(next)))
      .catch(() => setWarning("Chưa thể lưu danh sách bác sĩ yêu thích."));
  }
  const upcoming = appointments.filter(isUpcoming),
    self = members.find((m) => m.id === "self") || initialMembers[0],
    route = routes.find((r) => r.id === page)!;
  function link(r: (typeof routes)[number]) {
    const active = page === r.id;
    return (
      <Tap
        key={r.id}
        selected={active}
        onPress={() => nav(r.id)}
        style={[
          row,
          {
            gap: 12,
            minHeight: 56,
            paddingHorizontal: 13,
            borderRadius: 9,
            backgroundColor: active ? "#E9F1FF" : "transparent",
          },
        ]}
      >
        <r.icon
          size={24}
          strokeWidth={active ? 2.3 : 1.8}
          color={active ? C.blue : C.muted}
        />
        <T
          size={16}
          bold={active ? 700 : 500}
          color={active ? C.blue : "#53647A"}
        >
          {r.label}
        </T>
        {r.id === "appointments" && upcoming.length > 0 && (
          <View
            style={{
              marginLeft: "auto",
              borderRadius: 6,
              backgroundColor: "#EDF2FA",
              paddingHorizontal: 6,
            }}
          >
            <T size={10} bold={700} color={C.muted}>
              {upcoming.length}
            </T>
          </View>
        )}
      </Tap>
    );
  }
  const [doctorLimit, setDoctorLimit] = useState(12);
  useEffect(() => setDoctorLimit(12), [page, specialty, rating, query]);
  const activeFilters = Number(specialty !== "Tất cả") + Number(rating > 0);
  const visibleDocs = useMemo(() => {
    if (page === "favorites") return doctors.filter(d=>favorites.includes(d.id));
    if (page !== "doctors") return [];
    const term = folded(query);
    return doctors.filter(d=>(specialty === "Tất cả" || d.specialty === specialty) &&
      d.rating >= rating && (!term || folded([d.name,d.specialty,d.clinic].join(" ")).includes(term)));
  },[page,doctors,favorites,specialty,rating,query]);
  const completedVisits = useMemo(() => appointments.filter(a => a.status === "completed"), [appointments]);
  const visibleAppointments = appointments.filter((a) =>
    listTab === "Sắp tới"
      ? isUpcoming(a)
      : listTab === "Đang khám" ? a.status==="in_progress" : listTab === "Vắng mặt" ? a.status==="absent" : listTab === "Đã từ chối" ? a.status==="declined" : listTab === "Đã khám" ? a.status==="completed" : listTab === "Đã hủy"
        ? a.status === "cancelled"
        : (a.status === "confirmed" || a.status === "pending") && !isUpcoming(a),
  );
  const appointmentsByDay = new Map<string, Appointment[]>();
  for (const visit of visibleAppointments) {
    const group = appointmentsByDay.get(visit.date);
    if (group) group.push(visit);
    else appointmentsByDay.set(visit.date, [visit]);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, flexDirection: "row" }}>
        {desktop && (
          <View
            style={{
              width: large ? 274 : 244,
              backgroundColor: "white",
              borderRightWidth: 1,
              borderColor: C.border,
              paddingHorizontal: 15,
              paddingTop: 25,
              paddingBottom: 18,
            }}
          >
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1, padding: 2 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={{ paddingLeft: 10, marginBottom: 37 }}>
                <Brand />
              </View>
              <T
                size={10}
                bold={700}
                color={C.light}
                style={{ letterSpacing: 1.15, marginLeft: 12, marginBottom: 9 }}
              >
                MENU CHÍNH
              </T>
              <View style={{ gap: 4 }}>{routes.slice(0, 4).map(link)}</View>
              <View
                style={{
                  height: 1,
                  backgroundColor: "#EAF0F5",
                  marginHorizontal: 10,
                  marginVertical: 23,
                }}
              />
              <T
                size={10}
                bold={700}
                color={C.light}
                style={{ letterSpacing: 1.15, marginLeft: 12, marginBottom: 9 }}
              >
                CÁ NHÂN
              </T>
              <View style={{ gap: 4 }}>{routes.slice(4).map(link)}</View>
              <View style={{ flex: 1 }} />
              <Tap
                onPress={() => vault("all")}
                style={{
                  borderRadius: 13,
                  backgroundColor: "#F0F5FF",
                  padding: 13,
                  gap: 7,
                  marginBottom: 15,
                }}
              >
                <ShieldCheck size={22} color={C.blue} />
                <T size={13} bold={700}>
                  Bảo mật sổ y bạ
                </T>
                <T size={11} color={C.muted}>
                  {Platform.OS === "web"
                    ? "Mở khóa bằng mã PIN"
                    : "Mở khóa bằng sinh trắc học"}
                </T>
              </Tap>
              <Tap
                onPress={() => setOverlay("help")}
                style={[row, { gap: 9, padding: 9 }]}
              >
                <CircleHelp size={17} color={C.muted} />
                <T size={12} color={C.muted}>
                  Trợ giúp & hướng dẫn
                </T>
              </Tap>
            </ScrollView>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, backgroundColor: C.bg }}>
          <View
            style={[
              row,
              {
                backgroundColor: "white",
                minHeight: desktop ? 74 : 66,
                paddingHorizontal: desktop ? 29 : width < 360 ? 8 : 16,
                justifyContent: "space-between",
                borderBottomWidth: 1,
                borderColor: C.border,
              },
            ]}
          >
            {desktop ? (
              <View style={[row, { gap: 10 }]}>
                <House size={15} color={C.light} />
                <T size={12} color={C.muted}>
                  Không gian cá nhân
                </T>
                <ChevronRight size={13} color={C.light} />
                <T size={12} bold={500}>
                  {route.label}
                </T>
              </View>
            ) : (
              <Brand small />
            )}
            <View style={[row, { gap: desktop ? 12 : 3 }]}>
              <ReadingControl compact={!desktop} />
              {(width >= 375 || !large) && <Tap
                label="Thông báo"
                onPress={() => setOverlay("bell")}
                style={{ padding: 5, alignItems: "center" }}
              >
                <Bell size={24} color={C.muted} />
                {upcoming.length > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      right: 6,
                      top: 4,
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: "#F18C66",
                      borderWidth: 1,
                      borderColor: "white",
                    }}
                  />
                )}
              </Tap>}
              <View
                style={{ height: 23, width: 1, backgroundColor: C.border }}
              />
              <Tap
                label="Tài khoản cá nhân"
                onPress={() => setOverlay("profile")}
                style={[desktop?row:{alignItems:"center",justifyContent:"center"}, {gap:desktop?8:1}]}
              >
                {desktop?<Person name={self.name} size={34}/>:<UserRound size={23} color={C.deep}/>}
                <T bold={500} size={desktop?14:11}>{desktop?shortName(self.name):"Cá nhân"}</T>
                {desktop && <ChevronDown size={16} color={C.muted} />}
              </Tap>
            </View>
          </View>
          <View style={{flex:1}}>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: small ? 16 : width < 1150 ? 23 : 30,
              paddingTop: small ? 20 : 24,
              paddingBottom: appointments.some(a=>a.canChat) ? 82 : 35,
              alignItems: "center",
            }}
          >
            <View
              style={{ width: "100%", maxWidth: 1510, gap: small ? 17 : 20 }}
            >
              <View style={[row, { justifyContent: "space-between", gap: 10 }]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={[row, { gap: 8 }]}>
                    <T
                      heading
                      size={small ? 23 : 29}
                      bold={700}
                      style={{ flexShrink: 1 }}
                    >
                      {page === "home"
                        ? "Xin chào, " + shortName(self.name) + "!"
                        : route.label}
                    </T>
                    {page === "home" && (
                      <Sun
                        color="#D6A12E"
                        size={small ? 20 : 25}
                        strokeWidth={1.8}
                      />
                    )}
                  </View>
                  <T size={small ? 12 : 13} color={C.muted}>
                    {subtitle[page]}
                  </T>
                </View>
                {page === "home" && !small && (
                  <View
                    style={[
                      row,
                      panel,
                      {
                        gap: 7,
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 8,
                      },
                    ]}
                  >
                    <CalendarDays size={15} color={C.muted} />
                    <T size={12} color={C.muted}>
                      {dayLong(keyOfDay())}
                    </T>
                  </View>
                )}
              </View>
              {appointments.filter(v=>v.affected && v.status==="confirmed").map(v=><Button key={"busy-"+v.id} variant="outline" label={"Lịch bị ảnh hưởng, đang chờ đổi giờ · "+v.time+" · "+dayText(v.date)} onPress={()=>setDetails(v)}/>)}
              {appointments.filter(v=>v.proposal).map(v=><Button key={v.id} variant="outline" label={"Xem đề nghị đổi giờ · "+v.time+" · "+dayText(v.date)} onPress={()=>setDetails(v)}/>)}
              {notice?.kind==="reminder" && <View style={[panel,{padding:14,gap:6,backgroundColor:C.pale}]}>
                <T bold={700}>{notice.remaining<=3600000?"Lịch khám trong một giờ tới":"Lịch khám trong 24 giờ tới"}</T>
                <T>{notice.patientName} · {getDoctor(notice.doctor).name} · {notice.time} · {dayText(notice.date,true)}</T>
                <Button variant="outline" label="Đã xem nhắc lịch" disabled={noticeBusy} onPress={acknowledgeNotice}/>
                <Problem message={noticeError}/>
              </View>}
              {!!warning && <Problem message={warning} />}
              {page === "home" && (
                <Dashboard
                  appointments={appointments}
                  members={members}
                  favorites={favorites}
                  toggle={toggle}
                  book={setBooking}
                  detail={setDetails}
                  find={find}
                  go={go}
                  vault={vault}
                  online={online}
                  refresh={sync}
                />
              )}
              {(page === "doctors" || page === "favorites") && (
                <>
                  {page === "doctors" && (
                    <View style={[panel, row, { padding: small ? 8 : 12, gap: 8 }]}>
                      <View
                        style={[
                          row,
                          {
                            flex: 1,
                            minWidth: 0,
                            backgroundColor: C.bg,
                            borderRadius: 9,
                            borderWidth: 1,
                            borderColor: C.border,
                            paddingHorizontal: 12,
                            gap: 9,
                          },
                        ]}
                      >
                        <Search size={18} color={C.light} />
                        <TextInput
                          accessibilityLabel="Tìm bác sĩ"
                          placeholder="Tên bác sĩ hoặc chuyên khoa"
                          placeholderTextColor={C.light}
                          value={query}
                          onChangeText={setQuery}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            paddingVertical: 12,
                            fontFamily: "InterRegular",
                            fontSize: readableSize(17, large),
                            color: C.ink,
                          }}
                        />
                        {!!query && (
                          <Tap
                            label="Xóa tìm kiếm"
                            onPress={() => setQuery("")}
                          >
                            <X size={16} color={C.muted} />
                          </Tap>
                        )}
                      </View>
                      <Button icon={SlidersHorizontal} variant={activeFilters ? "soft" : "outline"}
                        label={activeFilters ? "Lọc (" + activeFilters + ")" : "Lọc"}
                        onPress={() => setOverlay("filters")} />
                    </View>
                  )}
                  <T size={14} bold={700}>
                    {visibleDocs.length} bác sĩ
                    {page === "favorites" ? " đã lưu" : " phù hợp"}
                  </T>
                  <View
                    style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}
                  >
                    {visibleDocs.slice(0, doctorLimit).map((d) => (
                      <View
                        key={d.id}
                        style={{
                          width: small
                            ? "100%"
                            : width >= 1300
                              ? "32%"
                              : "48.7%",
                        }}
                      >
                        <DoctorCard
                          doctor={d}
                          favorite={favorites.includes(d.id)}
                          toggle={() => toggle(d.id)}
                          book={() => setBooking(d)}
                        />
                      </View>
                    ))}
                  </View>
                  {visibleDocs.length > doctorLimit && <Button variant="outline" label="Xem thêm bác sĩ" onPress={() => setDoctorLimit(n => n + 12)}/>}
                  {!visibleDocs.length && (
                    <Empty
                      icon={Stethoscope}
                      title={
                        page === "favorites"
                          ? "Chưa có bác sĩ đã lưu"
                          : "Chưa tìm thấy bác sĩ"
                      }
                      body={
                        page === "favorites"
                          ? "Chạm biểu tượng trái tim trên thẻ bác sĩ để lưu."
                          : "Thử đổi từ khóa, chuyên khoa hoặc mức đánh giá."
                      }
                    />
                  )}
                </>
              )}
              {page === "appointments" && (
                <>
                  <View style={[row,{flexWrap:"wrap",justifyContent:"space-between",gap:10}]}>
                    <Button label="Đặt lịch khám mới" icon={ArrowRight} onPress={()=>find()}/>
                    <View style={[row,{flexWrap:"wrap",gap:8}]}>
                      <Button variant="soft" label="Lịch sử giao dịch" onPress={()=>setHistory(true)}/>
                      {online && <Button variant="outline" label="Làm mới lịch hẹn" onPress={sync}/>}
                    </View>
                  </View>
                  <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
                    {["Sắp tới", "Đang khám", "Vắng mặt", "Đã khám", "Đã qua", "Đã hủy", "Đã từ chối"].map((t) => (
                      <Chip
                        key={t}
                        label={t}
                        selected={listTab === t}
                        onPress={() => setListTab(t)}
                      />
                    ))}

                  </View>
                  {!online && (
                    <View style={[panel, { padding: 14, gap: 8 }]}>
                      <T color={C.muted}>
                        Đang hiển thị lịch hẹn đã lưu trên thiết bị.
                      </T>
                      <Button
                        variant="soft"
                        label="Kết nối lại"
                        onPress={sync}
                      />
                    </View>
                  )}
                  {Array.from(appointmentsByDay, ([date, visits]) => (
                    <View key={date} style={[panel,{overflow:"hidden"}]}>
                      <View style={[row,{gap:8,flexWrap:"wrap",paddingHorizontal:16,paddingVertical:12,backgroundColor:"#EBF2FB"}]}>
                        <CalendarDays size={18} color={C.deep}/>
                        <T bold={700} color={C.deep}>{dayLong(date)} · {date.slice(0,4)}</T>
                        <T size={13} color={C.muted}>{visits.length} lịch hẹn</T>
                      </View>
                      {visits.map(a => {
                        const d = getDoctor(a.doctor);
                        const patient = members.find(m=>m.id===a.member)?.name || a.patientName || "Người thân";
                        const status = appointmentLabel(a);
                        const waiting = a.proposal || a.status==="pending" || a.status==="awaiting_payment";
                        const confirmed = a.status==="confirmed" || a.status==="completed";
                        const wide = desktop && !large;
                        return <Tap key={a.id} onPress={()=>setDetails(a)}
                          label={d.title+". "+d.name+" · "+patient+" · "+a.time+" · "+dayText(date,true)+" · "+status}
                          style={{padding:16,gap:12,borderTopWidth:1,borderColor:C.border,flexDirection:wide?"row":"column",alignItems:wide?"center":"stretch"}}>
                          <View style={[row,{gap:10,flexWrap:"wrap",justifyContent:"space-between"}]}>
                            <T size={20} bold={700} color={C.deep}>{a.time}</T>
                            {!wide && <Badge label={status} dot color={waiting?"#81500B":confirmed?"#126455":C.muted} bg={waiting?"#FFF1D7":confirmed?"#E4F4EE":C.bg}/>}
                          </View>
                          <View style={[row,{gap:12,flex:wide?1:undefined}]}>
                            <Avatar doctor={d} size={44}/>
                            <View style={{flex:1,gap:3}}>
                              <T bold={700}>{d.title}. {d.name}</T>
                              <T size={13} color={C.muted}>{d.specialty} · {patient}</T>
                            </View>
                            {!wide && <ChevronRight color={C.light} size={18}/>}
                          </View>
                          {wide && <View style={[row,{gap:14}]}><Badge label={status} dot color={waiting?"#81500B":confirmed?"#126455":C.muted} bg={waiting?"#FFF1D7":confirmed?"#E4F4EE":C.bg}/><ChevronRight color={C.light} size={18}/></View>}
                        </Tap>;
                      })}
                    </View>
                  ))}
                  {visibleAppointments.length === 0 && (
                    <Empty
                      icon={CalendarDays}
                      title="Chưa có lịch hẹn trong mục này"
                    />
                  )}

                </>
              )}
              {page === "family" && (
                <Family
                  members={members}
                  save={async (list) => {
                    await writeKV(
                      scoped(session, "members"),
                      JSON.stringify(list),
                    );
                    setMembers(list);
                  }}
                />
              )}
              {page === "records" && (
                <Vault
                  completed={completedVisits}
                  focusId={resultId}
                  key={vaultAction}
                  members={members}
                  action={vaultAction}
                />
              )}
            </View>
          </ScrollView>
          <FloatingChat visits={appointments} role="patient"/>
          </View>
          {!desktop && (
            <View
              style={[
                row,
                {
                  justifyContent: "space-around",
                  alignItems:"stretch",
                  backgroundColor: "white",
                  borderTopWidth: 1,
                  borderColor: C.border,
                  paddingTop: 6,
                  paddingBottom: 6,
                },
              ]}
            >
              {routes.slice(0, 4).map((r) => (
                <Tap
                  key={r.id}
                  onPress={() => nav(r.id)}
                  selected={page === r.id}
                  style={{
                    marginHorizontal: 2,
                    borderRadius: 12,
                    backgroundColor: page === r.id ? C.pale : "transparent",
                    paddingVertical: 8,
                    alignItems: "center",
                    justifyContent: "flex-start",
                    gap: 3,
                    minHeight: 72,
                    flex: 1,
                  }}
                >
                  <r.icon
                    size={27}
                    strokeWidth={page === r.id ? 2.6 : 1.8}
                    color={page === r.id ? C.blue : C.light}
                  />
                  <T
                    size={15}
                    style={{ textAlign: "center" }}
                    bold={page === r.id ? 700 : 500}
                    color={page === r.id ? C.blue : C.muted}
                  >
                    {r.short}
                  </T>
                </Tap>
              ))}
            </View>
          )}
        </View>
      </View>
      {booking && (
        <Booking
          doctor={booking}
          members={members}
          close={() => setBooking(null)}
          onChange={applyList}
          viewAppointments={() => {
            setBooking(null);
            setListTab("Sắp tới");
            go("appointments");
          }}
        />
      )}
      {history && <Dialog title="Lịch sử giao dịch" onClose={()=>setHistory(false)}>
        {!appointments.some(a=>a.payment?.attempts?.length) && <T>Chưa có giao dịch.</T>}
        {appointments.flatMap(a=>(a.payment?.attempts??[]).map(p=>({a,p}))).sort((x,y)=>y.p.created-x.p.created).map(({a,p})=>
          <Tap key={p.ref} onPress={()=>{setHistory(false);setDetails(a)}} style={[panel,{padding:12,gap:4}]}>
            <T bold={700}>{money(p.amount)} · {paymentLabels[p.state]}</T>
            <T>{getDoctor(a.doctor).name} · {new Date(p.finished??p.created).toLocaleString("vi-VN")}</T>
            <T size={13}>{p.method} · {p.ref}</T>
            {p.refundAmount>0 && <T size={13}>Khoản hoàn · {money(p.refundAmount)}</T>}
          </Tap>)}
      </Dialog>}
      {details && (
        <AppointmentDetails
          item={appointments.find(a => a.id === details.id) ?? details}
          openResult={()=>{setResultId(details.id);setDetails(null);setVaultAction("all");go("records")}}
          members={members}
          close={() => setDetails(null)}
          onChange={applyList}
        />
      )}
      {notice && notice.kind!=="reminder" && !history && !overlay && !booking && !details && (
        <Dialog title={{
          payment:notice.kind==="payment" && notice.ref.startsWith("demo-")?"Kết quả thanh toán mô phỏng":"Thông báo giao dịch",
          confirmed:"Lịch hẹn đã được xác nhận",
          awaiting_payment:"Trợ lý đã xác nhận giờ khám",
          proposal:"Phòng khám đề nghị đổi lịch",
          declined:"Lịch hẹn đã bị từ chối",
          completed:"Bác sĩ xác nhận đã khám xong",
          affected:"Lịch khám cần điều phối",
          rescheduled:"Bác sĩ đã đổi lịch khám"
        }[notice.kind]} onClose={() => {
          if (noticeError && !noticeBusy) { setNotice(null); setNoticeError(""); }
          else void acknowledgeNotice();
        }}>
          <View style={[panel,{padding:16,gap:6,backgroundColor:C.bg}]}>
            <T size={14} color={C.muted}>Người khám</T>
            <T size={20} bold={700}>{notice.patientName}</T>
            <T>{getDoctor(notice.doctor).title}. {getDoctor(notice.doctor).name}</T>
            <T color={C.muted}>{getDoctor(notice.doctor).specialty}</T>
            {(notice.kind === "rescheduled" || notice.kind==="proposal") && <T>{notice.kind==="proposal"?"Lịch hiện tại":"Lịch cũ"} · {notice.previousTime} · {dayText(notice.previousDate,true)}</T>}
            <T bold={700}>{notice.kind === "rescheduled" ? "Lịch mới: " : notice.kind==="proposal" ? "Giờ đề xuất · " : ""}{notice.time} · {dayText(notice.date,true)}</T>
          </View>
          {notice.kind==="payment" && <T>{paymentLabels[notice.event]} · {money(notice.amount)}{"\n"}Mã giao dịch {notice.ref}</T>}
          {notice.kind==="awaiting_payment" && <T>Bạn hãy đặt cọc trong thời gian giữ chỗ để hệ thống chốt lịch.</T>}
          {notice.kind==="awaiting_payment" && <Button label="Xem lịch và đặt cọc mô phỏng" onPress={async()=>{
            const id=notice.appointment;
            if(await acknowledgeNotice()){go("appointments");const v=appointments.find(a=>a.id===id);if(v)setDetails(v)}
          }}/>}
          {notice.kind==="confirmed" && <T>Phòng khám đã xác nhận giờ hẹn của bạn.</T>}
          {notice.kind==="declined" && <T>{notice.reason ? "Lý do từ chối: "+notice.reason : "Phòng khám chưa cung cấp lý do từ chối."} Bạn có thể chọn giờ khác trong mục Tìm bác sĩ.</T>}
          {notice.kind==="affected" && <T>Phòng khám đang điều phối lịch. Bạn có thể phản hồi đề nghị đổi giờ trong mục Lịch hẹn.</T>}
          {notice.kind==="completed" && <Button variant="outline" label="Xem kết quả trong sổ y bạ" disabled={noticeBusy} onPress={async()=>{
            if(await acknowledgeNotice()){setResultId(notice.appointment);setVaultAction("all");go("records")}
          }}/>}
          <Problem message={noticeError}/>
          {notice.kind==="proposal" && <>
            {!!notice.reason && <T>Lý do đổi lịch: {notice.reason}</T>}
            <T color={C.muted}>Lịch hiện tại được giữ đến khi bạn đồng ý với giờ mới.</T>
            <ProposalActions key={notice.proposalId} doctor={notice.doctor} date={notice.date} time={notice.time} busy={noticeBusy} respond={respondToNotice}/>
          </>}
          <Button label={noticeBusy ? "Đang lưu…" : notice.kind==="proposal" ? "Để sau" : "Đã đọc"} variant={notice.kind==="proposal"?"soft":"blue"} disabled={noticeBusy} onPress={acknowledgeNotice}/>
        </Dialog>
      )}
      {overlay === "filters" && (
        <Dialog title="Lọc bác sĩ" onClose={() => setOverlay(null)}>
          <T bold={700}>Chuyên khoa</T>
          <View style={[row, {flexWrap:"wrap",gap:6}]}>
            {["Tất cả", ...specialties.map(s => s.name)].map(s =>
              <Chip key={s} selected={s === specialty} label={s} onPress={() => setSpecialty(s)}/>
            )}
          </View>
          <View style={[row,{gap:6}]}><Star size={16} color="#DE9C28"/><T bold={700}>Đánh giá</T></View>
          <View style={[row, {flexWrap:"wrap",gap:6}]}>
            {[0,4.8,4.9].map(n =>
              <Chip key={n} label={n ? n.toFixed(1) + " trở lên" : "Mọi mức"}
                selected={rating === n} onPress={() => setRating(n)}/>
            )}
          </View>
          <View style={[row,{gap:8,flexWrap:"wrap"}]}>
            <Button variant="outline" label="Xóa bộ lọc" disabled={!activeFilters}
              onPress={() => {setSpecialty("Tất cả");setRating(0);}}/>
            <Button label={"Xem " + visibleDocs.length + " bác sĩ"} onPress={() => setOverlay(null)}/>
          </View>
        </Dialog>
      )}
      {overlay === "bell" && (
        <Dialog title="Thông báo lịch khám" onClose={() => setOverlay(null)}>
          {upcoming.length ? (
            upcoming.map((a) => (
              <Tap
                key={a.id}
                onPress={() => {
                  setOverlay(null);
                  setDetails(a);
                }}
                style={[row, { gap: 10, paddingVertical: 8 }]}
              >
                <IconBox icon={CalendarDays} />
                <View style={{ flex: 1 }}>
                  <T bold={700}>
                    Lịch khám {getDoctor(a.doctor).specialty.toLowerCase()}
                  </T>
                  <T size={13} color={C.muted}>
                    {a.time} · {dayText(a.date, true)} ·{" "}
                    {getDoctor(a.doctor).name}
                  </T>
                </View>
                <ChevronRight size={16} color={C.light} />
              </Tap>
            ))
          ) : (
            <T color={C.muted}>Bạn chưa có thông báo lịch khám.</T>
          )}
        </Dialog>
      )}
      {overlay === "profile" && (
        <Dialog title="Không gian cá nhân" onClose={() => setOverlay(null)}>
          <View style={[row, { gap: 12 }]}>
            <Person name={self.name} size={45} />
            <View>
              <T bold={700}>{self.name}</T>
              <T color={C.muted} size={12}>
                {session.kind === "device"
                  ? "Hồ sơ trên thiết bị"
                  : session.phone || session.email}
              </T>
            </View>
          </View>
          {routes.slice(4).map(link)}
          {width<375 && large && <Button label="Thông báo lịch khám" icon={Bell} variant="soft" onPress={()=>setOverlay("bell")}/>}
          <Button
            label="Trợ giúp & hướng dẫn"
            variant="soft"
            onPress={() => setOverlay("help")}
          />
          <Button
            label="Đăng xuất"
            icon={LogOut}
            variant="outline"
            onPress={() => {
              void signOut().catch(() => {
                setOverlay(null);
                setWarning("Chưa thể đăng xuất. Vui lòng thử lại.");
              });
            }}
          />
        </Dialog>
      )}
      {overlay === "help" && (
        <Dialog title="Hướng dẫn sử dụng" onClose={() => setOverlay(null)}>
          {[
            [
              "Đặt lịch khám",
              "Vào Tìm bác sĩ, lọc theo chuyên khoa hoặc số sao. Chọn Đặt lịch, người khám, ngày và một khung giờ còn trống.",
            ],
            [
              "Lưu hồ sơ ngoại tuyến",
              "Mở Sổ y bạ điện tử, xác thực rồi chọn Thêm hồ sơ. Bạn có thể nhập nội dung đơn thuốc, chụp ảnh trên điện thoại hoặc chọn ảnh có sẵn.",
            ],
            [
              "Gia đình và bảo mật",
              "Thêm người thân ở Hồ sơ gia đình. Sổ y bạ khóa khi bạn rời mục hoặc đưa ứng dụng xuống nền.",
            ],
            [
              "Dữ liệu học tập",
              "Bác sĩ, ảnh minh họa và lịch hẹn khởi tạo là dữ liệu mẫu của đồ án MedCare.",
            ],
          ].map(([title, body]) => (
            <View key={title} style={{ gap: 4 }}>
              <T bold={700}>{title}</T>
              <T size={13} color={C.muted}>
                {body}
              </T>
            </View>
          ))}
        </Dialog>
      )}
    </SafeAreaView>
  );
}
function Workspace(){
 const {session}=useAccount();
 if(session.kind==="account" && session.assistant)return <AssistantWorkspace/>;
 return session.kind==="account" && session.doctorId ? <DoctorWorkspace/> : <Shell/>;
}
export default function App() {
  const [fonts, errorFont] = useFonts({
    InterRegular: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
    InterMedium: require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf"),
    InterBold: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
  });
  if (Platform.OS !== "web" && !fonts && !errorFont)
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: C.bg,
        }}
      >
        <ActivityIndicator color={C.blue} />
      </View>
    );
  return (
    <SafeAreaProvider>
      <ReadingProvider>
        <AccountGate>
          <DirectoryProvider><Workspace /></DirectoryProvider>
        </AccountGate>
      </ReadingProvider>
    </SafeAreaProvider>
  );
}
