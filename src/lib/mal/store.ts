import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type Entry = { value: string; expires: number };
const runtime = globalThis as typeof globalThis & { mvMal?: Map<string, Entry> };
const local = (runtime.mvMal ??= new Map<string, Entry>());

type Command =
  | ["GET" | "GETDEL" | "DEL", string]
  | ["SET", string, string, "EX", number, "NX" | "XX"]
  | ["EVAL", string, 1, string, string];

// Single-process loopback development only. No credentials are written to disk.
function memory(command: Command) {
  const [op] = command;
  const key = op === "EVAL" ? command[3] : command[1];
  for (const [id, entry] of local) if (entry.expires <= Date.now()) local.delete(id);
  const current = local.get(key);
  if (op === "SET") {
    if (command[5] === "NX" ? current : !current) return null;
    if (!current && local.size >= 1000) throw new Error("Session storage full");
    local.set(key, { value: command[2], expires: Date.now() + command[4] * 1000 });
    return "OK";
  }
  if (op === "EVAL") return current?.value === command[4] && local.delete(key);
  if (op !== "GET") local.delete(key);
  return current?.value ?? null;
}

export function sessionStore(origin: string, clientId: string) {
  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  const loopback = origin === "http://127.0.0.1:3000";
  if (!loopback && (!url?.startsWith("https://") || !token)) return null;

  async function run(command: Command) {
    if (loopback) return memory(command);
    const response = await fetch(url!, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Session storage unavailable");
    const data = await response.json();
    if (data.error || !("result" in data)) throw new Error("Session storage failed");
    return data.result as string | number | null;
  }

  // The random cookie never enters Redis. Store only a digest as the lookup
  // key, and authenticate the client, origin and record type with the ciphertext.
  function key(id: string, type: string) {
    return "mv:mal:" + createHash("sha256").update([origin, clientId, type, id].join("|")).digest("hex");
  }
  return {
    async save(id: string, type: string, data: object, ttl: number, replace = false) {
      const name = key(id, type);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", Buffer.from(id, "base64url"), iv);
      cipher.setAAD(Buffer.from(name));
      const bytes = Buffer.concat([iv, cipher.update(JSON.stringify(data)), cipher.final(), cipher.getAuthTag()]);
      const result = await run(["SET", name, bytes.toString("base64url"), "EX", ttl, replace ? "XX" : "NX"]);
      if (result !== "OK") throw new Error("Session changed");
    },
    async read(id: string, type: string, consume = false): Promise<unknown> {
      const name = key(id, type);
      const raw = await run([consume ? "GETDEL" : "GET", name]);
      if (typeof raw !== "string") return null;
      const bytes = Buffer.from(raw, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", Buffer.from(id, "base64url"), bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(name));
      decipher.setAuthTag(bytes.subarray(-16));
      const plain = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
      return JSON.parse(plain.toString());
    },
    remove: (id: string, type: string) => run(["DEL", key(id, type)]),
    // Serialize refreshes and read-before-write updates, including across tabs.
    async exclusive<T>(userId: number, task: () => Promise<T>) {
      const lock = key(String(userId), "lock");
      const owner = randomBytes(16).toString("hex");
      if ((await run(["SET", lock, owner, "EX", 90, "NX"])) !== "OK")
        throw new Error("Sync already running");
      try {
        return await task();
      } finally {
        const release = "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0";
        await run(["EVAL", release, 1, lock, owner]);
      }
    },
  };
}
