import React, { useEffect } from "react";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {
  View,
  Text,
  Pressable,
  Image,
  Modal,
  ScrollView,
  TextInput,
  Platform,
  useWindowDimensions,
  KeyboardAvoidingView,
  TextStyle,
  ViewStyle,
  TextInputProps,
  StyleProp,
  StyleSheet,
} from "react-native";
import {
  Activity,
  Bone,
  Ear,
  Scissors,
  Wind,
  CaseSensitive,
  ArrowRight,
  Baby,
  BadgeCheck,
  ChevronRight,
  Eye,
  Heart,
  HeartPulse,
  Hospital,
  ScanFace,
  Star,
  Stethoscope,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { readableSize, useReading } from "./reading";
import Svg, { Path } from "react-native-svg";
import { Doctor, initials } from "./model";

export const C = {
  bg: "#F6F8FC",
  paper: "#FFFFFF",
  ink: "#142746",
  muted: "#465C74",
  light: "#586E85",
  blue: "#2363DB",
  deep: "#1F51BB",
  pale: "#EAF1FF",
  border: "#E0E7F0",
  green: "#16835D",
};
export const row: ViewStyle = { flexDirection: "row", alignItems: "center" };
export const panel: ViewStyle = {
  backgroundColor: C.paper,
  borderColor: C.border,
  borderWidth: 1,
  borderRadius: 16,
};
export function T({
  children,
  size = 16,
  bold = 400,
  color = C.ink,
  style,
  lines,
  heading = false,
}: {
  children: React.ReactNode;
  size?: number;
  bold?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
  lines?: number;
  heading?: boolean;
}) {
  const { large } = useReading();
  const fontSize = readableSize(size, large);
  return (
    <Text
      accessibilityRole={heading ? "header" : undefined}
      numberOfLines={lines}
      style={[
        {
          fontFamily:
            bold >= 700
              ? "InterBold"
              : bold >= 500
                ? "InterMedium"
                : "InterRegular",
          fontSize,
          color,
          lineHeight: Math.round(fontSize * 1.45),
          letterSpacing: size >= 22 ? -0.8 : -0.15,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Tap({
  onPress,
  children,
  style,
  label,
  disabled = false,
  selected,
}: {
  onPress: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
}) {
  const layout = StyleSheet.flatten(style);
  const [focused, setFocused] = React.useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled, selected }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed, hovered }: any) => [
        {
          justifyContent:
            layout?.flexDirection === "row" ? undefined : "center",
        },
        style,
        {
          minHeight: Math.max(
            48,
            typeof layout?.minHeight === "number" ? layout.minHeight : 0,
          ),
          minWidth: Math.max(
            48,
            typeof layout?.minWidth === "number" ? layout.minWidth : 0,
          ),
        },
        focused && {
          outlineColor: C.deep,
          outlineStyle: "solid",
          outlineWidth: 2,
          outlineOffset: 1,
        },
        hovered && !disabled && { opacity: 0.83 },
        pressed && { opacity: 0.7 },
        disabled && { opacity: 0.48 },
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Button({
  label,
  onPress,
  icon: Icon,
  variant = "blue",
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  variant?: "blue" | "soft" | "white" | "outline" | "danger";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  let bg =
      variant === "blue"
        ? C.blue
        : variant === "soft"
          ? C.pale
          : variant === "danger"
            ? "#FFF0EE"
            : "#fff",
    fg =
      variant === "blue" ? "#fff" : variant === "danger" ? "#B63838" : C.blue;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      style={[
        row,
        {
          gap: 8,
          justifyContent: "center",
          alignSelf: "flex-start",
          paddingHorizontal: 16,
          paddingVertical: 10,
          minHeight: 52,
          borderRadius: 9,
          backgroundColor: bg,
          borderWidth: variant === "outline" ? 1 : 0,
          borderColor: "#8CA8C9",
        },
        style,
      ]}
    >
      <T
        bold={700}
        size={16}
        color={fg}
        style={{ flexShrink: 1, textAlign: "center" }}
      >
        {label}
      </T>
      {Icon && <Icon size={20} color={fg} strokeWidth={2} />}
    </Tap>
  );
}
export function IconBox({
  icon: Icon,
  tint = C.blue,
  bg = C.pale,
  size = 42,
}: {
  icon: LucideIcon;
  tint?: string;
  bg?: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.29),
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon size={Math.round(size * 0.49)} strokeWidth={1.9} color={tint} />
    </View>
  );
}
export function Brand({ small = false }: { small?: boolean }) {
  return (
    <View style={[row, { gap: 10 }]}>
      <View
        style={{
          width: small ? 34 : 40,
          height: small ? 34 : 40,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: C.blue,
        }}
      >
        <Svg width={29} height={29} viewBox="0 0 32 32">
          <Path
            d="M16 26C12 23 4 17 4 11.5 4 5 12 3 16 9 20 3 28 5 28 11.5c0 6-8 12-12 14.5Z"
            fill="white"
          />
          <Path
            d="M4 15h6l2.5-4.5 3.3 10 3-7 2 2H28"
            fill="none"
            stroke={C.blue}
            strokeWidth="2.1"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      </View>
      <T size={small ? 22 : 26} bold={700} style={{ letterSpacing: -1.2 }}>
        Med
        <T
          size={small ? 22 : 26}
          bold={700}
          color={C.blue}
          style={{ letterSpacing: -1.2 }}
        >
          Care
        </T>
      </T>
    </View>
  );
}
export function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  disabled?: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      selected={selected}
      disabled={disabled}
      style={{
        justifyContent: "center",
        paddingVertical: 8,
        paddingHorizontal: 13,
        borderRadius: 10,
        backgroundColor: selected ? C.pale : "#fff",
        borderWidth: 1,
        borderColor: selected ? "#AAC5FF" : C.border,
      }}
    >
      <T size={12} bold={500} color={selected ? C.deep : C.muted}>
        {label}
      </T>
    </Tap>
  );
}
export function Badge({
  label,
  color = C.green,
  bg = "#E9F8F0",
  dot = false,
}: {
  label: string;
  color?: string;
  bg?: string;
  dot?: boolean;
}) {
  return (
    <View
      style={[
        row,
        {
          alignSelf: "flex-start",
          gap: 5,
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: 6,
          backgroundColor: bg,
        },
      ]}
    >
      {dot && (
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: color,
          }}
        />
      )}
      <T size={10} bold={700} color={color}>
        {label}
      </T>
    </View>
  );
}
export function Section({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View
      style={[
        row,
        { justifyContent: "space-between", gap: 9, marginBottom: 13 },
      ]}
    >
      <T heading size={19} bold={700} style={{ flexShrink: 1 }}>
        {title}
      </T>
      {action && onPress && (
        <Tap onPress={onPress} style={[row, { gap: 4, paddingVertical: 4 }]}>
          <T size={12} bold={500} color={C.blue}>
            {action}
          </T>
          <ArrowRight size={14} color={C.blue} />
        </Tap>
      )}
    </View>
  );
}
export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...input } = props;
  const { large } = useReading();
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <T bold={500} size={13}>
          {label}
        </T>
      )}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={C.light}
        {...input}
        style={[
          {
            borderWidth: 1,
            borderColor: "#8498AF",
            borderRadius: 9,
            paddingHorizontal: 12,
            paddingVertical: 10,
            backgroundColor: "white",
            fontSize: readableSize(17, large),
            fontFamily: "InterRegular",
            color: C.ink,
            minHeight: 54,
          },
          style,
        ]}
      />
    </View>
  );
}
export function Problem({ message }: { message: string }) {
  return message ? (
    <View
      accessibilityLiveRegion="polite"
      style={{ padding: 11, borderRadius: 9, backgroundColor: "#FFF0ED" }}
    >
      <T size={13} color="#A83B30">
        {message}
      </T>
    </View>
  ) : null;
}
export function Empty({
  title,
  body,
  icon: Icon = Activity,
}: {
  title: string;
  body?: string;
  icon?: LucideIcon;
}) {
  return (
    <View style={[panel, { alignItems: "center", gap: 8, padding: 28 }]}>
      <IconBox icon={Icon} />
      <T size={16} bold={700} style={{ textAlign: "center" }}>
        {title}
      </T>
      {body && (
        <T size={13} color={C.muted} style={{ textAlign: "center" }}>
          {body}
        </T>
      )}
    </View>
  );
}
export function Dialog({
  title,
  onClose,
  children,
  corner = false,
  footer,
  maxWidth,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  corner?: boolean;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{
          flex: 1,
          backgroundColor: "#14284666",
          alignItems: corner ? "flex-end" : "center",
          justifyContent: corner || width < 600 ? "flex-end" : "center",
          padding: corner ? 12 : width < 600 ? 0 : 22,
          ...(corner && {paddingBottom:insets.bottom+12, paddingRight:insets.right+12}),
        }}
      >
        <View
          accessibilityViewIsModal
          style={[
            panel,
            {
              width: "100%",
              maxWidth: maxWidth ?? (corner ? 390 : 530),
              maxHeight: height * (width < 600 ? 0.92 : 0.88),
              padding: width < 600 ? 19 : 24,
              gap: 16,
              ...(footer && width < 600 ? {paddingBottom:Math.max(insets.bottom,14)} : {}),
              borderBottomLeftRadius: width < 600 && !corner ? 0 : 16,
              borderBottomRightRadius: width < 600 && !corner ? 0 : 16,
            },
          ]}
        >
          <View style={[row, { justifyContent: "space-between", gap: 10 }]}>
            <T heading size={20} bold={700} style={{ flexShrink: 1 }}>
              {title}
            </T>
            <Tap
              label="Đóng"
              onPress={onClose}
              style={{
                padding: 6,
                alignItems: "center",
                backgroundColor: C.bg,
                borderRadius: 24,
              }}
            >
              <X size={19} color={C.muted} />
            </Tap>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14, paddingBottom: 8 }}
          >
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const photos = [
  null,
  require("../assets/doctor-1.jpg"),
  require("../assets/doctor-2.jpg"),
  require("../assets/doctor-3.jpg"),
  require("../assets/doctor-4.jpg"),
];
export function Avatar({
  doctor,
  size = 54,
}: {
  doctor: Doctor;
  size?: number;
}) {
  return doctor.imageUrl || doctor.photo ? (
    <Image
      accessibilityLabel={"Ảnh " + doctor.name}
      source={doctor.imageUrl ? {uri:doctor.imageUrl} : photos[doctor.photo]}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: C.pale,
      }}
    />
  ) : (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: C.pale,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <T bold={700} color={C.blue}>
        {initials(doctor.name)}
      </T>
    </View>
  );
}
export function Person({
  name,
  size = 36,
  index = 0,
}: {
  name: string;
  size?: number;
  index?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: index % 2 ? "#F4E9FC" : "#DDEBFE",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T
        size={Math.round(size * 0.34)}
        bold={700}
        color={index % 2 ? "#8953A5" : "#316AB3"}
      >
        {initials(name)}
      </T>
    </View>
  );
}
export function DoctorCard({
  doctor: d,
  favorite,
  toggle,
  book,
}: {
  doctor: Doctor;
  favorite: boolean;
  toggle: () => void;
  book: () => void;
}) {
  return (
    <View style={[panel, { padding: 16, gap: 13, flex: 1 }]}>
      <View style={[row, { gap: 12, alignItems: "center" }]}>
        <View>
          {d.imageUrl || d.photo ? (
            <Image
              source={d.imageUrl ? {uri:d.imageUrl} : photos[d.photo]}
              style={{ width: 72, height: 79, borderRadius: 11 }}
            />
          ) : (
            <Avatar doctor={d} size={68} />
          )}
          <View
            style={{
              position: "absolute",
              right: -3,
              bottom: -3,
              backgroundColor: "white",
              borderRadius: 10,
            }}
          >
            <BadgeCheck size={18} color="white" fill={C.blue} />
          </View>
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <Badge label={d.specialty} color={C.deep} bg={C.pale} />
          <T bold={700} size={15}>
            {d.title}. {d.name}
          </T>
        </View>
        <Tap
          label={(favorite ? "Bỏ lưu " : "Lưu ") + d.name}
          onPress={toggle}
          selected={favorite}
          style={{
            alignSelf: "flex-start",
            alignItems: "center",
            padding: 5,
            borderWidth: 1,
            borderRadius: 16,
            borderColor: C.border,
          }}
        >
          <Heart
            size={21}
            color={favorite ? "#D25E72" : C.light}
            fill={favorite ? "#D25E72" : "none"}
          />
        </Tap>
      </View>
      <View style={{ gap: 6 }}>
        <View style={[row, { gap: 6 }]}>
          <Hospital size={15} color={C.light} />
          <T size={12} color={C.muted} style={{ flexShrink: 1 }}>
            {d.clinic}
          </T>
        </View>
        <View style={[row, { gap: 6 }]}>
          <Stethoscope size={15} color={C.light} />
          <T size={12} color={C.muted}>
            {d.years} năm kinh nghiệm
          </T>
        </View>
      </View>
      <View
        style={[
          row,
          {
            borderTopWidth: 1,
            borderColor: C.border,
            paddingTop: 11,
            justifyContent: "space-between",
            gap: 4,
          },
        ]}
      >
        <View style={[row, { gap: 4 }]}>
          <Star size={14} color="#EFAD38" fill="#EFAD38" />
          <T size={12} bold={700}>
            {d.rating.toFixed(1)}
          </T>
          <T size={11} color={C.muted}>
            ({d.reviews})
          </T>
        </View>
        <Tap
          onPress={book}
          style={[
            row,
            {
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 7,
              backgroundColor: C.pale,
            },
          ]}
        >
          <T size={12} bold={700} color={C.blue}>
            Đặt lịch
          </T>
          <ChevronRight color={C.blue} size={13} />
        </Tap>
      </View>
    </View>
  );
}
function Tooth({ size, color, strokeWidth }: any) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 5c-3-2.2-7.7-2.6-8.5 2.1-.7 3.6 1.3 6.3 2.3 10 .9 3.8 2.2 4.7 3.3 1.3.6-1.8.9-4.5 2.9-4.5s2.4 2.7 3 4.5c1 3.4 2.5 2.5 3.3-1.3 1-3.7 3.1-6.4 2.3-10C19.8 2.5 15.1 3 12 5Zm0 0 2.2 1.6"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}
export const specialties = [
  { name: "Ngoại tổng quát", icon: Scissors, color: "#3973A3", bg: "#E5F2FC" },
  { name: "Sản phụ khoa", icon: Baby, color: "#985D83", bg: "#F8EDF4" },
  { name: "Tai mũi họng", icon: Ear, color: "#517CAD", bg: "#EAF1FA" },
  { name: "Cơ xương khớp", icon: Bone, color: "#976A38", bg: "#FAF0E3" },
  { name: "Tiêu hóa", icon: Activity, color: "#498370", bg: "#E4F2ED" },
  { name: "Hô hấp", icon: Wind, color: "#3D8299", bg: "#E5F4F8" },
  { name: "Nội tổng quát", icon: Stethoscope, color: "#3875D3", bg: "#E8F1FF" },
  { name: "Tim mạch", icon: HeartPulse, color: "#E66B74", bg: "#FFF0F0" },
  { name: "Nhi khoa", icon: Baby, color: "#BD8B25", bg: "#FFF5D9" },
  { name: "Da liễu", icon: ScanFace, color: "#8D69C3", bg: "#F3ECFF" },
  { name: "Nhãn khoa", icon: Eye, color: "#318E84", bg: "#E3F6F0" },
  {
    name: "Răng hàm mặt",
    icon: Tooth as LucideIcon,
    color: "#498DAF",
    bg: "#E6F4FB",
  },
];

export function ReadingControl({ compact = false }: { compact?: boolean }) {
  const { large, setLarge } = useReading(),
    [open, setOpen] = React.useState(false);
  return (
    <>
      <Tap
        label="Cỡ chữ"
        onPress={() => setOpen(true)}
        style={[
          row,
          {
            gap: 6,
            justifyContent: "center",
            paddingHorizontal: compact ? 4 : 11,
            borderRadius: 10,
            borderWidth: compact ? 0 : 1,
            borderColor: C.border,
          },
        ]}
      >
        <CaseSensitive size={24} color={C.deep} />
        {!compact && (
          <T size={13} color={C.deep} bold={500}>
            Cỡ chữ
          </T>
        )}
      </Tap>
      {open && (
        <Dialog title="Cỡ chữ" onClose={() => setOpen(false)}>
          <T>Chọn cỡ chữ dễ đọc với bạn.</T>
          {[false, true].map((value) => (
            <Chip
              key={String(value)}
              label={value ? "Chữ lớn" : "Tiêu chuẩn"}
              selected={large === value}
              onPress={() => setLarge(value)}
            />
          ))}
          <Button label="Xong" onPress={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}
