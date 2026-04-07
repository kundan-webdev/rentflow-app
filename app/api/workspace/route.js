import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "workspaces.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch (_error) {
    await fs.writeFile(DATA_FILE, JSON.stringify({}, null, 2), "utf8");
  }
}

async function readStore() {
  await ensureStore();
  try {
    const content = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(content || "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch (_error) {
    return {};
  }
}

async function writeStore(store) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
}

function getWorkspaceId(request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("workspaceId") || "local";
  return String(raw).trim() || "local";
}

export async function GET(request) {
  try {
    const workspaceId = getWorkspaceId(request);
    const store = await readStore();
    const record = store[workspaceId] || null;
    return NextResponse.json(
      {
        workspaceId,
        record,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error?.message || "Failed to load workspace.",
      },
      { status: 500 },
    );
  }
}

export async function PUT(request) {
  try {
    const workspaceId = getWorkspaceId(request);
    const body = await request.json();
    const state = body?.state;
    if (!state || typeof state !== "object") {
      return NextResponse.json({ error: "state object is required." }, { status: 400 });
    }

    const store = await readStore();
    store[workspaceId] = {
      state,
      updatedAt: Number(body?.updatedAt) || Date.now(),
      savedAt: Date.now(),
    };
    await writeStore(store);

    return NextResponse.json(
      {
        ok: true,
        workspaceId,
        updatedAt: store[workspaceId].updatedAt,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error?.message || "Failed to save workspace.",
      },
      { status: 500 },
    );
  }
}
