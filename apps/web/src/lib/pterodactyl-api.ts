import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { nodes } from "@struxa/db";
import { safeDecrypt } from "@struxa/api/lib/crypto";
import { pteroError, pteroJson } from "@struxa/api/lib/api-auth";

export type ListQuery = {
  page: number;
  perPage: number;
  include: Set<string>;
  filter: Record<string, string>;
};

export function parseListQuery(req: NextRequest): ListQuery {
  const sp = req.nextUrl.searchParams;
  const pageRaw = Number(sp.get("page") ?? "1");
  const perPageRaw = Number(sp.get("per_page") ?? "50");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const perPage = Number.isFinite(perPageRaw)
    ? Math.min(100, Math.max(1, Math.floor(perPageRaw)))
    : 50;

  const includeParam = sp.get("include") ?? "";
  const include = new Set(
    includeParam
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

  const filter: Record<string, string> = {};
  for (const [k, v] of sp.entries()) {
    const match = /^filter\[([^\]]+)\]$/.exec(k);
    if (match?.[1] && v !== "") {
      filter[match[1]] = v;
    }
  }

  return { page, perPage, include, filter };
}

export function fractalItem(
  object: string,
  attributes: Record<string, unknown>,
  relationships?: Record<string, unknown>,
) {
  if (relationships && Object.keys(relationships).length > 0) {
    return { object, attributes: { ...attributes, relationships } };
  }
  return { object, attributes };
}

export function fractalList<T extends Record<string, unknown>>(
  allItems: T[],
  query: ListQuery,
  baseUrl?: string,
) {
  const total = allItems.length;
  const totalPages = Math.max(1, Math.ceil(total / query.perPage));
  const currentPage = Math.min(query.page, totalPages);
  const start = (currentPage - 1) * query.perPage;
  const data = allItems.slice(start, start + query.perPage);

  const links: Record<string, string | null> = {};
  if (baseUrl) {
    links.previous = currentPage > 1 ? `${baseUrl}?page=${currentPage - 1}` : null;
    links.next = currentPage < totalPages ? `${baseUrl}?page=${currentPage + 1}` : null;
  }

  return {
    object: "list",
    data,
    meta: {
      pagination: {
        total,
        count: data.length,
        per_page: query.perPage,
        current_page: currentPage,
        total_pages: totalPages,
        links,
      },
    },
  };
}

export function pteroValidationError(field: string, detail: string, rule = "validation") {
  return NextResponse.json(
    {
      errors: [
        {
          code: "ValidationException",
          status: "422",
          detail,
          meta: { rule, source_field: field },
        },
      ],
    },
    { status: 422 },
  );
}

export function pteroNoContent() {
  return new NextResponse(null, { status: 204 });
}

export async function readJsonBody<T = Record<string, unknown>>(req: NextRequest): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export async function wingsHttp(
  node: typeof nodes.$inferSelect,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const token = safeDecrypt(node.token);
  const url = `${node.scheme}://${node.fqdn}:${node.daemonListen}${path}`;
  return fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
}

export function buildClientPermissionsMap() {
  return {
    object: "system_permissions",
    attributes: {
      permissions: {
        websocket: {
          description: "WebSocket access for server console and stats.",
          keys: { connect: "Connect to server websocket." },
        },
        control: {
          description: "Power control and console commands.",
          keys: {
            console: "Send console commands.",
            start: "Start server.",
            stop: "Stop server.",
            restart: "Restart server.",
          },
        },
        user: {
          description: "Manage server subusers.",
          keys: {
            create: "Create subuser.",
            read: "View subusers.",
            update: "Update subuser permissions.",
            delete: "Delete subuser.",
          },
        },
        file: {
          description: "Manage server files.",
          keys: {
            create: "Create files and directories.",
            read: "List and read files.",
            "read-content": "Read file contents.",
            update: "Edit and rename files.",
            delete: "Delete files.",
            archive: "Compress and extract archives.",
            sftp: "Access files via SFTP.",
          },
        },
        backup: {
          description: "Manage server backups.",
          keys: {
            create: "Create backups.",
            read: "View backups.",
            delete: "Delete backups.",
            download: "Download backups.",
            restore: "Restore backups.",
          },
        },
        allocation: {
          description: "Manage server network allocations.",
          keys: {
            read: "View allocations.",
            create: "Assign allocations.",
            update: "Set primary allocation or notes.",
            delete: "Unassign allocations.",
          },
        },
        startup: {
          description: "Manage server startup variables.",
          keys: {
            read: "View startup configuration.",
            update: "Update startup variables.",
            "docker-image": "Change docker image.",
          },
        },
        database: {
          description: "Manage server databases.",
          keys: {
            create: "Create databases.",
            read: "View databases.",
            update: "Rotate database password.",
            delete: "Delete databases.",
            view_password: "View database password.",
          },
        },
        schedule: {
          description: "Manage server schedules and tasks.",
          keys: {
            create: "Create schedules.",
            read: "View schedules.",
            update: "Modify schedules.",
            delete: "Delete schedules.",
          },
        },
        settings: {
          description: "Manage server settings.",
          keys: {
            rename: "Rename server.",
            reinstall: "Reinstall server.",
          },
        },
        activity: {
          description: "View server activity logs.",
          keys: { read: "Read activity log." },
        },
      },
    },
  };
}

export { pteroError, pteroJson };
