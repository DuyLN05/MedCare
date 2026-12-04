import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { readKV, writeKV } from "./local";
const ReadingContext = createContext({
  large: false,
  setLarge: (_value: boolean) => {},
});
export function ReadingProvider({ children }: { children: ReactNode }) {
  const [large, setSize] = useState(false);
  useEffect(() => {
    let live = true;
    readKV("display.large")
      .then((v) => {
        if (live) setSize(v === "true");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  function setLarge(value: boolean) {
    setSize(value);
    void writeKV("display.large", String(value)).catch(() => {});
  }
  return (
    <ReadingContext.Provider value={{ large, setLarge }}>
      {children}
    </ReadingContext.Provider>
  );
}
export const useReading = () => useContext(ReadingContext);
export function readableSize(size: number, large: boolean) {
  const base = size < 12 ? 14 : size < 14 ? 16 : size < 16 ? 17 : size;
  return large ? Math.round(base * 1.2) : base;
}
