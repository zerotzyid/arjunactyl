export interface BotTemplateVariable {
  name: string;
  description: string;
  envVariable: string;
  defaultValue: string;
  userViewable: boolean;
  userEditable: boolean;
  rules: string;
}

export interface BotTemplateDefinition {
  name: string;
  description: string;
  dockerImages: Record<string, string>;
  startup: string;
  stopCommand: string;
  configStartup: string;
  scriptInstall: string;
  scriptContainer: string;
  scriptEntry: string;
  variables: BotTemplateVariable[];
}

export const BOT_NEST_NAME = "Bot & Otomasi";
export const BOT_NEST_DESCRIPTION =
  "Template bot siap pakai untuk pasar Indonesia: WhatsApp (Baileys), Telegram, dan Discord.";

export const BOT_TEMPLATES: BotTemplateDefinition[] = [
  {
    name: "Bot WhatsApp (Baileys)",
    description:
      "Template bot WhatsApp berbasis Node.js & Baileys. Mendukung pairing code atau QR di log/panel serta deploy dari repo Git.",
    dockerImages: {
      "Node.js 22": "ghcr.io/parkervcp/yolks:nodejs_22",
      "Node.js 20": "ghcr.io/parkervcp/yolks:nodejs_20",
      "Node.js 18": "ghcr.io/parkervcp/yolks:nodejs_18",
    },
    startup: "if [ -d .git ] && [ \"{{AUTO_UPDATE}}\" = \"1\" ]; then git pull; fi; {{START_CMD}}",
    stopCommand: "^C",
    configStartup: JSON.stringify({ done: "Terhubung|connected|ready|listening" }),
    scriptContainer: "node:20-alpine",
    scriptEntry: "sh",
    scriptInstall: `#!/bin/sh
set -e
apk add --no-cache git curl bash
mkdir -p /mnt/server
cd /mnt/server

if [ -n "$GIT_REPO" ]; then
  if [ -n "$GIT_TOKEN" ]; then
    AUTH_URL=$(echo "$GIT_REPO" | sed "s#https://#https://\${GIT_TOKEN}@#")
    git clone --depth 1 --branch "\${GIT_BRANCH:-main}" "$AUTH_URL" .
  else
    git clone --depth 1 --branch "\${GIT_BRANCH:-main}" "$GIT_REPO" .
  fi
fi

if [ ! -f package.json ]; then
  cat << 'EOF' > package.json
{
  "name": "arjunactyl-wa-bot",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "@whiskeysockets/baileys": "^6.7.0",
    "pino": "^9.0.0",
    "qrcode-terminal": "^0.12.0"
  }
}
EOF
  cat << 'EOF' > index.js
import makeWASocket, { useMultiFileAuthState, DisconnectReason } from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";

const sessionDir = process.env.SESSION_DIR || "./session";
const pairingNumber = (process.env.PHONE_NUMBER || "").replace(/[^0-9]/g, "");

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: !pairingNumber,
  });

  if (pairingNumber && !sock.authState.creds.registered) {
    setTimeout(async () => {
      const code = await sock.requestPairingCode(pairingNumber);
      console.log("[PAIRING_CODE]", code);
    }, 3000);
  }

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr && !pairingNumber) {
      console.log("[WA_QR_READY]");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") console.log("Bot WhatsApp terhubung dan ready!");
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) startBot();
    }
  });
}

startBot();
EOF
fi

npm install --omit=dev
echo "Instalasi Bot WhatsApp selesai."`,
    variables: [
      {
        name: "Perintah Start",
        description: "Perintah untuk menjalankan bot.",
        envVariable: "START_CMD",
        defaultValue: "npm start",
        userViewable: true,
        userEditable: true,
        rules: "required|string|max:255",
      },
      {
        name: "Nomor WhatsApp (Pairing Code)",
        description: "Format internasional tanpa +, misal 6281234567890. Kosongkan jika memakai QR.",
        envVariable: "PHONE_NUMBER",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:20",
      },
      {
        name: "Folder Sesi",
        description: "Direktori penyimpanan sesi WhatsApp (data sensitif).",
        envVariable: "SESSION_DIR",
        defaultValue: "./session",
        userViewable: true,
        userEditable: true,
        rules: "required|string|max:120",
      },
      {
        name: "Repository Git (opsional)",
        description: "URL repo Git HTTPS untuk deploy bot milik kamu.",
        envVariable: "GIT_REPO",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Branch Git",
        description: "Branch repository yang di-clone.",
        envVariable: "GIT_BRANCH",
        defaultValue: "main",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:64",
      },
      {
        name: "Token Git Privat (opsional)",
        description: "Personal Access Token jika repo bersifat privat.",
        envVariable: "GIT_TOKEN",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Auto Pull Saat Start",
        description: "Isi 1 untuk git pull otomatis setiap server dinyalakan.",
        envVariable: "AUTO_UPDATE",
        defaultValue: "0",
        userViewable: true,
        userEditable: true,
        rules: "required|string|in:0,1",
      },
    ],
  },
  {
    name: "Bot Telegram (Node.js)",
    description: "Template bot Telegram berbasis Node.js (grammY / Telegraf) dengan dukungan deploy Git.",
    dockerImages: {
      "Node.js 22": "ghcr.io/parkervcp/yolks:nodejs_22",
      "Node.js 20": "ghcr.io/parkervcp/yolks:nodejs_20",
    },
    startup: "if [ -d .git ] && [ \"{{AUTO_UPDATE}}\" = \"1\" ]; then git pull; fi; {{START_CMD}}",
    stopCommand: "^C",
    configStartup: JSON.stringify({ done: "ready|berjalan|started|polling" }),
    scriptContainer: "node:20-alpine",
    scriptEntry: "sh",
    scriptInstall: `#!/bin/sh
set -e
apk add --no-cache git
mkdir -p /mnt/server
cd /mnt/server

if [ -n "$GIT_REPO" ]; then
  git clone --depth 1 --branch "\${GIT_BRANCH:-main}" "$GIT_REPO" .
fi

if [ ! -f package.json ]; then
  cat << 'EOF' > package.json
{
  "name": "arjunactyl-tg-bot",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "start": "node index.js" },
  "dependencies": { "grammy": "^1.30.0" }
}
EOF
  cat << 'EOF' > index.js
import { Bot } from "grammy";
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("TELEGRAM_BOT_TOKEN belum diisi di tab Env.");
  process.exit(1);
}
const bot = new Bot(token);
bot.command("start", (ctx) => ctx.reply("Bot Telegram aktif di arjunactyl!"));
bot.start();
console.log("Bot Telegram berjalan (polling)...");
EOF
fi

npm install --omit=dev
echo "Instalasi Bot Telegram Node.js selesai."`,
    variables: [
      {
        name: "Token Bot Telegram",
        description: "Token bot dari @BotFather.",
        envVariable: "TELEGRAM_BOT_TOKEN",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Perintah Start",
        description: "Perintah menjalankan bot.",
        envVariable: "START_CMD",
        defaultValue: "npm start",
        userViewable: true,
        userEditable: true,
        rules: "required|string|max:255",
      },
      {
        name: "Repository Git (opsional)",
        description: "URL repo Git HTTPS.",
        envVariable: "GIT_REPO",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Branch Git",
        description: "Branch repository.",
        envVariable: "GIT_BRANCH",
        defaultValue: "main",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:64",
      },
      {
        name: "Auto Pull Saat Start",
        description: "Isi 1 untuk git pull otomatis.",
        envVariable: "AUTO_UPDATE",
        defaultValue: "0",
        userViewable: true,
        userEditable: true,
        rules: "required|string|in:0,1",
      },
    ],
  },
  {
    name: "Bot Telegram (Python)",
    description: "Template bot Telegram berbasis Python 3 (python-telegram-bot) dengan dukungan deploy Git.",
    dockerImages: {
      "Python 3.12": "ghcr.io/parkervcp/yolks:python_3.12",
      "Python 3.11": "ghcr.io/parkervcp/yolks:python_3.11",
    },
    startup: "if [ -d .git ] && [ \"{{AUTO_UPDATE}}\" = \"1\" ]; then git pull; fi; {{START_CMD}}",
    stopCommand: "^C",
    configStartup: JSON.stringify({ done: "running|berjalan|polling" }),
    scriptContainer: "python:3.12-slim",
    scriptEntry: "sh",
    scriptInstall: `#!/bin/sh
set -e
apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
mkdir -p /mnt/server
cd /mnt/server

if [ -n "$GIT_REPO" ]; then
  git clone --depth 1 --branch "\${GIT_BRANCH:-main}" "$GIT_REPO" .
fi

if [ ! -f requirements.txt ]; then
  echo "python-telegram-bot>=21.0" > requirements.txt
  cat << 'EOF' > main.py
import os
from telegram.ext import ApplicationBuilder, CommandHandler

async def start(update, context):
    await update.message.reply_text("Bot Telegram Python aktif di arjunactyl!")

token = os.getenv("TELEGRAM_BOT_TOKEN")
if not token:
    raise SystemExit("TELEGRAM_BOT_TOKEN belum diisi di tab Env.")

app = ApplicationBuilder().token(token).build()
app.add_handler(CommandHandler("start", start))
print("Bot Telegram Python berjalan...")
app.run_polling()
EOF
fi

pip install --no-cache-dir -r requirements.txt
echo "Instalasi Bot Telegram Python selesai."`,
    variables: [
      {
        name: "Token Bot Telegram",
        description: "Token bot dari @BotFather.",
        envVariable: "TELEGRAM_BOT_TOKEN",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Perintah Start",
        description: "Perintah menjalankan bot.",
        envVariable: "START_CMD",
        defaultValue: "python3 main.py",
        userViewable: true,
        userEditable: true,
        rules: "required|string|max:255",
      },
      {
        name: "Repository Git (opsional)",
        description: "URL repo Git HTTPS.",
        envVariable: "GIT_REPO",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Branch Git",
        description: "Branch repository.",
        envVariable: "GIT_BRANCH",
        defaultValue: "main",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:64",
      },
      {
        name: "Auto Pull Saat Start",
        description: "Isi 1 untuk git pull otomatis.",
        envVariable: "AUTO_UPDATE",
        defaultValue: "0",
        userViewable: true,
        userEditable: true,
        rules: "required|string|in:0,1",
      },
    ],
  },
  {
    name: "Bot Discord (Node.js)",
    description: "Template bot Discord berbasis Node.js (discord.js) dengan dukungan deploy Git.",
    dockerImages: {
      "Node.js 22": "ghcr.io/parkervcp/yolks:nodejs_22",
      "Node.js 20": "ghcr.io/parkervcp/yolks:nodejs_20",
    },
    startup: "if [ -d .git ] && [ \"{{AUTO_UPDATE}}\" = \"1\" ]; then git pull; fi; {{START_CMD}}",
    stopCommand: "^C",
    configStartup: JSON.stringify({ done: "ready|logged in" }),
    scriptContainer: "node:20-alpine",
    scriptEntry: "sh",
    scriptInstall: `#!/bin/sh
set -e
apk add --no-cache git
mkdir -p /mnt/server
cd /mnt/server

if [ -n "$GIT_REPO" ]; then
  git clone --depth 1 --branch "\${GIT_BRANCH:-main}" "$GIT_REPO" .
fi

if [ ! -f package.json ]; then
  cat << 'EOF' > package.json
{
  "name": "arjunactyl-discord-bot",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "start": "node index.js" },
  "dependencies": { "discord.js": "^14.16.0" }
}
EOF
  cat << 'EOF' > index.js
import { Client, GatewayIntentBits } from "discord.js";
const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error("DISCORD_TOKEN belum diisi di tab Env.");
  process.exit(1);
}
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once("ready", () => console.log("Logged in as", client.user.tag));
client.login(token);
EOF
fi

npm install --omit=dev
echo "Instalasi Bot Discord selesai."`,
    variables: [
      {
        name: "Discord Bot Token",
        description: "Token bot dari Discord Developer Portal.",
        envVariable: "DISCORD_TOKEN",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Perintah Start",
        description: "Perintah menjalankan bot.",
        envVariable: "START_CMD",
        defaultValue: "npm start",
        userViewable: true,
        userEditable: true,
        rules: "required|string|max:255",
      },
      {
        name: "Repository Git (opsional)",
        description: "URL repo Git HTTPS.",
        envVariable: "GIT_REPO",
        defaultValue: "",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:255",
      },
      {
        name: "Branch Git",
        description: "Branch repository.",
        envVariable: "GIT_BRANCH",
        defaultValue: "main",
        userViewable: true,
        userEditable: true,
        rules: "nullable|string|max:64",
      },
      {
        name: "Auto Pull Saat Start",
        description: "Isi 1 untuk git pull otomatis.",
        envVariable: "AUTO_UPDATE",
        defaultValue: "0",
        userViewable: true,
        userEditable: true,
        rules: "required|string|in:0,1",
      },
    ],
  },
];
