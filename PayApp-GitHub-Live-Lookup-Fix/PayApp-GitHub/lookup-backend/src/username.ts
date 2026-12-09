import { z } from "zod";

// PayPal.Me handles: 1-20 letters or digits. Accepts "@name" and pasted paypal.me links.
export const usernameSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?(paypal\.me\/|paypal\.com\/paypalme\/)/i, ""))
  .pipe(z.string().regex(/^[A-Za-z0-9]{1,20}$/, "Use 1–20 letters or digits only — no spaces or symbols."));
