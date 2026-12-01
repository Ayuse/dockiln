// Preloaded only by the integration test's API process.
import { presets } from "../templates.mjs";
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const path = String(url);
  if (path === "https://api.stripe.com/v1/prices/price_fixture")
    return Response.json({ livemode: false, active: true, recurring: null });
  if (path === "https://api.stripe.com/v1/checkout/sessions") {
    if (
      !String(options.headers.authorization).startsWith("Bearer sk_test_") ||
      options.body.get("mode") !== "payment"
    )
      return new Response(null, { status: 400 });
    return Response.json({
      url: "https://checkout.stripe.com/c/pay/fixture",
      livemode: false,
    });
  }
  if (path === "https://api.openai.com/v1/chat/completions")
    return Response.json({
      choices: [{ message: { content: JSON.stringify(presets[2]) } }],
    });
  if (path.includes("api.stripe.com") || path.includes("api.openai.com"))
    throw Error("Unexpected provider request in fixture");
  return original(url, options);
};
