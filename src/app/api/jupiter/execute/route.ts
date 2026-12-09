import { noStoreJson } from "@/lib/server/http";
import { executeJupiterOrder } from "@/lib/server/jupiter";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ ok: false, error: "Expected a JSON body" }, 400);
  }
  const signedTransaction =
    body && typeof body === "object" && "signedTransaction" in body && typeof body.signedTransaction === "string"
      ? body.signedTransaction
      : "";
  const requestId =
    body && typeof body === "object" && "requestId" in body && typeof body.requestId === "string" ? body.requestId : "";
  return noStoreJson(await executeJupiterOrder(signedTransaction, requestId));
}
