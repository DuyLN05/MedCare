import { registerRootComponent } from "expo";
import App from "./App";
registerRootComponent(App);
if (
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  !__DEV__
) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
