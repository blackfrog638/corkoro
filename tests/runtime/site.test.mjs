import test from "node:test";
import assert from "node:assert/strict";
import {
  commentsOriginSchema,
  siteAddressSchema,
} from "../../dist/packages/content-contract/src/site.js";

test("site address separates origin and mount path without URL normalization surprises", () => {
  for (const origin of [
    "https://example.org",
    "http://localhost:4321",
    "https://example.github.io",
  ])
    for (const base of ["/", "/corkoro/", "/notes/blog.v1/"])
      assert.deepEqual(siteAddressSchema.parse({ origin, base }), {
        origin,
        base,
      });
  for (const origin of [
    "https://example.org/",
    "https://example.org/blog",
    "https://a:b@example.org",
    "https://example.org?x",
    "https://example.org#x",
    "file:///tmp",
    "//example.org",
    " https://example.org",
    "https://EXAMPLE.org",
  ])
    assert.equal(
      siteAddressSchema.safeParse({ origin, base: "/" }).success,
      false,
      origin,
    );
  for (const base of [
    "blog",
    "/blog",
    "//host/",
    "/a//b/",
    "/../",
    "/%2e%2e/",
    "/a\\b/",
    "/a?b/",
    "/a#b/",
    "/中文/",
    "/a b/",
  ])
    assert.equal(
      siteAddressSchema.safeParse({ origin: "https://example.org", base })
        .success,
      false,
      base,
    );
  assert.equal(
    siteAddressSchema.safeParse({
      origin: "https://example.org",
      base: "/",
      extra: true,
    }).success,
    false,
  );
});

test("local HTTP comments require a canonical numeric loopback origin", () => {
  assert.equal(
    commentsOriginSchema.parse("http://127.0.0.1:8787"),
    "http://127.0.0.1:8787",
  );
  for (const origin of [
    "http://blog.example",
    "http://127.0.0.1.example",
    "http://127.0.0.1:8787/path",
    "invalid",
  ]) {
    assert.equal(commentsOriginSchema.safeParse(origin).success, false, origin);
  }
});
