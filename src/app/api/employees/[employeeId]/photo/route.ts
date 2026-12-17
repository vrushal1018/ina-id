import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  getBatchById,
  getEmployeeById,
  getEmployeesByBatch,
  updateBatchStatus,
  updateEmployee,
} from "@/lib/db";
import { convertEmfToPng } from "@/lib/emf";
import { convertImageToWhiteBgPng } from "@/lib/photo-bg";
import {
  deletePrivateFile,
  readPrivateFile,
  savePrivateFile,
} from "@/lib/storage";

export async function GET(
  _req: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(employeeId);
    if (!employee || !employee.photo_storage_key) {
      return NextResponse.json({ error: "Photo not found" }, { status: 404 });
    }

    let buf = await readPrivateFile(employee.photo_storage_key);
    const ext = path.extname(employee.photo_storage_key).toLowerCase();
    let contentType = "image/png";

    if (ext === ".emf") {
      const png = convertEmfToPng(buf);
      if (png) buf = png;
    } else {
      const png = convertImageToWhiteBgPng(buf, ext, { skipEnhance: ext === ".png" });
      if (png) {
        buf = png;
      } else if (ext === ".jpg" || ext === ".jpeg") {
        contentType = "image/jpeg";
      } else if (ext === ".webp") {
        contentType = "image/webp";
      }
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(employeeId);
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const body = await req.json();
    const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!match) {
      return NextResponse.json(
        { error: "Invalid image dataUrl payload." },
        { status: 400 }
      );
    }

    const ext = match[1].toLowerCase() === "jpeg" ? ".jpg" : `.${match[1].toLowerCase()}`;
    const imgBuf = Buffer.from(match[2], "base64");
    const safeEmpId = (employee.employee_id || employee.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
    const newPhotoKey = `batches/${employee.batch_id}/photos/${safeEmpId}_upscaled${ext}`;
    await savePrivateFile(newPhotoKey, imgBuf);

    if (employee.pdf_storage_key) {
      await deletePrivateFile(employee.pdf_storage_key);
    }

    const nextStatus =
      employee.generation_status === "completed"
        ? "valid"
        : employee.generation_status;

    await updateEmployee(employee.id, {
      photo_storage_key: newPhotoKey,
      pdf_storage_key: null,
      generation_status: nextStatus,
    });

    const batch = await getBatchById(employee.batch_id);
    if (batch && employee.generation_status === "completed") {
      const allEmps = await getEmployeesByBatch(employee.batch_id);
      const generatedCount = allEmps.filter(
        (e) => e.generation_status === "completed"
      ).length;
      await updateBatchStatus(employee.batch_id, {
        generated_records: generatedCount,
        status: generatedCount < batch.valid_records ? "ready" : batch.status,
      });
    }

    return NextResponse.json({ employee: await getEmployeeById(employee.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

const photoAdjustSchema = z.object({
  zoom: z.number().min(0.8).max(2.5),
  offsetX: z.number().min(-50).max(50),
  offsetY: z.number().min(-50).max(50),
  rotation: z.number().min(-25).max(25).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAuth();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(employeeId);
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = photoAdjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid photo adjustment values." },
        { status: 400 }
      );
    }

    if (employee.pdf_storage_key) {
      await deletePrivateFile(employee.pdf_storage_key);
    }

    const nextStatus =
      employee.generation_status === "completed"
        ? "valid"
        : employee.generation_status;

    await updateEmployee(employee.id, {
      photo_zoom: Number(parsed.data.zoom.toFixed(2)),
      photo_offset_x: Number(parsed.data.offsetX.toFixed(1)),
      photo_offset_y: Number(parsed.data.offsetY.toFixed(1)),
      photo_rotation: Number((parsed.data.rotation ?? 0).toFixed(1)),
      pdf_storage_key: null,
      generation_status: nextStatus,
    });

    // Keep batch generated count & status in sync if a completed PDF was invalidated
    const batch = await getBatchById(employee.batch_id);
    if (batch && employee.generation_status === "completed") {
      const allEmps = await getEmployeesByBatch(employee.batch_id);
      const generatedCount = allEmps.filter(
        (e) => e.generation_status === "completed"
      ).length;
      await updateBatchStatus(employee.batch_id, {
        generated_records: generatedCount,
        status: generatedCount < batch.valid_records ? "ready" : batch.status,
      });
    }

    const updated = await getEmployeeById(employee.id);
    return NextResponse.json({ employee: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
