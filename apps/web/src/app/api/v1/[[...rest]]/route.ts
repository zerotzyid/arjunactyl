import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { onError } from "@orpc/server";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { createContext } from "@struxa/api/context";
import { appRouter } from "@struxa/api/routers/index";
import type { NextRequest } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { INSTANCE_SETTINGS_TAG } from "@/lib/instance-settings";
import { withEvlog } from "@/lib/evlog";
import { identifyEvlogUser } from "@/lib/evlog-auth";

const openApiHandler = new OpenAPIHandler(appRouter, {
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
      specGenerateOptions: {
        info: {
          title: "arjunactyl REST API v1",
          version: "1.0.0",
          description:
            "REST API v1 terdokumentasi (OpenAPI) untuk mengelola server, billing/QRIS, saldo, dan akun di arjunactyl.",
        },
      },
      docsPath: "/",
      specPath: "/spec.json",
    }),
  ],
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

async function handleRequest(req: NextRequest) {
  await identifyEvlogUser(req);
  const ctx = await createContext(req);
  ctx.revalidate = () => {
    revalidateTag(INSTANCE_SETTINGS_TAG, "max");
    revalidatePath("/", "layout");
  };

  const result = await openApiHandler.handle(req, {
    prefix: "/api/v1",
    context: ctx,
  });

  if (result.response) return result.response;
  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

export const GET = withEvlog(handleRequest);
export const POST = withEvlog(handleRequest);
export const PUT = withEvlog(handleRequest);
export const PATCH = withEvlog(handleRequest);
export const DELETE = withEvlog(handleRequest);
