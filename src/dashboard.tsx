import {useDirectory} from "./directory";
import { Image, View, useWindowDimensions } from "react-native";
import {
  ArrowRight,
  Camera,
  ChevronRight,
  MapPin,
  Pill,
} from "lucide-react-native";
import {
  Appointment,
  dayLong,
  Doctor,


  isScheduled,
  keyOfDay,
  queueText,
  appointmentLabel,
  Page,
} from "./model";
import {
  Avatar,
  Badge,
  Button,
  C,
  DoctorCard,
  IconBox,
  Section,
  specialties,
  T,
  Tap,
  panel,
  row,
} from "./ui";
import { useReading } from "./reading";
import { VaultAction } from "./vault";
type Props = {
  appointments: Appointment[];
  favorites: string[];
  toggle: (id: string) => void;
  book: (d: Doctor) => void;
  detail: (a: Appointment) => void;
  find: (specialty?: string) => void;
  go: (p: Page) => void;
  vault: (a: VaultAction) => void;
  online: boolean;
  refresh: () => void;
};
export function Dashboard(p: Props) {
  const {doctors,getDoctor} = useDirectory();
  const { large } = useReading();
  const { width, fontScale } = useWindowDimensions(),
    mobile = width < 650,
    split = width >= (large ? 1400 : 1200);
  const next = p.appointments.find(isScheduled),
    doc = next ? getDoctor(next.doctor) : null;
  const today = next?.date === keyOfDay();
  const textFirst = mobile && (large || fontScale > 1.25);
  const heroHeight = mobile ? 170 : 216;
  const shortcuts = [
    {
      label: "Lưu kết quả xét nghiệm",
      hint: "Thêm ảnh vào sổ y bạ",
      icon: Camera,
      bg: "#E6F5F0",
      color: "#258B73",
      act: () => p.vault("camera"),
    },
    {
      label: "Đơn thuốc điện tử",
      hint: "Xem đơn thuốc đã lưu",
      icon: Pill,
      bg: "#F0EBFD",
      color: "#8460C0",
      act: () => p.vault("rx"),
    },
  ];
  const upcoming = (
    <View style={[panel, { padding: 17, gap: 13 }]}>
      <View style={[row, { gap: 8 }]}>
        <View
          style={{
            width: 4,
            height: 16,
            borderRadius: 3,
            backgroundColor: C.blue,
          }}
        />
        <T bold={700} size={17}>
          {today ? "Lịch hẹn hôm nay" : "Lịch hẹn sắp tới"}
        </T>
      </View>
      {next && doc ? (
        <>
          <View
            style={[
              row,
              {
                padding: 10,
                gap: 11,
                backgroundColor: "#F0F5FF",
                borderRadius: 11,
              },
            ]}
          >
            <View
              style={{
                alignItems: "center",
                backgroundColor: "white",
                borderRadius: 8,
                minWidth: 44,
                paddingVertical: 3,
                borderWidth: 1,
                borderColor: "#DCE7FF",
              }}
            >
              <T color={C.blue} bold={700} size={10}>
                TH {Number(next.date.slice(5, 7))}
              </T>
              <T color={C.deep} bold={700} size={19} style={{ lineHeight: 23 }}>
                {next.date.slice(-2)}
              </T>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold={700} size={13}>
                {dayLong(next.date).split(",")[0]} · {next.time}
              </T>
              {!!next.queueNumber && <T bold={700} size={17} color={C.deep}>Số thứ tự {queueText(next)}</T>}
              <Badge label={appointmentLabel(next)} dot />
            </View>
          </View>
          <View style={[row, { gap: 9 }]}>
            <Avatar doctor={doc} size={40} />
            <View style={{ flex: 1 }}>
              <T size={13} bold={700}>
                {doc.title}. {doc.name}
              </T>
              <T size={12} color={C.muted}>
                {doc.specialty}
              </T>
            </View>
          </View>
          <View style={[row, { gap: 6 }]}>
            <MapPin size={14} color={C.light} />
            <T size={12} color={C.muted} style={{ flexShrink: 1 }}>
              {doc.clinic}
            </T>
          </View>
          <Button
            variant="outline"
            label="Xem chi tiết lịch hẹn"
            onPress={() => p.detail(next)}
            style={{ alignSelf: "stretch" }}
          />
        </>
      ) : (
        <>
          <T size={13} color={C.muted}>
            {p.online
              ? "Bạn chưa có lịch khám sắp tới."
              : "Kết nối máy chủ để cập nhật lịch khám."}
          </T>
          <Button
            variant="soft"
            label={p.online ? "Tìm bác sĩ" : "Kết nối lại"}
            onPress={() => (p.online ? p.find() : p.refresh())}
          />
        </>
      )}
    </View>
  );
  const quick = (
    <View style={[panel, { padding: 17, gap: 15 }]}>
      <T size={17} bold={700}>
        Truy cập nhanh
      </T>
      {shortcuts.map((s, i) => (
        <Tap
          key={s.label}
          onPress={s.act}
          style={[
            row,
            {
              gap: 10,
              borderTopWidth: i ? 1 : 0,
              borderColor: "#ECF0F5",
              paddingTop: i ? 11 : 0,
            },
          ]}
        >
          <IconBox icon={s.icon} size={38} tint={s.color} bg={s.bg} />
          <View style={{ flex: 1, gap: 1 }}>
            <T size={13} bold={500}>
              {s.label}
            </T>
            <T size={11} color={C.muted}>
              {s.hint}
            </T>
          </View>
          <ChevronRight size={15} color={C.light} />
        </Tap>
      ))}
    </View>
  );
  return (
    <View style={{ gap: mobile ? 20 : 24 }}>
      {!split && today && upcoming}
      <View
        style={{
          minHeight: heroHeight,
          paddingVertical: 22,
          borderRadius: 17,
          overflow: "hidden",
          backgroundColor: "#1646CE",
          justifyContent: "center",
        }}
      >
        {!textFirst && <Image
          accessibilityIgnoresInvertColors
          source={
            mobile
              ? require("../assets/booking-mobile.jpg")
              : require("../assets/booking-banner.jpg")
          }
          resizeMode="stretch"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "100%",
          }}
        />}
        <View
          style={{
            alignItems: "flex-start",
            paddingHorizontal: mobile ? 18 : 30,
            gap: mobile ? 7 : 8,
            width: textFirst ? "100%" : mobile ? "65%" : "64%",
          }}
        >
          <T
            size={mobile ? 21 : 29}
            bold={700}
            color="white"
            style={{ letterSpacing: -0.6 }}
          >
            Đặt lịch khám
          </T>
          <T size={mobile ? 12 : 14} color="#E0EBFF" style={{ maxWidth: 390 }}>
            Chọn bác sĩ và giờ khám phù hợp.
          </T>
          <Button
            variant="white"
            icon={ArrowRight}
            label="Đặt lịch ngay"
            onPress={() => p.find()}
            style={{
              marginTop: 5,
              minHeight: 50,
              paddingVertical: 8,
              paddingHorizontal: 15,
            }}
          />
        </View>
      </View>
      <View
        style={{
          flexDirection: split ? "row" : "column",
          alignItems: "stretch",
          gap: split ? 22 : 20,
        }}
      >
        <View style={{ flex: split ? 1 : undefined, minWidth: 0, gap: 23 }}>
          <View>
            <Section
              title="Khám theo chuyên khoa"
              action="Xem tất cả"
              onPress={() => p.find()}
            />
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              {specialties.map((s) => (
                <Tap
                  key={s.name}
                  onPress={() => p.find(s.name)}
                  style={[
                    panel,
                    {
                      flexGrow: 1,
                      flexBasis: mobile ? (textFirst || width < 360 ? "100%" : "46%") : "30%",
                      flexDirection: "row",
                      minWidth: 0,
                      alignItems: "center",
                      justifyContent: "flex-start",
                      gap: 9,
                      paddingVertical: 13,
                      paddingHorizontal: 12,
                      borderRadius: 12,
                    },
                  ]}
                >
                  <IconBox icon={s.icon} tint={s.color} bg={s.bg} size={42} />
                  <T
                    size={13}
                    bold={500}
                    style={{ textAlign: "left", flex: 1 }}
                  >
                    {s.name}
                  </T>
                </Tap>
              ))}
            </View>
          </View>
          {!split && !today && upcoming}
          <View>
            <Section
              title="Bác sĩ nổi bật"
              action="Xem tất cả"
              onPress={() => p.find()}
            />
            <View style={{ flexDirection: mobile ? "column" : "row", gap: 12 }}>
              {doctors.slice(0, width >= 1570 && !large ? 3 : 2).map((d) => (
                <DoctorCard
                  key={d.id}
                  doctor={d}
                  favorite={p.favorites.includes(d.id)}
                  toggle={() => p.toggle(d.id)}
                  book={() => p.book(d)}
                />
              ))}
            </View>
          </View>
        </View>
        <View
          style={{
            width: split ? (large ? 354 : 316) : "100%",
            gap: 16,
          }}
        >
          {split && upcoming}
          {quick}
        </View>
      </View>
    </View>
  );
}
