import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
  ShieldCheck,
  Star,
  Stethoscope,
  Sun,
  UsersRound,
  X,
} from "lucide-react-native";
import { Dashboard } from "./src/dashboard";
import { Booking, AppointmentDetails } from "./src/booking";
import { Family } from "./src/family";
import { Vault, VaultAction } from "./src/vault";
import { api } from "./src/api";
import { readKV, writeKV } from "./src/local";
import {
  Appointment,
  dayLong,
  dayText,
  defaultMembers,
  Doctor,
  doctors,
  folded,
  getDoctor,
  isUpcoming,
  keyOfDay,
  Member,
  Page,
  shortName,
} from "./src/model";
import {
  Avatar,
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
  specialties,
  T,
  Tap,
  panel,
  row,
} from "./src/ui";

const routes = [
  { id: "home", label: "Tổng quan", short: "Tổng quan", icon: LayoutDashboard },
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
function Shell() {
  const { width } = useWindowDimensions(),
    desktop = width >= 900,
    small = width < 650;
  const [page, setPage] = useState<Page>(initialPage),
    [members, setMembers] = useState<Member[]>(defaultMembers),
    [favorites, setFavorites] = useState<string[]>([]),
    [appointments, setAppointments] = useState<Appointment[]>([]),
    [online, setOnline] = useState(true),
    [hydrated, setHydrated] = useState(false),
    [warning, setWarning] = useState("");
  const [booking, setBooking] = useState<Doctor | null>(null),
    [details, setDetails] = useState<Appointment | null>(null),
    [overlay, setOverlay] = useState<"bell" | "profile" | "help" | null>(null);
  const [query, setQuery] = useState(""),
    [specialty, setSpecialty] = useState("Tất cả"),
    [rating, setRating] = useState(0),
    [listTab, setListTab] = useState("Sắp tới"),
    [vaultAction, setVaultAction] = useState<VaultAction>("all");
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    syncId = useRef(0);
  const [fonts, errorFont] = useFonts({
    InterRegular: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
    InterMedium: require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf"),
    InterBold: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
  });
  function applyList(list: Appointment[]) {
    setAppointments(list);
    setOnline(true);
    writeKV("appointments", JSON.stringify(list)).catch(() =>
      setWarning("Chưa thể lưu bản lịch hẹn ngoại tuyến."),
    );
  }
  async function sync() {
    const run = ++syncId.current;
    try {
      const list = await api<Appointment[]>("session", "POST");
      if (run === syncId.current) applyList(list);
    } catch {
      if (run === syncId.current) setOnline(false);
    }
  }
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [m, f, a] = await Promise.all(
          ["members", "favorites", "appointments"].map(readKV),
        );
        if (!mounted) return;
        if (m) setMembers(JSON.parse(m));
        if (f) setFavorites(JSON.parse(f));
        if (a) setAppointments(JSON.parse(a));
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
    if (page === "appointments" && hydrated) void sync();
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
      .then(() => writeKV("favorites", JSON.stringify(next)))
      .catch(() => setWarning("Chưa thể lưu danh sách bác sĩ yêu thích."));
  }
  const upcoming = appointments.filter(isUpcoming),
    self = members.find((m) => m.id === "self") || defaultMembers[0],
    route = routes.find((r) => r.id === page)!;
  function link(r: (typeof routes)[number]) {
    const active = page === r.id;
    return (
      <Tap
        key={r.id}
        onPress={() => nav(r.id)}
        style={[
          row,
          {
            gap: 12,
            minHeight: 43,
            paddingHorizontal: 13,
            borderRadius: 9,
            backgroundColor: active ? "#E9F1FF" : "transparent",
          },
        ]}
      >
        <r.icon
          size={19}
          strokeWidth={active ? 2.3 : 1.8}
          color={active ? C.blue : C.muted}
        />
        <T
          size={13}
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
  if (!fonts && !errorFont)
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
  const visibleDocs = doctors.filter((d) =>
    page === "favorites"
      ? favorites.includes(d.id)
      : (specialty === "Tất cả" || d.specialty === specialty) &&
        d.rating >= rating &&
        folded([d.name, d.specialty, d.clinic].join(" ")).includes(
          folded(query),
        ),
  );
  const visibleAppointments = appointments.filter((a) =>
    listTab === "Sắp tới"
      ? isUpcoming(a)
      : listTab === "Đã hủy"
        ? a.status === "cancelled"
        : a.status === "confirmed" && !isUpcoming(a),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, flexDirection: "row" }}>
        {desktop && (
          <View
            style={{
              width: width >= 1450 ? 235 : 211,
              backgroundColor: "white",
              borderRightWidth: 1,
              borderColor: C.border,
              paddingHorizontal: 15,
              paddingTop: 25,
              paddingBottom: 18,
            }}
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
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, backgroundColor: C.bg }}>
          <View
            style={[
              row,
              {
                backgroundColor: "white",
                height: desktop ? 65 : 57,
                paddingHorizontal: desktop ? 29 : 16,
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
            <View style={[row, { gap: desktop ? 16 : 10 }]}>
              <Tap
                label="Thông báo"
                onPress={() => setOverlay("bell")}
                style={{ padding: 5 }}
              >
                <Bell size={19} color={C.muted} />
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
              </Tap>
              <View
                style={{ height: 23, width: 1, backgroundColor: C.border }}
              />
              <Tap
                label="Tài khoản cá nhân"
                onPress={() => setOverlay("profile")}
                style={[row, { gap: 8 }]}
              >
                <Person name={self.name} size={32} />
                {desktop && (
                  <T bold={500} size={12}>
                    {shortName(self.name)}
                  </T>
                )}
                <ChevronDown size={13} color={C.muted} />
              </Tap>
            </View>
          </View>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: small ? 16 : width < 1150 ? 23 : 30,
              paddingTop: small ? 20 : 24,
              paddingBottom: 35,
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
                    <View style={[panel, { padding: 16, gap: 14 }]}>
                      <View
                        style={[
                          row,
                          {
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
                          placeholder="Tên bác sĩ, chuyên khoa hoặc cơ sở khám"
                          placeholderTextColor={C.light}
                          value={query}
                          onChangeText={setQuery}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            paddingVertical: 12,
                            fontFamily: "InterRegular",
                            fontSize: 14,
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
                      <View style={[row, { flexWrap: "wrap", gap: 6 }]}>
                        {["Tất cả", ...specialties.map((s) => s.name)].map(
                          (s) => (
                            <Chip
                              key={s}
                              selected={s === specialty}
                              label={s}
                              onPress={() => setSpecialty(s)}
                            />
                          ),
                        )}
                      </View>
                      <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
                        <Star size={15} color="#DE9C28" />
                        <T size={12} color={C.muted}>
                          Đánh giá
                        </T>
                        {[0, 4.8, 4.9].map((n) => (
                          <Chip
                            key={n}
                            label={n ? n.toFixed(1) + " trở lên" : "Mọi mức"}
                            selected={rating === n}
                            onPress={() => setRating(n)}
                          />
                        ))}
                      </View>
                    </View>
                  )}
                  <T size={14} bold={700}>
                    {visibleDocs.length} bác sĩ
                    {page === "favorites" ? " đã lưu" : " phù hợp"}
                  </T>
                  <View
                    style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}
                  >
                    {visibleDocs.map((d) => (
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
                  <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
                    {["Sắp tới", "Đã qua", "Đã hủy"].map((t) => (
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
                  {visibleAppointments.map((a) => {
                    const d = getDoctor(a.doctor);
                    return (
                      <Tap
                        key={a.id}
                        onPress={() => setDetails(a)}
                        style={[panel, row, { padding: 17, gap: 11 }]}
                      >
                        <Avatar doctor={d} size={48} />
                        <View style={{ flex: 1, gap: 3 }}>
                          <T bold={700}>
                            {d.title}. {d.name}
                          </T>
                          <T size={12} color={C.muted}>
                            {d.specialty} ·{" "}
                            {members.find((m) => m.id === a.member)?.name}
                          </T>
                          <T size={13} color={C.blue} bold={500}>
                            {a.time} · {dayText(a.date, true)}
                          </T>
                        </View>
                        <ChevronRight color={C.light} size={18} />
                      </Tap>
                    );
                  })}
                  {visibleAppointments.length === 0 && (
                    <Empty
                      icon={CalendarDays}
                      title="Chưa có lịch hẹn trong mục này"
                    />
                  )}
                  <Button
                    label="Đặt lịch khám mới"
                    icon={ArrowRight}
                    onPress={() => find()}
                  />
                </>
              )}
              {page === "family" && (
                <Family
                  members={members}
                  save={async (list) => {
                    await writeKV("members", JSON.stringify(list));
                    setMembers(list);
                  }}
                />
              )}
              {page === "records" && (
                <Vault
                  key={vaultAction}
                  members={members}
                  action={vaultAction}
                />
              )}
            </View>
          </ScrollView>
          {!desktop && (
            <View
              style={[
                row,
                {
                  justifyContent: "space-around",
                  backgroundColor: "white",
                  borderTopWidth: 1,
                  borderColor: C.border,
                  paddingTop: 6,
                  paddingBottom: 6,
                },
              ]}
            >
              {routes.slice(0, 5).map((r) => (
                <Tap
                  key={r.id}
                  onPress={() => nav(r.id)}
                  style={{
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    minHeight: 42,
                    flex: 1,
                  }}
                >
                  <r.icon size={19} color={page === r.id ? C.blue : C.light} />
                  <T
                    size={10}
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
      {details && (
        <AppointmentDetails
          item={details}
          members={members}
          close={() => setDetails(null)}
          onChange={applyList}
        />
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
                Hồ sơ cá nhân
              </T>
            </View>
          </View>
          {routes.slice(4).map(link)}
          <Button
            label="Trợ giúp & hướng dẫn"
            variant="soft"
            onPress={() => setOverlay("help")}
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
export default function App() {
  return (
    <SafeAreaProvider>
      <Shell />
    </SafeAreaProvider>
  );
}
