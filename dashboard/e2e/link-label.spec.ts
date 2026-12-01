import { expect, test } from "@playwright/test";
import { linkLabel } from "../src/lib/link-label";

// A fix link is named for where it goes. The AWS console name is given only
// to the console itself or a region of it, never to a host that merely ends
// in the same letters.
test("a fix link is named for its host, and only the real AWS console is called that", () => {
  expect(linkLabel("https://console.aws.amazon.com/bedrock/home")).toBe("Open the AWS console");
  expect(linkLabel("https://us-east-1.console.aws.amazon.com/x")).toBe("Open the AWS console");
  expect(linkLabel("https://notconsole.aws.amazon.com/x")).toBe("Open notconsole.aws.amazon.com");
  expect(linkLabel("https://console.aws.amazon.com.example.test/x")).toBe("Open console.aws.amazon.com.example.test");
  expect(linkLabel("https://github.com/acme/shop")).toBe("Open on GitHub");
  expect(linkLabel("https://www.example.com/docs")).toBe("Open example.com");
  expect(linkLabel("not a url")).toBe("Open");
});
