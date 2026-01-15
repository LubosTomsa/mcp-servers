import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Minimal stdio MCP client to smoke-test the filesystem server.
 *
 * Runs the server as a child process, performs MCP init handshake,
 * lists tools, and exercises a few tool calls inside a sandbox directory.
 */

const sandboxDir = path.resolve(".tmp-mcp-fs-e2e");

async function ensureCleanSandbox(dir) {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
}

function createStdioJsonRpcClient(proc) {
  let nextId = 1;
  const pending = new Map();
  let stdoutBuffer = "";

  function onMessage(msg) {
    if (msg && typeof msg === "object" && "id" in msg) {
      const key = msg.id;
      const entry = pending.get(key);
      if (entry) {
        pending.delete(key);
        if ("error" in msg && msg.error) {
          entry.reject(new Error(`RPC error (${msg.error.code}): ${msg.error.message}`));
        } else {
          entry.resolve(msg.result);
        }
      }
    }
  }

  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk;
    while (true) {
      const nl = stdoutBuffer.indexOf("\n");
      if (nl < 0) break;
      const line = stdoutBuffer.slice(0, nl).trim();
      stdoutBuffer = stdoutBuffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (e) {
        // The MCP stdio transport should emit JSON lines on stdout.
        // If something else appears, surface it for debugging.
        throw new Error(`Non-JSON line on stdout: ${line}`);
      }
      onMessage(msg);
    }
  });

  proc.on("exit", (code, signal) => {
    const err = new Error(`Server exited unexpectedly (code=${code}, signal=${signal})`);
    for (const { reject } of pending.values()) reject(err);
    pending.clear();
  });

  function send(msg) {
    proc.stdin.write(JSON.stringify(msg) + "\n");
  }

  async function request(method, params) {
    const id = nextId++;
    const payload = { jsonrpc: "2.0", id, method, params };
    return await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      send(payload);
    });
  }

  function notify(method, params) {
    const payload = { jsonrpc: "2.0", method, params };
    send(payload);
  }

  return { request, notify };
}

async function main() {
  await ensureCleanSandbox(sandboxDir);

  const serverEntrypoint = path.resolve("dist/index.js");

  const child = spawn(process.execPath, [serverEntrypoint, sandboxDir], {
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
  });

  // Pipe server logs through so failures are visible in CI/terminal output.
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (d) => process.stderr.write(d));

  const rpc = createStdioJsonRpcClient(child);

  // MCP init handshake
  await rpc.request("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "filesystem-stdio-smoke", version: "0.0.0" },
  });
  rpc.notify("notifications/initialized", {});

  // Discover tools
  const toolsList = await rpc.request("tools/list", {});
  const toolNames = new Set((toolsList?.tools ?? []).map((t) => t.name));

  // Sanity-check a few expected tools exist
  for (const name of [
    "list_allowed_directories",
    "create_directory",
    "write_file",
    "read_text_file",
    "search_files",
    "get_file_info",
  ]) {
    if (!toolNames.has(name)) {
      throw new Error(`Expected tool not found: ${name}`);
    }
  }

  // Exercise basic calls
  const allowed = await rpc.request("tools/call", {
    name: "list_allowed_directories",
    arguments: {},
  });

  const markerDir = path.join(sandboxDir, "subdir");
  await rpc.request("tools/call", {
    name: "create_directory",
    arguments: { path: markerDir },
  });

  const filePath = path.join(markerDir, "hello.txt");
  await rpc.request("tools/call", {
    name: "write_file",
    arguments: { path: filePath, content: "hello\nworld\n" },
  });

  const readBack = await rpc.request("tools/call", {
    name: "read_text_file",
    arguments: { path: filePath },
  });

  const search = await rpc.request("tools/call", {
    name: "search_files",
    arguments: { path: sandboxDir, pattern: "**/*.txt", excludePatterns: [] },
  });

  const info = await rpc.request("tools/call", {
    name: "get_file_info",
    arguments: { path: filePath },
  });

  // Minimal assertions on tool responses
  const readText = readBack?.content?.[0]?.text ?? "";
  if (!readText.includes("hello") || !readText.includes("world")) {
    throw new Error(`read_text_file returned unexpected content: ${JSON.stringify(readBack)}`);
  }

  const searchText = search?.content?.[0]?.text ?? "";
  if (!searchText.toLowerCase().includes("hello.txt")) {
    throw new Error(`search_files did not return expected match: ${JSON.stringify(search)}`);
  }

  const infoText = info?.content?.[0]?.text ?? "";
  if (!infoText.toLowerCase().includes("size")) {
    throw new Error(`get_file_info returned unexpected output: ${JSON.stringify(info)}`);
  }

  // Close the server process cleanly.
  child.stdin.end();
  child.kill();

  // Print a short success summary.
  console.log(JSON.stringify({ ok: true, sandboxDir, tools: [...toolNames].sort(), allowed }, null, 2));
}

main().catch((err) => {
  console.error(String(err?.stack ?? err));
  process.exitCode = 1;
});
