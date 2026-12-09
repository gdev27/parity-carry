"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { useState } from "react";

const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export default function RecordRead({ text }: { text: string }) {
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function record() {
    if (!publicKey || !sendTransaction) {
      setNote("Connect a wallet to record this read. The note does not trade.");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const instruction = new TransactionInstruction({
        keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(text, "utf8"),
      });
      const transaction = new Transaction().add(instruction);
      const signature = await sendTransaction(transaction, connection);
      setNote(`Recorded. This note does not trade. ${signature}`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The note was not recorded.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="watch-row">
      <button type="button" className="text-btn" onClick={() => void record()} disabled={busy}>
        {busy ? "Recording" : "Record this read"}
      </button>
      <p className="note">Optional. Signing stores this sentence on Solana. It does not trade.</p>
      {note ? <p className="note">{note}</p> : null}
    </div>
  );
}
