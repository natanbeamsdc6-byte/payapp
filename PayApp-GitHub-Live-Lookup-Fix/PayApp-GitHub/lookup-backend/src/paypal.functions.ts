import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { usernameSchema } from "./username";
import { lookupPayPalMe } from "./paypal.server";

// How the front end talks to the back end: a POST server function that validates
// the handle, then runs the lookup. Anything invalid never reaches PayPal.
export const findPayPalUser = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ username: usernameSchema }).parse(d))
  .handler(async ({ data }) => lookupPayPalMe(data.username));
