import type { Handler } from "@netlify/functions";
import { validateCreatePayment } from "../../shared/payments.ts";
import { isStaff } from "./lib/auth.ts";
import { startCheckout } from "./lib/checkout.ts";
import { json, requestBody } from "./lib/http.ts";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed" });
  }
  // 2026-12-03 CEO 裁定：線上付款暫停（Stripe webhook 端點持續失敗，12-08 停止重試）。
  // 預設關閉；如需重開，在 Netlify 環境變數設 PAYMENTS_ENABLED=true 並重新部署。
  if (process.env.PAYMENTS_ENABLED !== "true") {
    return json(503, {
      error: "線上付款暫停中 / Online payment is suspended. Please contact us directly.",
    });
  }
  if (!isStaff(event)) {
    return json(401, { error: "Unauthorized" });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(requestBody(event) || "{}");
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const parsed = validateCreatePayment(raw);
  if (!parsed.ok) {
    return json(400, { error: parsed.error });
  }

  try {
    const { record, checkoutUrl, origin } = await startCheckout(event, parsed.value);
    return json(200, {
      id: record.id,
      checkoutUrl,
      siteUrl: `${origin}/pay/${record.id}`,
      currency: record.currency,
      amount: parsed.value.amount,
      purpose: parsed.value.purpose,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe error";
    return json(502, { error: message });
  }
};
