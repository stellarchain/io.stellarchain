import { z } from "zod";

// The page's policy forbids evaluating strings (src/lib/security-headers.ts).
// Zod otherwise probes `new Function` on first use to decide whether it may
// compile parsers, and the browser reports that probe as a violation on every
// page. The server has no such policy and keeps compiled parsers.
if (typeof window !== "undefined") z.config({ jitless: true });
