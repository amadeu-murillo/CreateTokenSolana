import { NextRequest, NextResponse } from "next/server";
import { SolanaCluster } from "@/lib/constants";
import { checkRateLimitAsync, getClientIp, sanitizeErrorMessage } from "@/lib/security";
import { executeResilientSolanaRpc } from "@/lib/services/solanaHelpers";

export const dynamic = "force-dynamic";

const MAX_RPC_BODY_BYTES = 256 * 1024; // 256 KiB
const MAX_RPC_BATCH_SIZE = 20;

const ALLOWED_RPC_METHODS = new Set<string>([
  "getLatestBlockhash",
  "getRecentBlockhash",
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getTokenSupply",
  "getMinimumBalanceForRentExemption",
  "simulateTransaction",
  "sendTransaction",
  "getSignatureStatuses",
  "getTransaction",
  "getParsedTransaction",
  "getSignaturesForAddress",
  "getSlot",
  "getBlockHeight",
  "getEpochInfo",
  "getRecentPrioritizationFees",
  "getFeeForMessage",
  "getHealth",
  "getVersion",
  "isBlockhashValid",
]);

function isAllowedMethod(method: unknown, cluster: SolanaCluster): boolean {
  if (typeof method !== "string" || !method) return false;
  if (method === "requestAirdrop") {
    return cluster === "devnet";
  }
  return ALLOWED_RPC_METHODS.has(method);
}

function validateRpcPayload(
  parsed: unknown,
  cluster: SolanaCluster
): { valid: true } | { valid: false; code: number; message: string; id: string } {
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { valid: false, code: -32600, message: "Empty JSON-RPC batch", id: "1" };
    }
    if (parsed.length > MAX_RPC_BATCH_SIZE) {
      return {
        valid: false,
        code: -32600,
        message: `JSON-RPC batch size exceeds maximum of ${MAX_RPC_BATCH_SIZE}`,
        id: "1",
      };
    }
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { valid: false, code: -32600, message: "Invalid JSON-RPC batch item", id: "1" };
      }
      const method = (item as { method?: unknown }).method;
      const itemId = String((item as { id?: unknown }).id ?? "1");
      if (!isAllowedMethod(method, cluster)) {
        return {
          valid: false,
          code: -32601,
          message: `RPC method not permitted on proxy: ${String(method ?? "unknown")}`,
          id: itemId,
        };
      }
    }
    return { valid: true };
  }

  if (!parsed || typeof parsed !== "object") {
    return { valid: false, code: -32600, message: "Invalid JSON-RPC payload", id: "1" };
  }

  const method = (parsed as { method?: unknown }).method;
  const id = String((parsed as { id?: unknown }).id ?? "1");
  if (!isAllowedMethod(method, cluster)) {
    return {
      valid: false,
      code: -32601,
      message: `RPC method not permitted on proxy: ${String(method ?? "unknown")}`,
      id,
    };
  }
  return { valid: true };
}

export async function POST(request: NextRequest) {
  try {
    const fetchSite = request.headers.get("sec-fetch-site");
    if (process.env.NODE_ENV === "production" && fetchSite === "cross-site") {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32003, message: "Cross-site RPC access denied" }, id: "1" },
        { status: 403 }
      );
    }

    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`rpc:${clientIp}`, 120, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          error: {
            code: 429,
            message: `Rate limit exceeded. Retry in ${rateLimit.retryAfterSeconds}s.`,
          },
          id: "1",
        },
        { status: 429 }
      );
    }

    const searchParams = (request.nextUrl ?? new URL(request.url)).searchParams;
    const clusterParam = searchParams.get("cluster");
    const cluster: SolanaCluster = clusterParam === "devnet" ? "devnet" : "mainnet-beta";

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_RPC_BODY_BYTES) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32600, message: "RPC payload too large" }, id: "1" },
        { status: 413 }
      );
    }

    const rawBody = await request.text();
    if (!rawBody) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32600, message: "Empty JSON-RPC body" }, id: "1" },
        { status: 200 }
      );
    }

    if (Buffer.byteLength(rawBody, "utf-8") > MAX_RPC_BODY_BYTES) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32600, message: "RPC payload too large" }, id: "1" },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: "1" },
        { status: 200 }
      );
    }

    const validation = validateRpcPayload(parsed, cluster);
    if (!validation.valid) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          error: { code: validation.code, message: validation.message },
          id: validation.id,
        },
        { status: 200 }
      );
    }

    const responsePayload = await executeResilientSolanaRpc(parsed, cluster);

    return NextResponse.json(responsePayload, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: sanitizeErrorMessage(error, "Internal RPC proxy error"),
        },
        id: "1",
      },
      { status: 200 }
    );
  }
}
