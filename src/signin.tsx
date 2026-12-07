import { useCallback, useEffect, useRef, useState, ReactNode } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StatusBar,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowRight,
  BookHeart,
  Eye,
  EyeOff,
  HelpCircle,
  UserRound,
} from "lucide-react-native";
import { readKV, writeKV } from "./local";
import {
  AccountContext,
  apiOrigin,
  authKey,
  deviceSession,
  request,
  savedSession,
  Session,
} from "./session";
import {
  Brand,
  Button,
  C,
  Dialog,
  Field,
  Problem,
  ReadingControl,
  T,
  Tap,
  panel,
  row,
} from "./ui";
import { create } from "zustand";
import { normalizeLoginId } from "../shared/login-id";
import { useReading } from "./reading";

function SignIn({
  enter,
  initialError,
}: {
  enter: (s: Session) => Promise<void>;
  initialError: string;
}) {
  const { width } = useWindowDimensions(),
    wide = width >= 840;
  const { large } = useReading();
  const [register, setRegister] = useState(false),
    [identifier, setIdentifier] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState("");
  const [visible, setVisible] = useState(false),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false),
    [help, setHelp] = useState(false),
    [legacy, setLegacy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    readKV("session")
      .then((v) => {
        if (active) setLegacy(!!v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  function changeMode() {
    setRegister(!register);
    setVisible(false);
    setPassword("");
    setError("");
  }
  async function submit(demo = false) {
    if (pending.current) return;
    if (!demo) {
      if (register && name.trim().length < 2) {
        setError("Vui lòng nhập họ và tên của bạn.");
        return;
      }
      if (!normalizeLoginId(identifier)) {
        setError("Nhập email hoặc số điện thoại hợp lệ, ví dụ 0912 345 678.");
        return;
      }
      if (!password || (register && password.length < 8)) {
        setError(
          register
            ? "Mật khẩu cần ít nhất 8 ký tự."
            : "Vui lòng nhập mật khẩu.",
        );
        return;
      }
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      // Older API versions read email directly for both registration and login.
      const loginId = identifier.includes("@") ? { email: identifier } : { identifier };
      const session = demo
        ? await deviceSession()
        : await request<Session | { kind: "admin"; code: string }>(
            "auth/" + (register ? "register" : "login"),
            "POST",
            register ? { ...loginId, password, name } : { ...loginId, password },
          );
      if (session.kind === "admin") {
        const path = "/admin#code=" + encodeURIComponent(session.code);
        if (Platform.OS === "web") window.location.replace(path);
        else await Linking.openURL(apiOrigin()!.replace(/\/$/, "") + path);
        return;
      }
      await enter(session);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const introPhoto = (
    <View
      style={{
        width: wide ? "46%" : "100%",
        minHeight: wide ? 550 : 160,
        overflow: "hidden",
        backgroundColor: "#DCEAE9",
      }}
    >
      <Image
        accessible={false}
        source={
          wide
            ? require("../assets/family-consultation.jpg")
            : require("../assets/family-consultation-wide.jpg")
        }
        resizeMode="cover"
        style={{ position: "absolute", width: "100%", height: "100%" }}
      />
      {wide && (
        <View
          style={{
            marginTop: "auto",
            padding: 28,
            backgroundColor: "#102E4DEA",
            gap: 8,
          }}
        >
          <BookHeart size={30} color="white" />
          <T size={25} bold={700} color="white">
            Đặt lịch khám và sổ y bạ gia đình
          </T>
        </View>
      )}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <StatusBar barStyle="dark-content" />
      <View
        style={[
          row,
          {
            paddingHorizontal: wide ? 40 : 16,
            minHeight: 72,
            justifyContent: "space-between",
            borderBottomWidth: 1,
            borderColor: C.border,
            gap: 8,
          },
        ]}
      >
        <Brand small={!wide} />
        <View style={[row, { gap: 10 }]}>
          <ReadingControl />
          {wide && (
            <Tap onPress={() => setHelp(true)} style={[row, { gap: 7 }]}>
              <HelpCircle size={20} color={C.deep} />
              <T color={C.deep} bold={500}>
                Trợ giúp
              </T>
            </Tap>
          )}
        </View>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: C.bg }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: wide ? "center" : "flex-start",
            alignItems: "center",
            padding: wide ? 34 : 14,
          }}
        >
          <View
            style={[
              panel,
              {
                width: "100%",
                maxWidth: 1120,
                flexDirection: wide ? "row" : "column",
                overflow: "hidden",
                borderRadius: wide ? 24 : 16,
              },
            ]}
          >
            {(wide || (!large && !register)) && introPhoto}
            <View
              style={{
                flex: wide ? 1 : undefined,
                minWidth: 0,
                padding: wide ? 36 : 18,
                gap: 16,
                justifyContent: "center",
              }}
            >
              <View style={{ gap: 5 }}>
                <T heading size={wide ? 34 : 28} bold={700}>
                  {register ? "Tạo tài khoản" : "Đăng nhập"}
                </T>
                <T color={C.muted}>
                  {register
                    ? "Nhập thông tin để tạo hồ sơ MedCare của bạn."
                    : "Sử dụng tài khoản MedCare của bạn để tiếp tục."}
                </T>
              </View>
              {register && (
                <Field
                  label="Họ và tên"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChangeText={setName}
                  editable={!busy}
                />
              )}
              <Field
                label="Email hoặc số điện thoại"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={254}
                value={identifier}
                onChangeText={setIdentifier}
                editable={!busy}
              />
              <View style={{ gap: 6 }}>
                <T bold={500} size={14}>
                  Mật khẩu
                </T>
                <View style={{ position: "relative" }}>
                  <Field
                    accessibilityLabel="Mật khẩu"
                    secureTextEntry={!visible}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={128}
                    value={password}
                    onChangeText={setPassword}
                    editable={!busy}
                    returnKeyType="done"
                    onSubmitEditing={() => submit()}
                    style={{ paddingRight: 58 }}
                  />
                  <Tap
                    label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    selected={visible}
                    onPress={() => setVisible(!visible)}
                    style={{
                      position: "absolute",
                      top: 2,
                      bottom: 2,
                      right: 4,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {visible ? (
                      <EyeOff size={22} color={C.muted} />
                    ) : (
                      <Eye size={22} color={C.muted} />
                    )}
                  </Tap>
                </View>
              </View>
              <Problem message={error} />
              <Button
                disabled={busy}
                label={
                  busy
                    ? "Đang xử lý…"
                    : register
                      ? "Tạo tài khoản"
                      : "Đăng nhập"
                }
                onPress={() => submit()}
                icon={ArrowRight}
                style={{ alignSelf: "stretch", minHeight: 54 }}
              />
              <View
                style={[
                  row,
                  { gap: 4, flexWrap: "wrap", justifyContent: "center" },
                ]}
              >
                <T color={C.muted}>
                  {register ? "Đã có tài khoản?" : "Chưa có tài khoản?"}
                </T>
                <Tap
                  disabled={busy}
                  onPress={changeMode}
                  style={{ paddingHorizontal: 5, justifyContent: "center" }}
                >
                  <T color={C.deep} bold={700}>
                    {register ? "Đăng nhập ngay" : "Tạo tài khoản"}
                  </T>
                </Tap>
              </View>
              {!register && (
                <View
                  style={{
                    borderTopWidth: 1,
                    borderColor: C.border,
                    paddingTop: 15,
                  }}
                >
                  <Button
                    disabled={busy}
                    label={
                      legacy
                        ? "Mở hồ sơ trên thiết bị"
                        : "Dùng thử với dữ liệu mẫu"
                    }
                    icon={UserRound}
                    variant="outline"
                    onPress={() => submit(true)}
                    style={{ alignSelf: "stretch" }}
                  />
                </View>
              )}
              {!wide && (
                <Tap
                  onPress={() => setHelp(true)}
                  style={[row, { gap: 8, justifyContent: "center" }]}
                >
                  <HelpCircle size={19} color={C.muted} />
                  <T color={C.muted}>Trợ giúp đăng nhập</T>
                </Tap>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {help && (
        <Dialog title="Trợ giúp đăng nhập" onClose={() => setHelp(false)}>
          <T>
            Chọn Tạo tài khoản cho lần đầu sử dụng. Các lần sau, đăng nhập bằng
            email hoặc số điện thoại cùng mật khẩu đã đăng ký. Bác sĩ dùng tài khoản do phòng khám cấp.
          </T>
          <T>
            Để xem dữ liệu từ phiên bản cũ trên máy này, chọn Mở hồ sơ trên
            thiết bị. Sổ y bạ vẫn cần PIN hoặc xác thực sinh trắc học.
          </T>
          <Button label="Đã hiểu" onPress={() => setHelp(false)} />
        </Dialog>
      )}
    </SafeAreaView>
  );
}

const useSessionStore = create<{ session: Session | null }>(() => ({ session: null }));

export function AccountGate({ children }: { children: ReactNode }) {
  const session = useSessionStore(state => state.session);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const revision = useRef(0);
  const apply = useCallback((s: Session | null) => {
    revision.current++;
    useSessionStore.setState({ session: s });
  }, []);
  useEffect(() => {
    let live = true;
    async function restore() {
      const v = ++revision.current;
      try {
        const s = await savedSession();
        if (live && v === revision.current && useSessionStore.getState().session?.token !== s?.token)
          apply(s);
      } catch {
        if (live) setError("Chưa thể đọc phiên đã lưu trên thiết bị.");
      } finally {
        if (live) setLoading(false);
      }
    }
    void restore();
    if (Platform.OS === "web" && typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("medcare-account");
      channel.current.onmessage = restore;
    }
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void restore();
    });
    return () => {
      live = false;
      sub.remove();
      channel.current?.close();
      channel.current = null;
    };
  }, [apply]);
  async function enter(s: Session) {
    await writeKV(authKey, JSON.stringify(s));
    setError("");
    apply(s);
    channel.current?.postMessage("changed");
  }
  const leave = useCallback(
    async (expired = false) => {
      const old = useSessionStore.getState().session;
      if (!old) return;
      const latest = await savedSession();
      if (latest && latest.token !== old.token) {
        apply(latest);
        return;
      }
      await writeKV(authKey, "null");
      apply(null);
      channel.current?.postMessage("changed");
      if (Platform.OS === "web")
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      setError(expired ? "Phiên đã hết hạn. Vui lòng đăng nhập lại." : "");
      if (old.kind === "account" && !expired)
        void request("auth/logout", "POST", undefined, old.token).catch(
          () => {},
        );
    },
    [apply],
  );
  const expired = useCallback(() => {
    if (session && useSessionStore.getState().session?.token === session.token)
      void leave(true).catch(() =>
        setError("Chưa thể đóng phiên trên thiết bị."),
      );
  }, [session, leave]);
  useEffect(() => {
    if (!session || session.kind === "device") return;
    const id = setInterval(() => {
      if (Date.now() >= session.expiresAt) expired();
    }, 30000);
    return () => clearInterval(id);
  }, [session, expired]);
  if (loading)
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color={C.blue} />
      </View>
    );
  if (!session) return <SignIn enter={enter} initialError={error} />;
  return (
    <AccountContext.Provider
      key={session.token}
      value={{ session, signOut: () => leave(false), expired }}
    >
      {children}
    </AccountContext.Provider>
  );
}
