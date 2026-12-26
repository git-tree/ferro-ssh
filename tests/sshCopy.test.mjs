import assert from "node:assert/strict";
import { sshCommand, sshTarget } from "../src/lib/sshCopy.ts";

assert.equal(sshTarget({ username: "ops", host: "example.com" }), "ops@example.com");
assert.equal(sshTarget({ username: "ops", host: "2001:db8::1" }), "ops@[2001:db8::1]");
assert.equal(sshCommand({ username: "ops", host: "example.com", port: 22 }), "ssh ops@example.com");
assert.equal(
  sshCommand({ username: "ops", host: "example.com", port: 2222 }),
  "ssh -p 2222 ops@example.com",
);
