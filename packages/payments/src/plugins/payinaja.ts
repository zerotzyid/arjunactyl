import type { PaymentPlugin } from "../plugin";
import { createConfigurableQrisPlugin } from "./mustikapayment";

export const payinajaPlugin: PaymentPlugin = createConfigurableQrisPlugin({
  id: "payinaja",
  name: "Payinaja QRIS",
  description:
    "Plugin QRIS untuk Payinaja dengan Base URL, path endpoint, dan verifikasi callback yang dapat disesuaikan di Admin.",
  defaultBaseUrl: "https://payinaja.com",
  defaultCreatePath: "/api/qris/create",
  defaultStatusPath: "/api/qris/status/{id}",
  docsUrl: "https://payinaja.com",
});
