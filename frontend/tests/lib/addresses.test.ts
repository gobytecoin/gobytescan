import { describe, expect, it } from "vitest";
import { payoutAddress } from "@/lib/payout-address";
import { Route as addressesRoute } from "@/routes/addresses";
import { Route as transactionRoute } from "@/routes/transactions.$hash";
import { searchHint } from "@/themes/dash/lib/search-history";

describe("GoByte addresses", () => {
  it("keeps GoByte addresses in the URL of the address and transaction pages", () => {
    for (const address of [
      "GTBQgfqDvYtySrA1fbXUZGWstzvvjBqeHR",
      "n4rAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ]) {
      for (const route of [addressesRoute, transactionRoute]) {
        const schema = route.options.validateSearch as unknown as {
          parse: (search: object) => { address?: string };
        };
        expect(schema.parse({ address }).address).toBe(address);
        expect(
          schema.parse({ address: "XsAptUZUmtL8onHcuJSvGM8MyvR7QCpw9u" })
            .address,
        ).toBeUndefined();
      }
    }
  });

  // Outputs of mainnet block 1692000, addresses as reported by GoByte Core.
  it.each([
    [
      "6668a1db6b862d3b1da85900aaab2078d9dffba2",
      "GTBQgfqDvYtySrA1fbXUZGWstzvvjBqeHR",
    ],
    [
      "a4ce2014be5d18a3106814bff0eea6b8c987da10",
      "GYsLARdHz4jLZz8JC1wQgz7rBJ63QpbJGj",
    ],
  ])("encodes payout script %s", (hash, address) => {
    const script = `OP_DUP OP_HASH160 OP_PUSHBYTES_20 ${hash} OP_EQUALVERIFY OP_CHECKSIG`;
    expect(payoutAddress(script, "mainnet")).toBe(address);
    expect(payoutAddress(script, "testnet")?.[0]).toBe("n");
  });

  it("encodes script hashes", () => {
    const script = `OP_HASH160 OP_PUSHBYTES_20 ${"00".repeat(20)} OP_EQUAL`;
    expect(payoutAddress(script, "mainnet")?.[0]).toBe("5");
    expect(payoutAddress(script, "testnet")?.[0]).toBe("9");
  });

  it("accepts GoByte addresses in the search and refuses Dash ones", () => {
    const address = "GTBQgfqDvYtySrA1fbXUZGWstzvvjBqeHR";
    expect(searchHint(address, "mainnet")).toBeNull();
    expect(searchHint(address, "testnet")).toContain("mainnet address");
    expect(
      searchHint("XsAptUZUmtL8onHcuJSvGM8MyvR7QCpw9u", "mainnet"),
    ).toContain("GoByte address");
  });
});
