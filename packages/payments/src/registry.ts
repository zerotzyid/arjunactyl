import type { PaymentPlugin, PaymentPluginMetadata } from "./plugin";
import { midtransPlugin } from "./plugins/midtrans";
import { pixpayzPlugin } from "./plugins/pixpayz";
import { takoPlugin } from "./plugins/tako";
import { mustikaPaymentPlugin } from "./plugins/mustikapayment";
import { payinajaPlugin } from "./plugins/payinaja";

const pluginRegistry = new Map<string, PaymentPlugin>();

export function registerPaymentPlugin(plugin: PaymentPlugin): void {
  pluginRegistry.set(plugin.id, plugin);
}

export function getPaymentPlugin(id: string): PaymentPlugin | undefined {
  return pluginRegistry.get(id);
}

export function listPaymentPlugins(): PaymentPlugin[] {
  return Array.from(pluginRegistry.values());
}

export function listPaymentPluginMetadata(): PaymentPluginMetadata[] {
  return listPaymentPlugins().map(
    ({ id, name, description, kind, currencies, docsUrl, configFields }) => ({
      id,
      name,
      description,
      kind,
      currencies,
      docsUrl,
      configFields,
    }),
  );
}

// Built-in Indonesian QRIS plugins (ready to enable from Admin -> Billing -> Gateways)
registerPaymentPlugin(midtransPlugin);
registerPaymentPlugin(pixpayzPlugin);
registerPaymentPlugin(takoPlugin);
registerPaymentPlugin(mustikaPaymentPlugin);
registerPaymentPlugin(payinajaPlugin);
