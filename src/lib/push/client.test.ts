import { describe, expect, it } from "vitest";
import { urlBase64ToUint8Array } from "./client";

describe("urlBase64ToUint8Array", () => {
  it("decodes URL-safe base64 strings with missing padding", () => {
    // Standard base64 "++//" is URL-safe "--__" -> bytes [0xfb, 0xef, 0xff]
    const decoded = urlBase64ToUint8Array("--__");
    expect(Array.from(decoded)).toEqual([0xfb, 0xef, 0xff]);
    expect(decoded.buffer).toBeInstanceOf(ArrayBuffer);

    // "YQ" is "a" without "==" padding
    const decodedShort = urlBase64ToUint8Array("YQ");
    expect(Array.from(decodedShort)).toEqual([0x61]);
  });
});
