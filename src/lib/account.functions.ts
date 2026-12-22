import { callServer } from "@/lib/server-call";

export const deleteMyAccount = () => callServer<{ ok: boolean }>("deleteMyAccount");
