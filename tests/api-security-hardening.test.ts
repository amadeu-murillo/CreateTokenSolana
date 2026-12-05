import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  Keypair,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createApproveInstruction,
  createCloseAccountInstruction,
} from "@solana/spl-token";
import {
  isSafeExternalUrl,
  sanitizeSocialUrl,
  validateImageBuffer,
  verifyTransactionIntegrity,
} from "@/lib/security";
import { inMemoryAffiliateEventsStore } from "@/lib/firebase";
import { POST as rpcPost } from "@/app/api/rpc/route";
import { POST as affiliateEventsPost } from "@/app/api/affiliate-events/route";
import { POST as actionsReclaimPost } from "@/app/api/actions/reclaim/route";

vi.mock("@/lib/services/solanaHelpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/solanaHelpers")>();
  return {
    ...actual,
    getSolanaConnection: () => ({
      getParsedTokenAccountsByOwner: async () => ({ value: [] }),
      getLatestBlockhash: async () => ({
        blockhash: "11111111111111111111111111111111",
        lastValidBlockHeight: 100,
      }),
    }),
  };
});

describe("Security Hardening — Social URLs, SSRF Guard, Image Magic Bytes & TX Integrity", () => {
  const userKeypair = Keypair.generate();
  const attackerKeypair = Keypair.generate();
  const tokenAccount = Keypair.generate().publicKey;
  const recentBlockhash = "11111111111111111111111111111111";

  function buildTx(instructions: TransactionInstruction[]) {
    const msg = new TransactionMessage({
      payerKey: userKeypair.publicKey,
      recentBlockhash,
      instructions,
    }).compileToV0Message();
    return new VersionedTransaction(msg);
  }

  it("formats social handles without converting plain handles into invalid domains", () => {
    expect(sanitizeSocialUrl("meutoken", "twitter")).toBe("https://x.com/meutoken");
    expect(sanitizeSocialUrl("@meutoken", "twitter")).toBe("https://x.com/meutoken");
    expect(sanitizeSocialUrl("https://x.com/meutoken", "twitter")).toBe("https://x.com/meutoken");
    expect(sanitizeSocialUrl("meutoken", "instagram")).toBe("https://instagram.com/meutoken");
    expect(sanitizeSocialUrl("javascript:alert(1)", "twitter")).toBeUndefined();
  });

  it("blocks SSRF localhost, private IPs, metadata IPs, and non-HTTPS schemes", () => {
    expect(isSafeExternalUrl("https://arweave.net/abc123")).toBe("https://arweave.net/abc123");
    expect(isSafeExternalUrl("ar://tx123")).toBe("https://arweave.net/tx123");
    expect(isSafeExternalUrl("http://arweave.net/abc")).toBeNull();
    expect(isSafeExternalUrl("https://127.0.0.1/secret")).toBeNull();
    expect(isSafeExternalUrl("https://169.254.169.254/latest/meta-data/")).toBeNull();
    expect(isSafeExternalUrl("https://192.168.1.1/admin")).toBeNull();
    expect(isSafeExternalUrl("javascript:alert(1)")).toBeNull();
  });

  it("rejects image buffers whose magic bytes do not match declared MIME type", () => {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(validateImageBuffer(pngHeader, "image/png").valid).toBe(true);
    expect(validateImageBuffer(pngHeader, "image/jpeg").valid).toBe(false);
    expect(validateImageBuffer(pngHeader, "image/webp").valid).toBe(false);
  });

  it("blocks SPL Approve, unauthorized CloseAccount rent destination, and SystemProgram.assign", () => {
    const approveTx = buildTx([
      createApproveInstruction(
        tokenAccount,
        attackerKeypair.publicKey,
        userKeypair.publicKey,
        1_000_000,
        [],
        TOKEN_PROGRAM_ID
      ),
    ]);
    const approveCheck = verifyTransactionIntegrity(approveTx, userKeypair.publicKey.toBase58(), {
      operation: "burnToken",
    });
    expect(approveCheck.valid).toBe(false);
    expect(approveCheck.reason).toContain("Approve");

    const closeToAttackerTx = buildTx([
      createCloseAccountInstruction(
        tokenAccount,
        attackerKeypair.publicKey,
        userKeypair.publicKey,
        [],
        TOKEN_PROGRAM_ID
      ),
    ]);
    const closeCheck = verifyTransactionIntegrity(
      closeToAttackerTx,
      userKeypair.publicKey.toBase58(),
      { operation: "reclaimSol" }
    );
    expect(closeCheck.valid).toBe(false);
    expect(closeCheck.reason).toContain("CloseAccount");

    const assignTx = buildTx([
      SystemProgram.assign({
        accountPubkey: userKeypair.publicKey,
        programId: attackerKeypair.publicKey,
      }),
    ]);
    const assignCheck = verifyTransactionIntegrity(assignTx, userKeypair.publicKey.toBase58(), {
      operation: "createToken",
    });
    expect(assignCheck.valid).toBe(false);
  });
});

describe("API Route Hardening — /api/rpc, /api/affiliate-events, /api/actions/reclaim", () => {
  beforeEach(() => {
    inMemoryAffiliateEventsStore.clear();
  });

  it("blocks disallowed RPC methods like getProgramAccounts and oversized batches", async () => {
    const reqDisallowed = new Request("https://www.createtokensol.store/api/rpc?cluster=mainnet-beta", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "198.51.100.10" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "1", method: "getProgramAccounts", params: [] }),
    });
    const resDisallowed = await rpcPost(reqDisallowed as never);
    const jsonDisallowed = await resDisallowed.json();
    expect(jsonDisallowed.error?.code).toBe(-32601);

    const oversizedBatch = Array.from({ length: 21 }, (_, idx) => ({
      jsonrpc: "2.0",
      id: String(idx),
      method: "getSlot",
      params: [],
    }));
    const reqBatch = new Request("https://www.createtokensol.store/api/rpc", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "198.51.100.11" },
      body: JSON.stringify(oversizedBatch),
    });
    const resBatch = await rpcPost(reqBatch as never);
    const jsonBatch = await resBatch.json();
    expect(jsonBatch.error?.code).toBe(-32600);
  });

  it("records valid affiliate events in inMemoryAffiliateEventsStore without errors", async () => {
    const affWallet = Keypair.generate().publicKey.toBase58();
    const req = new Request("https://www.createtokensol.store/api/affiliate-events", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "198.51.100.12" },
      body: JSON.stringify({
        affiliateWallet: affWallet,
        eventType: "click",
        sessionHash: "sess_test_12345678",
        path: "/burn",
      }),
    });

    const res = await affiliateEventsPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(inMemoryAffiliateEventsStore.size).toBe(1);
  });

  it("returns 400 and never builds a fee transaction when /api/actions/reclaim finds 0 empty ATAs", async () => {
    const userWallet = Keypair.generate().publicKey.toBase58();
    const req = new Request("https://www.createtokensol.store/api/actions/reclaim", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "198.51.100.13" },
      body: JSON.stringify({ account: userWallet }),
    });

    const res = await actionsReclaimPost(req as never);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.transaction).toBeUndefined();
    expect(json.message).toContain("No zero-balance");
  });
});
