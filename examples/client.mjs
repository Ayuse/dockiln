import { setTimeout as wait } from "node:timers/promises";
export async function generatePdf(
  input,
  {
    origin = process.env.DOCKILN_URL || "http://localhost:3000",
    key = process.env.DOCKILN_API_KEY,
  } = {},
) {
  const request = async (path, body) => {
    const response = await fetch(new URL(path, origin), {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok)
      throw Error(
        "DocKiln " + response.status + ": " + (await response.text()),
      );
    return response;
  };
  const job = await (await request("/v1/documents", input)).json();
  for (let i = 0; i < 30; i++) {
    const result = await (await request("/v1/documents/" + job.id)).json();
    if (result.status === "completed")
      return Buffer.from(await (await request(result.download)).arrayBuffer());
    if (result.status === "failed") throw Error(result.error);
    await wait(2000);
  }
  throw Error("Document still processing: " + job.id);
}
