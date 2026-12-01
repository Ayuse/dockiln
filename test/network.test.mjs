import assert from "node:assert/strict";
import { test } from "node:test";
import https from "node:https";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { publicRequest } from "../outbound.mjs";
test("public fetch pins DNS and revalidates redirect targets; callback never follows redirects", async (t) => {
  const hits = [];
  t.mock.method(https, "request", (url, options, respond) => {
    hits.push(url.hostname);
    options.lookup(url.hostname, { all: false }, (error, address) => {
      assert.ifError(error);
      assert.equal(address, "93.184.216.34");
    });
    const request = new EventEmitter();
    request.end = () => {
      const html = "<main>Public fixture</main>",
        response = Readable.from([Buffer.from(html)]);
      response.statusCode = url.hostname === "allowed.example" ? 200 : 302;
      response.headers = {
        "content-type": "text/html",
        location: "https://internal.example/",
      };
      respond(response);
    };
    return request;
  });
  const resolve = async (host) => [
    {
      address: host === "internal.example" ? "10.1.2.3" : "93.184.216.34",
      family: 4,
    },
  ];
  assert.match(
    (await publicRequest("https://allowed.example/", {}, resolve)).html,
    /Public fixture/,
  );
  await assert.rejects(
    publicRequest("https://redirect.example/", {}, resolve),
    /exclusively/,
  );
  assert.equal(
    (
      await publicRequest(
        "https://redirect.example/",
        { body: "event", httpsOnly: true },
        resolve,
      )
    ).status,
    302,
  );
  assert.deepEqual(hits, [
    "allowed.example",
    "redirect.example",
    "redirect.example",
  ]);
});
