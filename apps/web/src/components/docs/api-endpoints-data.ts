export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface EndpointDoc {
  method: Method;
  path: string;
  summary: string;
  body?: string;
  result: string;
}

export interface ApiSection {
  id: string;
  title: string;
  auth: string;
  description: string;
  curlExample: string;
  endpoints: EndpointDoc[];
}

const USER_OBJ = `{
  "object": "user",
  "attributes": {
    "id": "usr_01J9X",
    "external_id": "ext-101",
    "uuid": "7b6b2f10-8a11-4c22-9f21-10a2b3c4d5e6",
    "username": "user01",
    "email": "user@contoh.id",
    "first_name": "User",
    "last_name": "Satu",
    "language": "id",
    "root_admin": false,
    "2fa": false,
    "created_at": "2026-12-08T02:00:00.000Z"
  }
}`;

const NODE_OBJ = `{
  "object": "node",
  "attributes": {
    "id": "node_01",
    "uuid": "a4c1d2e3-1122-3344-5566-77889900aabb",
    "public": true,
    "name": "Node-01",
    "location_id": "loc_id_jkt",
    "fqdn": "node.contoh.id",
    "scheme": "https",
    "memory": 8192,
    "disk": 51200,
    "daemon_listen": 8080,
    "daemon_sftp": 2022
  }
}`;

const LOCATION_OBJ = `{
  "object": "location",
  "attributes": {
    "id": "loc_id_jkt",
    "short": "id-jkt",
    "long": "Jakarta, Indonesia",
    "created_at": "2026-12-08T02:00:00.000Z"
  }
}`;

const NEST_OBJ = `{
  "object": "nest",
  "attributes": {
    "id": "nest_mc",
    "uuid": "c1d2e3f4-1234-5678-90ab-cdef12345678",
    "author": "support@pterodactyl.io",
    "name": "Minecraft",
    "description": "Minecraft Java & Bedrock"
  }
}`;

const EGG_OBJ = `{
  "object": "egg",
  "attributes": {
    "id": "egg_paper",
    "uuid": "d2e3f4a5-1234-5678-90ab-cdef12345678",
    "nest": "nest_mc",
    "name": "Paper",
    "docker_image": "ghcr.io/pterodactyl/yolks:java_21",
    "startup": "java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}"
  }
}`;

const APP_SERVER_OBJ = `{
  "object": "server",
  "attributes": {
    "id": "srv_01",
    "external_id": "ext-srv-01",
    "uuid": "e3f4a5b6-1234-5678-90ab-cdef12345678",
    "identifier": "a1b2c3d4",
    "name": "bot-01",
    "suspended": false,
    "limits": { "memory": 1024, "swap": 0, "disk": 5120, "io": 500, "cpu": 100 },
    "user": "usr_01J9X",
    "node": "node_01",
    "egg": "egg_paper"
  }
}`;

const DATABASE_OBJ = `{
  "object": "server_database",
  "attributes": {
    "id": "db_01",
    "host": { "address": "127.0.0.1", "port": 3306 },
    "name": "s1_main",
    "username": "u1_main",
    "remote": "%",
    "max_connections": 0
  }
}`;

const CLIENT_SERVER_OBJ = `{
  "object": "server",
  "attributes": {
    "identifier": "a1b2c3d4",
    "uuid": "e3f4a5b6-1234-5678-90ab-cdef12345678",
    "name": "bot-01",
    "node": "Node-01",
    "is_owner": true,
    "is_suspended": false,
    "limits": { "memory": 1024, "disk": 5120, "cpu": 100 },
    "status": "running"
  }
}`;

const SCHEDULE_OBJ = `{
  "object": "server_schedule",
  "attributes": {
    "id": "sch_01",
    "name": "Auto Restart Harian",
    "cron": { "minute": "0", "hour": "4", "day_of_week": "*", "day_of_month": "*", "month": "*" },
    "is_active": true,
    "is_processing": false,
    "last_run_at": null,
    "next_run_at": "2026-12-09T04:00:00.000Z"
  }
}`;

const BACKUP_OBJ = `{
  "object": "backup",
  "attributes": {
    "uuid": "f9a8b7c6-1122-3344-5566-77889900aabb",
    "name": "backup-harian",
    "is_successful": true,
    "is_locked": false,
    "bytes": 104857600,
    "created_at": "2026-12-08T02:00:00.000Z",
    "completed_at": "2026-12-08T02:01:12.000Z"
  }
}`;

const NO_CONTENT_204 = `// HTTP 204 No Content (tanpa body)`;

export const API_SECTIONS: ApiSection[] = [
  {
    id: "application",
    title: "Application API (Pterodactyl v1)",
    auth: "Authorization: Bearer ptla_...",
    description:
      "API tingkat admin dan reseller dengan izin penuh untuk mengelola user, node, alokasi port, lokasi, nest/egg, serta server. Mendukung pagination (?page=, ?per_page=), ?include=, dan ?filter[...].",
    curlExample: `curl https://panel.contoh.id/api/application/servers \\
  -H "Authorization: Bearer ptla_xxxxxxxxxxxxxxxx" \\
  -H "Accept: application/json"`,
    endpoints: [
      {
        method: "GET",
        path: "/api/application/users",
        summary: "Daftar user (filter email/username/uuid, include servers)",
        result: `{\n  "object": "list",\n  "data": [\n    ${USER_OBJ.replace(/\n/g, "\n    ")}\n  ],\n  "meta": { "pagination": { "total": 1, "count": 1, "per_page": 50, "current_page": 1, "total_pages": 1 } }\n}`,
      },
      {
        method: "GET",
        path: "/api/application/users/external/:external_id",
        summary: "Ambil user berdasarkan external ID",
        result: USER_OBJ,
      },
      {
        method: "POST",
        path: "/api/application/users",
        summary: "Buat user baru (mendukung hierarki role reseller)",
        body: '{"email":"user@contoh.id","username":"user01","password":"********","role":"user"}',
        result: USER_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/users/:id",
        summary: "Detail user (include servers)",
        result: USER_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/users/:id",
        summary: "Perbarui data atau role user",
        body: '{"email":"baru@contoh.id","role":"reseller"}',
        result: USER_OBJ,
      },
      {
        method: "DELETE",
        path: "/api/application/users/:id",
        summary: "Hapus user (204)",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/application/nodes",
        summary: "Daftar node (filter name/uuid/fqdn, include location/allocations/servers)",
        result: `{\n  "object": "list",\n  "data": [\n    ${NODE_OBJ.replace(/\n/g, "\n    ")}\n  ],\n  "meta": { "pagination": { "total": 1, "count": 1, "per_page": 50, "current_page": 1, "total_pages": 1 } }\n}`,
      },
      {
        method: "POST",
        path: "/api/application/nodes",
        summary: "Tambah node baru",
        body: '{"name":"Node-01","location_id":"loc_id_jkt","fqdn":"node.contoh.id","memory":8192,"disk":51200}',
        result: NODE_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/nodes/:id",
        summary: "Detail node",
        result: NODE_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/nodes/:id",
        summary: "Perbarui konfigurasi resource node",
        body: '{"memory":16384,"disk":102400}',
        result: NODE_OBJ,
      },
      {
        method: "DELETE",
        path: "/api/application/nodes/:id",
        summary: "Hapus node tanpa server aktif",
        result: NO_CONTENT_204,
      },
      {
        method: "GET",
        path: "/api/application/nodes/:id/configuration",
        summary: "Konfigurasi JSON Wings untuk node",
        result: `{\n  "debug": false,\n  "uuid": "a4c1d2e3-1122-3344-5566-77889900aabb",\n  "token_id": "tok_01",\n  "token": "ptla_wings_secret",\n  "api": { "host": "0.0.0.0", "port": 8080, "ssl": { "enabled": true } },\n  "system": { "data": "/var/lib/pterodactyl/volumes", "sftp": { "bind_port": 2022 } },\n  "remote": "https://panel.contoh.id"\n}`,
      },
      {
        method: "GET",
        path: "/api/application/nodes/:id/allocations",
        summary: "Daftar alokasi IP & port di node",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "allocation",\n      "attributes": { "id": "alloc_01", "ip": "0.0.0.0", "alias": "node.contoh.id", "port": 25565, "assigned": false }\n    }\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/application/nodes/:id/allocations",
        summary: "Tambah port atau rentang port (contoh 25565-25575)",
        body: '{"ip":"0.0.0.0","ports":["25565-25575"]}',
        result: NO_CONTENT_204,
      },
      {
        method: "DELETE",
        path: "/api/application/nodes/:id/allocations/:alloc_id",
        summary: "Hapus alokasi yang belum dipakai",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/application/locations",
        summary: "Daftar lokasi (include nodes)",
        result: `{\n  "object": "list",\n  "data": [\n    ${LOCATION_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/application/locations",
        summary: "Buat lokasi baru",
        body: '{"short":"id-jkt","long":"Jakarta, Indonesia"}',
        result: LOCATION_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/locations/:id",
        summary: "Detail lokasi",
        result: LOCATION_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/locations/:id",
        summary: "Perbarui lokasi",
        body: '{"long":"Jakarta Selatan, Indonesia"}',
        result: LOCATION_OBJ,
      },
      {
        method: "DELETE",
        path: "/api/application/locations/:id",
        summary: "Hapus lokasi",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/application/nests",
        summary: "Daftar nest (include eggs)",
        result: `{\n  "object": "list",\n  "data": [\n    ${NEST_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "GET",
        path: "/api/application/nests/:id",
        summary: "Detail nest",
        result: NEST_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/nests/:id/eggs",
        summary: "Daftar egg dalam nest (include variables)",
        result: `{\n  "object": "list",\n  "data": [\n    ${EGG_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "GET",
        path: "/api/application/nests/:id/eggs/:egg_id",
        summary: "Detail egg dan variabel startup",
        result: EGG_OBJ,
      },

      {
        method: "GET",
        path: "/api/application/servers",
        summary: "Daftar server (include allocations/user/node/egg/variables/databases)",
        result: `{\n  "object": "list",\n  "data": [\n    ${APP_SERVER_OBJ.replace(/\n/g, "\n    ")}\n  ],\n  "meta": { "pagination": { "total": 1, "count": 1, "per_page": 50, "current_page": 1, "total_pages": 1 } }\n}`,
      },
      {
        method: "POST",
        path: "/api/application/servers",
        summary: "Provision server baru ke Wings",
        body: '{"name":"bot-01","user":"usr_01J9X","egg":"egg_paper","limits":{"memory":1024,"disk":5120,"cpu":100}}',
        result: APP_SERVER_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/servers/:id",
        summary: "Detail server (id, uuid, atau identifier)",
        result: APP_SERVER_OBJ,
      },
      {
        method: "GET",
        path: "/api/application/servers/external/:external_id",
        summary: "Detail server via external ID",
        result: APP_SERVER_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/servers/:id/details",
        summary: "Ubah nama, pemilik, atau deskripsi server",
        body: '{"name":"bot-prod","user":"usr_01J9X"}',
        result: APP_SERVER_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/servers/:id/build",
        summary: "Ubah batas RAM, CPU, disk, atau alokasi port",
        body: '{"memory":2048,"disk":10240,"cpu":200}',
        result: APP_SERVER_OBJ,
      },
      {
        method: "PATCH",
        path: "/api/application/servers/:id/startup",
        summary: "Ubah startup command, Docker image, atau environment",
        body: '{"startup":"java -Xmx{{SERVER_MEMORY}}M -jar server.jar","environment":{"SERVER_JARFILE":"server.jar"}}',
        result: APP_SERVER_OBJ,
      },
      {
        method: "POST",
        path: "/api/application/servers/:id/suspend",
        summary: "Tangguhkan server",
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/application/servers/:id/unsuspend",
        summary: "Aktifkan kembali server",
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/application/servers/:id/reinstall",
        summary: "Install ulang server di Wings",
        result: NO_CONTENT_204,
      },
      {
        method: "DELETE",
        path: "/api/application/servers/:id",
        summary: "Hapus server (+ /force untuk hapus paksa)",
        result: NO_CONTENT_204,
      },
      {
        method: "GET",
        path: "/api/application/servers/:id/databases",
        summary: "Daftar database milik server",
        result: `{\n  "object": "list",\n  "data": [\n    ${DATABASE_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/application/servers/:id/databases",
        summary: "Buat database baru untuk server",
        body: '{"database":"main","remote":"%"}',
        result: DATABASE_OBJ,
      },
      {
        method: "POST",
        path: "/api/application/servers/:id/databases/:db_id/reset-password",
        summary: "Reset kata sandi database",
        result: NO_CONTENT_204,
      },
      {
        method: "DELETE",
        path: "/api/application/servers/:id/databases/:db_id",
        summary: "Hapus database server",
        result: NO_CONTENT_204,
      },
    ],
  },
  {
    id: "client",
    title: "Client API (Pterodactyl v1)",
    auth: "Authorization: Bearer ptlc_...",
    description:
      "API untuk pengguna akhir dan subuser guna mengontrol power, console WebSocket, file manager, database, schedule, backup, jaringan, dan variabel startup.",
    curlExample: `curl -X POST https://panel.contoh.id/api/client/servers/a1b2c3d4/power \\
  -H "Authorization: Bearer ptlc_xxxxxxxxxxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"signal":"restart"}'`,
    endpoints: [
      {
        method: "GET",
        path: "/api/client",
        summary: "Daftar server milik user & subuser",
        result: `{\n  "object": "list",\n  "data": [\n    ${CLIENT_SERVER_OBJ.replace(/\n/g, "\n    ")}\n  ],\n  "meta": { "pagination": { "total": 1, "count": 1, "per_page": 50, "current_page": 1, "total_pages": 1 } }\n}`,
      },
      {
        method: "GET",
        path: "/api/client/permissions",
        summary: "Peta permission resmi Client API",
        result: `{\n  "object": "system_permissions",\n  "attributes": {\n    "permissions": {\n      "websocket": { "description": "Console WebSocket", "keys": { "connect": "Terhubung ke console" } },\n      "control": { "description": "Power & command", "keys": { "console": "Kirim perintah", "start": "Start", "stop": "Stop", "restart": "Restart" } }\n    }\n  }\n}`,
      },
      {
        method: "GET",
        path: "/api/client/account",
        summary: "Profil akun pengguna",
        result: `{\n  "object": "user",\n  "attributes": {\n    "id": "usr_01J9X",\n    "admin": false,\n    "username": "user01",\n    "email": "user@contoh.id",\n    "language": "id"\n  }\n}`,
      },
      {
        method: "PUT",
        path: "/api/client/account/email",
        summary: "Perbarui alamat email akun",
        body: '{"email":"baru@contoh.id","password":"********"}',
        result: NO_CONTENT_204,
      },
      {
        method: "PUT",
        path: "/api/client/account/password",
        summary: "Validasi & ubah kata sandi",
        body: '{"current_password":"********","password":"new_password","password_confirmation":"new_password"}',
        result: NO_CONTENT_204,
      },
      {
        method: "GET",
        path: "/api/client/account/api-keys",
        summary: "Daftar Client API Key",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "api_key",\n      "attributes": { "identifier": "ptlc_abc123", "description": "CI/CD Deploy", "allowed_ips": [], "last_used_at": null, "created_at": "2026-12-08T02:00:00.000Z" }\n    }\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/account/api-keys",
        summary: "Buat Client API Key baru",
        body: '{"description":"Bot Deploy","allowed_ips":[]}',
        result: `{\n  "object": "api_key",\n  "attributes": { "identifier": "ptlc_abc123", "description": "Bot Deploy", "allowed_ips": [], "created_at": "2026-12-08T02:00:00.000Z" },\n  "meta": { "secret_token": "ptlc_abc123_secret_token_full" }\n}`,
      },
      {
        method: "DELETE",
        path: "/api/client/account/api-keys/:identifier",
        summary: "Hapus Client API Key",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id",
        summary: "Detail server & permission user",
        result: CLIENT_SERVER_OBJ,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/websocket",
        summary: "Token JWT & URL WebSocket console Wings",
        result: `{\n  "data": {\n    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",\n    "socket": "wss://node.contoh.id:8080/api/servers/e3f4a5b6-.../ws"\n  }\n}`,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/resources",
        summary: "Statistik CPU, RAM, disk, jaringan, dan status",
        result: `{\n  "object": "stats",\n  "attributes": {\n    "current_state": "running",\n    "is_suspended": false,\n    "resources": {\n      "memory_bytes": 268435456,\n      "cpu_absolute": 12.4,\n      "disk_bytes": 524288000,\n      "network_rx_bytes": 1024000,\n      "network_tx_bytes": 2048000,\n      "uptime": 86400000\n    }\n  }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/power",
        summary: "Kirim sinyal start, stop, restart, atau kill",
        body: '{"signal":"start"}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/command",
        summary: "Kirim perintah ke console server",
        body: '{"command":"say Halo"}',
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/files/list",
        summary: "Daftar berkas & direktori (?directory=/)",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "file_object",\n      "attributes": { "name": "server.properties", "mode": "-rw-r--r--", "size": 1240, "is_file": true, "is_symlink": false, "mimetype": "text/plain", "modified_at": "2026-12-08T02:00:00.000Z" }\n    }\n  ]\n}`,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/files/contents",
        summary: "Baca isi berkas (?file=)",
        result: `// HTTP 200 text/plain\nserver-port=25565\nmotd=Arjunactyl Server`,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/files/download",
        summary: "URL bertanda tangan untuk mengunduh berkas",
        result: `{\n  "object": "signed_url",\n  "attributes": {\n    "url": "https://node.contoh.id:8080/download/file?token=eyJ..."\n  }\n}`,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/files/upload",
        summary: "URL bertanda tangan untuk mengunggah berkas",
        result: `{\n  "object": "signed_url",\n  "attributes": {\n    "url": "https://node.contoh.id:8080/upload/file?token=eyJ..."\n  }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/write",
        summary: "Tulis atau simpan isi berkas (?file=)",
        body: "motd=Halo Arjunactyl",
        result: NO_CONTENT_204,
      },
      {
        method: "PUT",
        path: "/api/client/servers/:id/files/rename",
        summary: "Ubah nama atau pindahkan berkas",
        body: '{"root":"/","files":[{"from":"lama.txt","to":"baru.txt"}]}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/copy",
        summary: "Salin berkas",
        body: '{"location":"/server.properties"}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/compress",
        summary: "Kompres berkas menjadi arsip",
        body: '{"root":"/","files":["logs","config"]}',
        result: `{\n  "object": "file_object",\n  "attributes": { "name": "archive-2026-12-08.tar.gz", "size": 2048576, "is_file": true }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/decompress",
        summary: "Ekstrak arsip",
        body: '{"root":"/","file":"archive-2026-12-08.tar.gz"}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/delete",
        summary: "Hapus berkas atau folder",
        body: '{"root":"/","files":["lama.txt"]}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/chmod",
        summary: "Ubah izin berkas (chmod)",
        body: '{"root":"/","files":[{"file":"start.sh","mode":755}]}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/files/pull",
        summary: "Tarik berkas dari URL eksternal ke server",
        body: '{"url":"https://contoh.id/server.jar","directory":"/","filename":"server.jar"}',
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/databases",
        summary: "Daftar database server (?include=password)",
        result: `{\n  "object": "list",\n  "data": [\n    ${DATABASE_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/databases",
        summary: "Buat database baru",
        body: '{"database":"main","remote":"%"}',
        result: DATABASE_OBJ,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/databases/:db_id/rotate-password",
        summary: "Putar kata sandi database",
        result: DATABASE_OBJ,
      },
      {
        method: "DELETE",
        path: "/api/client/servers/:id/databases/:db_id",
        summary: "Hapus database",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/schedules",
        summary: "Daftar schedule & task",
        result: `{\n  "object": "list",\n  "data": [\n    ${SCHEDULE_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/schedules",
        summary: "Buat schedule baru",
        body: '{"name":"Auto Restart Harian","minute":"0","hour":"4","day_of_week":"*","day_of_month":"*","month":"*","is_active":true}',
        result: SCHEDULE_OBJ,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/schedules/:schedule_id/execute",
        summary: "Jalankan schedule sekarang",
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/schedules/:schedule_id/tasks",
        summary: "Tambah task pada schedule",
        body: '{"action":"power","payload":"restart","time_offset":0}',
        result: `{\n  "object": "schedule_task",\n  "attributes": { "id": "tsk_01", "sequence_id": 1, "action": "power", "payload": "restart", "time_offset": 0 }\n}`,
      },
      {
        method: "DELETE",
        path: "/api/client/servers/:id/schedules/:schedule_id",
        summary: "Hapus schedule",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/network/allocations",
        summary: "Daftar port server",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "allocation",\n      "attributes": { "id": "alloc_01", "ip": "0.0.0.0", "ip_alias": "node.contoh.id", "port": 25565, "is_default": true }\n    }\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/network/allocations",
        summary: "Tetapkan port tambahan kosong",
        result: `{\n  "object": "allocation",\n  "attributes": { "id": "alloc_02", "ip": "0.0.0.0", "port": 25566, "is_default": false }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/network/allocations/:alloc_id/primary",
        summary: "Jadikan port utama",
        result: `{\n  "object": "allocation",\n  "attributes": { "id": "alloc_02", "ip": "0.0.0.0", "port": 25566, "is_default": true }\n}`,
      },
      {
        method: "DELETE",
        path: "/api/client/servers/:id/network/allocations/:alloc_id",
        summary: "Lepas port tambahan",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/users",
        summary: "Daftar subuser server",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "server_subuser",\n      "attributes": { "uuid": "sub_01", "username": "staf01", "email": "staf@contoh.id", "permissions": ["control.console","control.restart"] }\n    }\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/users",
        summary: "Undang subuser & atur permission",
        body: '{"email":"staf@contoh.id","permissions":["control.console","control.restart"]}',
        result: `{\n  "object": "server_subuser",\n  "attributes": { "uuid": "sub_01", "email": "staf@contoh.id", "permissions": ["control.console","control.restart"] }\n}`,
      },
      {
        method: "DELETE",
        path: "/api/client/servers/:id/users/:uuid",
        summary: "Hapus subuser",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/backups",
        summary: "Daftar backup server",
        result: `{\n  "object": "list",\n  "data": [\n    ${BACKUP_OBJ.replace(/\n/g, "\n    ")}\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/backups",
        summary: "Buat backup baru",
        body: '{"name":"backup-harian","is_locked":false}',
        result: BACKUP_OBJ,
      },
      {
        method: "GET",
        path: "/api/client/servers/:id/backups/:uuid/download",
        summary: "URL unduh backup",
        result: `{\n  "object": "signed_url",\n  "attributes": {\n    "url": "https://node.contoh.id:8080/download/backup?token=eyJ..."\n  }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/backups/:uuid/restore",
        summary: "Pulihkan server dari backup",
        body: '{"truncate":true}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/backups/:uuid/lock",
        summary: "Kunci atau buka kunci backup",
        result: BACKUP_OBJ,
      },
      {
        method: "DELETE",
        path: "/api/client/servers/:id/backups/:uuid",
        summary: "Hapus backup",
        result: NO_CONTENT_204,
      },

      {
        method: "GET",
        path: "/api/client/servers/:id/startup",
        summary: "Daftar variabel startup & Docker image",
        result: `{\n  "object": "list",\n  "data": [\n    {\n      "object": "egg_variable",\n      "attributes": { "name": "Server Jar File", "env_variable": "SERVER_JARFILE", "server_value": "server.jar", "is_editable": true }\n    }\n  ],\n  "meta": { "startup_command": "java -Xms128M -Xmx1024M -jar server.jar", "docker_images": { "Java 21": "ghcr.io/pterodactyl/yolks:java_21" } }\n}`,
      },
      {
        method: "PUT",
        path: "/api/client/servers/:id/startup/variable",
        summary: "Ubah nilai variabel startup",
        body: '{"key":"SERVER_JARFILE","value":"paper.jar"}',
        result: `{\n  "object": "egg_variable",\n  "attributes": { "env_variable": "SERVER_JARFILE", "server_value": "paper.jar", "is_editable": true }\n}`,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/settings/rename",
        summary: "Ubah nama server",
        body: '{"name":"bot-utama"}',
        result: NO_CONTENT_204,
      },
      {
        method: "POST",
        path: "/api/client/servers/:id/settings/reinstall",
        summary: "Reinstall server",
        result: NO_CONTENT_204,
      },
      {
        method: "PUT",
        path: "/api/client/servers/:id/settings/docker-image",
        summary: "Ubah Docker image container",
        body: '{"docker_image":"ghcr.io/pterodactyl/yolks:java_21"}',
        result: NO_CONTENT_204,
      },
    ],
  },
  {
    id: "reseller",
    title: "Reseller API",
    auth: "Authorization: Bearer ptlr_... atau ptla_...",
    description:
      "Endpoint khusus role reseller dan reseller_admin untuk memeriksa saldo, membuat server untuk pelanggan, dan menambah sub-user sesuai hierarki role.",
    curlExample: `curl -X POST https://panel.contoh.id/api/reseller/servers \\
  -H "Authorization: Bearer ptlr_xxxxxxxxxxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"pelanggan-01","egg_id":"egg_paper","memory_mb":1024,"disk_mb":5120,"cpu_percent":100}'`,
    endpoints: [
      {
        method: "GET",
        path: "/api/reseller/balance",
        summary: "Cek saldo dompet & profil hierarki role",
        result: `{\n  "balance_cents": 25000000,\n  "currency": "IDR",\n  "role": "reseller",\n  "hierarchy_level": 20\n}`,
      },
      {
        method: "GET",
        path: "/api/reseller/servers",
        summary: "Daftar server milik reseller",
        result: `{\n  "data": [\n    {\n      "uuid": "e3f4a5b6-1234-5678-90ab-cdef12345678",\n      "identifier": "e3f4a5b6",\n      "name": "pelanggan-01",\n      "memory": 1024,\n      "disk": 5120,\n      "cpu": 100\n    }\n  ]\n}`,
      },
      {
        method: "POST",
        path: "/api/reseller/servers",
        summary: "Buat server baru secara otomatis untuk user/pelanggan",
        body: '{"name":"pelanggan-01","egg_id":"egg_paper","target_user_id":"usr_02","memory_mb":1024,"disk_mb":5120,"cpu_percent":100}',
        result: `// HTTP 201 Created\n{\n  "ok": true,\n  "uuid": "e3f4a5b6-1234-5678-90ab-cdef12345678",\n  "identifier": "e3f4a5b6",\n  "name": "pelanggan-01",\n  "owner_id": "usr_02"\n}`,
      },
      {
        method: "POST",
        path: "/api/reseller/users",
        summary: "Buat akun user dengan level role di bawahnya",
        body: '{"name":"Pelanggan 01","email":"pelanggan@contoh.id","password":"********","role":"user"}',
        result: `// HTTP 201 Created\n{\n  "ok": true,\n  "id": "usr_02",\n  "role": "user"\n}`,
      },
    ],
  },
  {
    id: "plugins",
    title: "Plugin Bridge Proxy",
    auth: "Sesi Login + HMAC-SHA256 (X-Arjuna-Signature)",
    description:
      "Jalur proxy otomatis untuk plugin Pelican dan Blueprint. Setiap request ke upstream disaring SSRF, dibatasi 1 MB & rate limit, dan ditandatangani dengan HMAC-SHA256.",
    curlExample: `curl https://panel.contoh.id/api/plugins/donations/status \\
  -H "Cookie: better-auth.session_token=..." \\
  -H "Accept: application/json"

# Header ke upstream:
#   X-Arjuna-Plugin, X-Arjuna-User, X-Arjuna-Role
#   X-Arjuna-Timestamp, X-Arjuna-Signature`,
    endpoints: [
      {
        method: "GET",
        path: "/api/plugins/:pluginId/*",
        summary: "Teruskan GET ke adapter lokal atau webhook bridge",
        result: `{\n  "ok": true,\n  "plugin": "donations",\n  "proxied": true,\n  "data": { "status": "active", "version": "1.0.0" }\n}`,
      },
      {
        method: "POST",
        path: "/api/plugins/:pluginId/*",
        summary: "Teruskan POST bertanda tangan HMAC (maksimal 1 MB)",
        body: '{"action":"verify","payload":{"order_id":"ORD-01"}}',
        result: `{\n  "ok": true,\n  "plugin": "donations",\n  "signature_verified": true,\n  "data": { "processed": true }\n}`,
      },
      {
        method: "PUT",
        path: "/api/plugins/:pluginId/*",
        summary: "Teruskan PUT ke upstream bridge",
        body: '{"enabled":true}',
        result: `{\n  "ok": true,\n  "updated": true\n}`,
      },
      {
        method: "DELETE",
        path: "/api/plugins/:pluginId/*",
        summary: "Teruskan DELETE ke upstream bridge",
        result: `{\n  "ok": true,\n  "deleted": true\n}`,
      },
    ],
  },
  {
    id: "openapi",
    title: "REST API v1 (OpenAPI)",
    auth: "Sesi Login / API Key",
    description:
      "Dokumentasi OpenAPI interaktif dan skema JSON resmi untuk endpoint internal panel (billing, server, domain, dan akun).",
    curlExample: `curl https://panel.contoh.id/api/v1/spec.json`,
    endpoints: [
      {
        method: "GET",
        path: "/api/v1",
        summary: "Antarmuka referensi interaktif OpenAPI v1",
        result: `// HTTP 200 text/html\n<!doctype html>\n<html><head><title>API Reference</title></head><body><!-- Scalar OpenAPI UI --></body></html>`,
      },
      {
        method: "GET",
        path: "/api/v1/spec.json",
        summary: "Skema OpenAPI 3.1 JSON",
        result: `{\n  "openapi": "3.1.1",\n  "info": { "title": "Arjunactyl REST API", "version": "1.0.0" },\n  "paths": {\n    "/servers": { "get": { "summary": "List servers" } },\n    "/billing/wallet": { "get": { "summary": "Get wallet balance" } }\n  }\n}`,
      },
    ],
  },
];
