export const ASSETS = ["SOL", "ETH", "BTC"] as const;

export type Asset = (typeof ASSETS)[number];

export function isAsset(value: string | null): value is Asset {
  return value === "SOL" || value === "ETH" || value === "BTC";
}

/** Solana mainnet USDC. Human amounts convert with these decimals before Jupiter. */
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;

export interface SolanaAsset {
  mint: string;
  decimals: number;
  label: string;
}

export const SOLANA_ASSETS: Record<Asset, SolanaAsset> = {
  SOL: {
    mint: "So11111111111111111111111111111111111111112",
    decimals: 9,
    label: "native SOL",
  },
  ETH: {
    mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
    decimals: 8,
    label: "Wormhole ETH",
  },
  BTC: {
    mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    decimals: 8,
    label: "Portal WBTC",
  },
};

export const COINGECKO_INDEX_IDS: Record<Asset, string[]> = {
  SOL: ["SOL", "SOLANA"],
  ETH: ["ETH", "ETHEREUM"],
  BTC: ["BTC", "BITCOIN"],
};

export const COINGECKO_COIN_IDS: Record<Asset, string> = {
  SOL: "solana",
  ETH: "ethereum",
  BTC: "bitcoin",
};
