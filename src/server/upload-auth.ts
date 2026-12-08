import { getStaff } from "@/server/session";

/**
 * Upload authorization: logged-in staff only. Public pages (/daftar) never upload photos;
 * the customer signature goes through a server action instead.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept as the single hook for future token-based uploads
export async function authorizeUpload(_req: Request): Promise<boolean> {
  return (await getStaff()) !== null;
}
