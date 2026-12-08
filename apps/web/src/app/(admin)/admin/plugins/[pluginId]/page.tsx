"use client";

import { useParams } from "next/navigation";
import { PluginBridgeView } from "@/components/plugin-bridge-view";

export default function AdminPluginDetailPage() {
  const params = useParams();
  const pluginId = String(params.pluginId ?? "");
  return <PluginBridgeView pluginId={pluginId} scope="admin" />;
}
