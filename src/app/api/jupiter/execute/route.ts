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
  const live = body && typeof body === "object" && "live" in body && body.live === true;
  const confirm = body && typeof body === "object" && "confirm" in body && body.confirm === "SEND";
  if (!live || !confirm) {
    return noStoreJson(
      { ok: false, error: "Live send is disarmed. Arm it on the desk and confirm SEND. A paper quote does not trade." },
      403,
    );
  }
  return noStoreJson(await executeJupiterOrder(signedTransaction, requestId));
}
