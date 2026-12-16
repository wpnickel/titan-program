"use server";

import { revalidatePath } from "next/cache";
import { requireWarrantyAccess } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** The database raises plain-English errors; show those, and hide anything unexpected. */
function friendly(message: string) {
  return /^(You |That |This |Please |Enter )/.test(message) ? message : "Something went wrong. Please try again.";
}

/** Approve a warranty, take the approval back, or just save a note. */
export async function reviewWarranty(cardId: string, approved: boolean, note: string): Promise<{ error?: string; ok?: boolean }> {
  await requireWarrantyAccess();
  if (!/^[0-9a-f-]{36}$/i.test(cardId)) return { error: "That warranty is not available for review." };
  const { error } = await (await createClient()).rpc("warranty_review", { p_card: cardId, p_approved: approved, p_note: note.slice(0, 1000) });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/warranties");
  return { ok: true };
}
