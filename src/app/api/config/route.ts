import { NextResponse } from "next/server";
import { DEV_WALLET_ADDRESS } from "@/lib/constants";

export const dynamic = "force-dynamic";

/**
 * RF06: Configuração de Rede e Taxa de Serviço.
 * Nunca expõe URLs ou credenciais do RPC configurado no servidor.
 */
export async function GET() {
  try {
    const config = {
      rpcUrl: "/api/rpc",
      serviceFeeWallet: DEV_WALLET_ADDRESS.toBase58(),
      network: process.env.NEXT_PUBLIC_SOLANA_NETWORK || "mainnet-beta",
    };

    return NextResponse.json(config);
  } catch (error) {
    console.error("Error fetching configuration:", error);
    return NextResponse.json(
      { error: "Internal server error while fetching configuration." },
      { status: 500 }
    );
  }
}
