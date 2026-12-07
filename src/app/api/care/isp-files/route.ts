import { NextRequest, NextResponse } from 'next/server';
import { requireCareAccess, requireAdminAccess, requireAdminOrSupervisorAccess } from '@/lib/db-helpers';
import {internalServerError} from '@/lib/api-errors';
import {
  listISPFiles,
  createISPFile,
  activateISPFile,
  deleteISPFile,
  updateISPFile,
} from '@/db/mutations/isp';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { residentInScope } from '@/lib/db-helpers';
import { db } from '@/db/index';
import { ispFiles } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { formErrorResponse } from '@/lib/forms/errors';
import { signatureProgressFor } from '@/db/mutations/isp-forms';

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await requireCareAccess(userId);

    const { searchParams } = new URL(req.url);
    const residentId = searchParams.get('residentId');

    // Allow listing all files if residentId is not provided (handled by listISPFiles authorization)
    const ispFiles = await listISPFiles(userId, residentId || undefined);
    // In-app plans carry signature progress so the list shows new signatures and declines.
    const progress = await signatureProgressFor(ispFiles);
    return NextResponse.json(ispFiles.map((f) => (progress[f.id] ? { ...f, signatureProgress: progress[f.id] } : f)));
  } catch (error) {
    return internalServerError(error, 'ListISPFiles');
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await requireAdminOrSupervisorAccess(userId); // Only supervisors/admins can create/manage ISP files

    const {
      residentId,
      versionLabel,
      effectiveDate,
      fileStorageId,
      fileName,
      fileSize,
      contentType,
      preparedBy,
      notes,
    } = await req.json();

    if (
      !residentId ||
      !versionLabel ||
      !effectiveDate ||
      !fileStorageId ||
      !fileName ||
      !fileSize ||
      !contentType
    ) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const clerkUser = await (await clerkClient()).users.getUser(userId);
    const uploadedBy = clerkUser.firstName && clerkUser.lastName 
      ? `${clerkUser.firstName} ${clerkUser.lastName}` 
      : clerkUser.username || 'Unknown User';

    const newISPFile = await createISPFile({
      residentId,
      versionLabel,
      effectiveDate,
      fileStorageId,
      fileName,
      fileSize,
      contentType,
      preparedBy,
      notes,
      uploadedBy,
    });

    return NextResponse.json(newISPFile);
  } catch (error) {
    return internalServerError(error, 'CreateISPFile');
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userRole = await requireAdminOrSupervisorAccess(userId); // Only supervisors/admins can activate ISP files

    const { ispFileId, acknowledgeSignatureGaps } = await req.json();

    if (!ispFileId) {
      return NextResponse.json({ error: 'ISP File ID is required' }, { status: 400 });
    }

    // Supervisors may only activate plans for residents at their own houses.
    const target = await db.query.ispFiles.findFirst({
      where: eq(ispFiles.id, ispFileId),
      columns: { residentId: true },
    });
    if (
      !target ||
      !(await residentInScope({
        clerkUserId: userId,
        userRole,
        residentId: target.residentId,
        auditDetail: 'isp_file_activate_cross_location',
      }))
    ) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const clerkUser = await (await clerkClient()).users.getUser(userId);
    const activatedBy = clerkUser.firstName && clerkUser.lastName 
      ? `${clerkUser.firstName} ${clerkUser.lastName}` 
      : clerkUser.username || 'Unknown User';

    const activatedISP = await activateISPFile(ispFileId, activatedBy, {
      acknowledgeSignatureGaps: acknowledgeSignatureGaps === true,
      auditClerkUserId: userId,
    });
    return NextResponse.json(activatedISP);
  } catch (error) {
    // Maps "not finalized / signatures pending" (409) and access errors.
    return formErrorResponse(error, 'ActivateISPFile');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await requireAdminAccess(userId); // Only admins can delete ISP files

    const { ispFileId } = await req.json();

    if (!ispFileId) {
      return NextResponse.json({ error: 'ISP File ID is required' }, { status: 400 });
    }

    await deleteISPFile(ispFileId);
    return NextResponse.json({ message: 'ISP file deleted successfully' });
  } catch (error) {
    return internalServerError(error, 'DeleteISPFile');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    await requireAdminOrSupervisorAccess(userId); // Only supervisors/admins can edit ISP files

    const { ispFileId, versionLabel, effectiveDate, notes, preparedBy } = await req.json();

    if (!ispFileId) {
      return NextResponse.json({ error: 'ISP File ID is required' }, { status: 400 });
    }

    const updatedISP = await updateISPFile(ispFileId, {
      versionLabel,
      effectiveDate,
      notes,
      preparedBy,
    });
    return NextResponse.json(updatedISP);
  } catch (error) {
    return internalServerError(error, 'UpdateISPFile');
  }
}
