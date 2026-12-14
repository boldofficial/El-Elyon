import { NextRequest, NextResponse } from 'next/server';
import { AccessDeniedError, logAudit, requireCareAccess, residentInScope } from '@/lib/db-helpers';
import { db } from '../../../../../db';
import { residentDocuments, residents, ispFiles, fireEvac } from '../../../../../db/schema';
import { auth, currentUser } from '@clerk/nextjs/server';
import { eq, desc, and, or, inArray, isNull, isNotNull, sql, SQL } from 'drizzle-orm';
import { searchCondition, offsetSlice } from '@/db/query-helpers';

// /api/uploads keys every object as `${fileType}/...`, and the resident
// documents form uploads with fileType 'resident-documents'. A row pointing
// anywhere else (an HR file, an incident attachment) was not produced by that
// flow, so it is refused rather than recorded against a resident.
const RESIDENT_DOCUMENTS_KEY_PREFIX = 'resident-documents/';

function isResidentDocumentKey(fileStorageId: unknown): boolean {
  return (
    typeof fileStorageId === 'string' &&
    fileStorageId.startsWith(RESIDENT_DOCUMENTS_KEY_PREFIX) &&
    fileStorageId.length > RESIDENT_DOCUMENTS_KEY_PREFIX.length &&
    !fileStorageId.split('/').includes('..')
  );
}

function accessDenied() {
  return NextResponse.json({ error: 'Access denied' }, { status: 403 });
}

// GET all documents or filtered by residentId
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userRole = await requireCareAccess(userId);

    const { searchParams } = new URL(req.url);
    const residentId = searchParams.get('residentId');
    const sourceFilter = searchParams.get('source'); // 'generic' | 'isp' | 'fire_evac'
    const search = searchParams.get('search')?.trim();
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : undefined;
    const limit = parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined;
    const parsedOffset = offsetParam ? parseInt(offsetParam, 10) : 0;
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;

    // A client-supplied residentId is an explicit request for one resident's
    // records, so an out-of-scope one is denied outright rather than being left
    // to the location filter below, which would return an indistinguishable
    // empty list. The filter still applies as defence in depth.
    if (residentId) {
        const allowed = await residentInScope({
            clerkUserId: userId,
            userRole,
            residentId,
            auditDetail: 'resident_documents_cross_location',
        });
        if (!allowed) {
            return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }
    }

    // 1. Generic Documents
    let docsQuery = db
      .select({
        id: residentDocuments.id,
        residentId: residentDocuments.residentId,
        residentName: residents.name,
        title: residentDocuments.title,
        type: residentDocuments.type,
        fileName: residentDocuments.fileName,
        fileSize: residentDocuments.fileSize,
        fileStorageId: residentDocuments.fileStorageId,
        uploadedAt: residentDocuments.uploadedAt,
        uploadedBy: residentDocuments.uploadedBy,
        description: residentDocuments.description,
        source: sql<'generic' | 'isp' | 'fire_evac'>`'generic'`,
        hasForm: sql<boolean>`false`,
      })
      .from(residentDocuments)
      .leftJoin(residents, eq(residentDocuments.residentId, residents.id));

    // 2. ISP Files
    let ispQuery = db
      .select({
        id: ispFiles.id,
        residentId: ispFiles.residentId,
        residentName: residents.name,
        title: ispFiles.versionLabel, // Map versionLabel to title
        type: sql<string>`'ISP'`,
        fileName: ispFiles.fileName,
        fileSize: ispFiles.fileSize,
        fileStorageId: ispFiles.fileStorageId,
        uploadedAt: ispFiles.uploadedAt,
        uploadedBy: ispFiles.uploadedBy,
        description: ispFiles.notes,
        source: sql<'generic' | 'isp' | 'fire_evac'>`'isp'`,
        // Plans filled in the app have no file; viewers open the form view.
        hasForm: sql<boolean>`${ispFiles.formData} is not null`,
      })
      .from(ispFiles)
      .leftJoin(residents, eq(ispFiles.residentId, residents.id));

    // 3. Fire Evac Plans
    let fireEvacQuery = db
        .select({
            id: fireEvac.id,
            residentId: fireEvac.residentId,
            residentName: residents.name,
            // Map version to title essentially
            title: sql<string>`case when ${fireEvac.formData} is not null then 'Evacuation Assessment (v' else 'Fire Evac Plan (v' end || ${fireEvac.version} || ')'`,
            type: sql<string>`'Fire Evac'`, 
            fileName: fireEvac.fileName,
            fileSize: fireEvac.fileSize,
            fileStorageId: fireEvac.fileStorageId,
            uploadedAt: fireEvac.createdAt, // createdAt matches uploadedAt concept
            uploadedBy: fireEvac.createdBy,
            description: fireEvac.notes,
            source: sql<'generic' | 'isp' | 'fire_evac'>`'fire_evac'`,
            hasForm: sql<boolean>`${fireEvac.formData} is not null`,
        })
        .from(fireEvac)
        .leftJoin(residents, eq(fireEvac.residentId, residents.id));

    // Apply Filters and Execute
    const docsConditions: SQL[] = [];
    const ispConditions: SQL[] = [];
    const fireEvacConditions: SQL[] = [];

    // Drafts of in-app forms are work in progress: never listed here. Uploaded
    // ISP drafts keep their existing behavior. Evac drafts are never shown.
    ispConditions.push(or(isNull(ispFiles.formData), isNotNull(ispFiles.finalizedAt))!);
    fireEvacConditions.push(eq(fireEvac.status, 'final'));

    // Staff read the plan in force, not the history (DECIDED 12/8): only the
    // active ISP, and only the latest final evacuation assessment per resident
    // -- "latest" by completedAt ?? createdAt, the same anchor the due dates
    // use (lib/fire-evac-status.ts). Admins and supervisors keep every version.
    const role = (userRole.role ?? '').toLowerCase();
    if (role !== 'admin' && role !== 'supervisor') {
        ispConditions.push(eq(ispFiles.status, 'active'));
        fireEvacConditions.push(sql`not exists (
            select 1 from ${fireEvac} as newer
            where newer.resident_id = ${fireEvac.residentId}
              and newer.status = 'final'
              and coalesce(newer.completed_at, newer.created_at)
                > coalesce(${fireEvac.completedAt}, ${fireEvac.createdAt})
        )`);
    }

    // Non-admins are scoped to their assigned locations regardless of whether
    // residentId is present -- otherwise a caller could pass another facility's
    // residentId and read that resident's documents/ISP/fire-evac files.
    if (userRole.role !== 'admin') {
        const userLocations = userRole.locations || [];
        const locationCondition = userLocations.length > 0
            ? inArray(residents.location, userLocations)
            : eq(residents.id, 'impossible');
        docsConditions.push(locationCondition);
        ispConditions.push(locationCondition);
        fireEvacConditions.push(locationCondition);
    }

    if (residentId) {
        docsConditions.push(eq(residentDocuments.residentId, residentId));
        ispConditions.push(eq(ispFiles.residentId, residentId));
        fireEvacConditions.push(eq(fireEvac.residentId, residentId));
    }

    const docsSearchClause = searchCondition(search, [
        residentDocuments.title,
        residentDocuments.description,
        residentDocuments.fileName,
    ]);
    if (docsSearchClause) docsConditions.push(docsSearchClause);

    const ispSearchClause = searchCondition(search, [
        ispFiles.versionLabel,
        ispFiles.notes,
        ispFiles.fileName,
    ]);
    if (ispSearchClause) ispConditions.push(ispSearchClause);

    const fireEvacSearchClause = searchCondition(search, [fireEvac.notes, fireEvac.fileName]);
    if (fireEvacSearchClause) fireEvacConditions.push(fireEvacSearchClause);

    if (docsConditions.length > 0) {
        // @ts-expect-error - drizzle's dynamic query builder chaining isn't typed for reassignment
        docsQuery = docsQuery.where(and(...docsConditions));
    }
    if (ispConditions.length > 0) {
        // @ts-expect-error - drizzle's dynamic query builder chaining isn't typed for reassignment
        ispQuery = ispQuery.where(and(...ispConditions));
    }
    if (fireEvacConditions.length > 0) {
        // @ts-expect-error - drizzle's dynamic query builder chaining isn't typed for reassignment
        fireEvacQuery = fireEvacQuery.where(and(...fireEvacConditions));
    }

    // Skip subqueries excluded by the source filter entirely rather than
    // fetching and discarding them, since limit/offset below assumes the
    // merged set only contains rows the caller actually asked for.
    const [docs, isps, fireEvacs] = await Promise.all([
        !sourceFilter || sourceFilter === 'generic' ? docsQuery : Promise.resolve([]),
        !sourceFilter || sourceFilter === 'isp' ? ispQuery : Promise.resolve([]),
        !sourceFilter || sourceFilter === 'fire_evac' ? fireEvacQuery : Promise.resolve([]),
    ]);

    // Combine and Sort
    const allDocs = [...docs, ...isps, ...fireEvacs].sort((a, b) => {
        const dateA = new Date(a.uploadedAt || 0).getTime();
        const dateB = new Date(b.uploadedAt || 0).getTime();
        return dateB - dateA; // Descending
    });

    const {items: pageDocs, hasMore} =
      limit !== undefined ? offsetSlice(allDocs, offset, limit) : {items: allDocs, hasMore: false};

    const response = NextResponse.json(pageDocs);
    response.headers.set('X-Has-More', String(hasMore));
    return response;
  } catch (error: any) {
    if (error instanceof AccessDeniedError) return accessDenied();
    console.error('Error fetching documents:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch documents' },
      { status: 500 }
    );
  }
}

// POST create new document
export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userRole = await requireCareAccess(user.id);

    const body = await req.json();
    const {
      residentId,
      title,
      type,
      fileStorageId,
      fileName,
      fileSize,
      contentType,
      description,
    } = body;

    // Validation
    if (!residentId || !title || !fileStorageId || !fileName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!isResidentDocumentKey(fileStorageId)) {
      return NextResponse.json({ error: 'Invalid file reference' }, { status: 400 });
    }

    const allowed = await residentInScope({
      clerkUserId: user.id,
      userRole,
      residentId,
      auditDetail: 'resident_documents_create_cross_location',
    });
    if (!allowed) return accessDenied();

    const userName = `${user.firstName} ${user.lastName}`;

    const [newDoc] = await db.insert(residentDocuments).values({
      residentId,
      title,
      type: type || 'other',
      fileStorageId,
      fileName,
      fileSize,
      contentType,
      description,
      uploadedBy: userName || user.emailAddresses[0].emailAddress,
    }).returning();

    return NextResponse.json(newDoc);
  } catch (error: any) {
    if (error instanceof AccessDeniedError) return accessDenied();
    console.error('Error creating document:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create document' },
      { status: 500 }
    );
  }
}

// DELETE document
//
// Any care role may delete a document for a resident in one of their assigned
// locations (the resident documents tab shows Delete to every care role). The
// document's resident is looked up server-side; the client only names the row.
export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userRole = await requireCareAccess(userId);

    const body = await req.json();
    const { documentId } = body;

    if (!documentId) {
      return NextResponse.json({ error: 'Document ID required' }, { status: 400 });
    }

    const doc = await db.query.residentDocuments.findFirst({
      where: eq(residentDocuments.id, documentId),
      columns: { residentId: true },
    });

    if (!doc) {
      // Same rule as residentInScope: a non-admin must not be able to tell an
      // id that does not exist from one in another location.
      if (userRole.role === 'admin') {
        return NextResponse.json({ error: 'Document not found' }, { status: 404 });
      }
      await logAudit({
        clerkUserId: userId,
        event: 'access_denied',
        details: `resident_documents_delete_missing_${documentId}`,
        deviceId: 'system',
        location: '',
      });
      return accessDenied();
    }

    const allowed = await residentInScope({
      clerkUserId: userId,
      userRole,
      residentId: doc.residentId,
      auditDetail: 'resident_documents_delete_cross_location',
    });
    if (!allowed) return accessDenied();

    await db.delete(residentDocuments).where(eq(residentDocuments.id, documentId));

    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error instanceof AccessDeniedError) return accessDenied();
    console.error('Error deleting document:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete document' },
      { status: 500 }
    );
  }
}
