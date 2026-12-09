import { ATTACHMENTS_BUCKET, supabase } from "@/integrations/supabase/client";
import { ATTACHMENT_LIMIT_MESSAGE, friendlyMessage } from "./errors";
import { isMemoryError, LOW_MEMORY_ERROR_MESSAGE, prepareImageFile } from "./image-processing";
import type { Attachment } from "./types";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const ALLOWED_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;

export type PreparedAttachment = {
  blob: Blob;
  mimeType: string;
  originalFileName: string;
  originalFileSize: number;
  usedOriginal: boolean;
};

export function isImage(mime: string) {
  return (IMAGE_TYPES as readonly string[]).includes(mime);
}

export function validateFile(file: File): string | null {
  if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return `"${file.name}" isn't supported. Please choose a JPG, PNG, WebP or PDF file.`;
  }
  if (file.size > MAX_ORIGINAL_BYTES) {
    return `"${file.name}" is larger than 20 MB. Please choose a smaller file.`;
  }
  return null;
}

export async function prepareFile(
  file: File,
): Promise<
  { prepared: PreparedAttachment; error?: undefined } | { error: string; prepared?: undefined }
> {
  if (!isImage(file.type)) {
    return {
      prepared: {
        blob: file,
        mimeType: file.type,
        originalFileName: file.name,
        originalFileSize: file.size,
        usedOriginal: true,
      },
    };
  }

  const result = await prepareImageFile(file);
  if (result.error !== undefined || result.blob === undefined) {
    return {
      error: result.error ?? `We couldn't optimize "${file.name}". Please try another image.`,
    };
  }

  return {
    prepared: {
      blob: result.blob,
      mimeType: result.mimeType,
      originalFileName: file.name,
      originalFileSize: file.size,
      usedOriginal: result.usedOriginal,
    },
  };
}

export { ATTACHMENT_LIMIT_MESSAGE };

function friendlyUploadError(error: unknown) {
  if (isMemoryError(error)) return LOW_MEMORY_ERROR_MESSAGE;
  return friendlyMessage(error, "Something went wrong while saving this file. Please try again.");
}

/** Upload an already-prepared blob and register its metadata row via create_attachment(). */
export async function uploadPreparedAttachment(params: {
  userId: string;
  prescriptionId: string;
  prepared: PreparedAttachment;
}): Promise<{ error?: string }> {
  const { userId, prescriptionId, prepared } = params;
  const mimeType = EXT_BY_MIME[prepared.mimeType] ? prepared.mimeType : "image/jpeg";
  const ext = EXT_BY_MIME[mimeType];
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const storagePath = `${userId}/${prescriptionId}/${fileName}`;

  try {
    const { error: uploadError } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .upload(storagePath, prepared.blob, { contentType: mimeType, upsert: false });

    if (uploadError) {
      return { error: `Upload failed for "${prepared.originalFileName}". Please try again.` };
    }

    const { error: rpcError } = await supabase.rpc("create_attachment", {
      p_prescription_id: prescriptionId,
      p_storage_path: storagePath,
      p_original_file_name: prepared.originalFileName,
      p_file_name: fileName,
      p_mime_type: mimeType,
      p_file_size: prepared.blob.size,
      p_original_file_size: prepared.originalFileSize,
    });

    if (rpcError) {
      // Clean up the orphaned storage object.
      await supabase.storage.from(ATTACHMENTS_BUCKET).remove([storagePath]);
      return { error: friendlyUploadError(rpcError) };
    }

    return {};
  } catch (error) {
    return { error: friendlyUploadError(error) };
  }
}

/** Upload a validated file and register its metadata row via create_attachment(). */
export async function uploadAttachment(params: {
  userId: string;
  prescriptionId: string;
  file: File;
}): Promise<{ error?: string }> {
  const { userId, prescriptionId, file } = params;

  const invalid = validateFile(file);
  if (invalid) return { error: invalid };

  const result = await prepareFile(file);
  if (result.error !== undefined || result.prepared === undefined) {
    return { error: result.error ?? "We couldn't prepare this file. Please try again." };
  }

  return uploadPreparedAttachment({
    userId,
    prescriptionId,
    prepared: result.prepared,
  });
}

export async function listAttachments(prescriptionId: string): Promise<Attachment[]> {
  const { data, error } = await supabase
    .from("prescription_attachments")
    .select("*")
    .eq("prescription_id", prescriptionId)
    .order("display_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Attachment[];
}

export async function removeAttachment(attachment: Attachment) {
  const { error } = await supabase
    .from("prescription_attachments")
    .delete()
    .eq("id", attachment.id);
  if (error) throw error;
  await supabase.storage.from(ATTACHMENTS_BUCKET).remove([attachment.storage_path]);
}

export async function reorderAttachments(prescriptionId: string, orderedIds: string[]) {
  const { error } = await supabase.rpc("reorder_attachments", {
    p_prescription_id: prescriptionId,
    p_ordered_ids: orderedIds,
  });
  if (error) throw error;
}

export async function signedUrl(storagePath: string, expiresIn = 3600) {
  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(storagePath, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

export async function deletePrescriptionWithFiles(prescriptionId: string) {
  const attachments = await listAttachments(prescriptionId);
  const paths = attachments.map((a) => a.storage_path);
  const { error } = await supabase.from("prescriptions").delete().eq("id", prescriptionId);
  if (error) throw error;
  if (paths.length) await supabase.storage.from(ATTACHMENTS_BUCKET).remove(paths);
}
