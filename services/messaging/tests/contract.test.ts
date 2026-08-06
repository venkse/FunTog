import { test } from "node:test";
import { runMessagingContract } from "@funtog/test-harness";
import { createMessaging } from "../src/index";

test("messaging satisfies its contract", async () => {
  await runMessagingContract(createMessaging({ secret: "test-secret" }));
});
