import { NextRequest, NextResponse } from 'next/server';
import { fail, json } from '@/lib/server/agreements/core';
import { cpFail, ownerProject, readCapped } from '@/lib/server/clientProjects/http';
import { setKickoffPack } from '@/lib/server/clientProjects/kickoff';
import { CP_LIMITS } from '@/lib/clientProjects/types';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/client-projects/:id/kickoff-pack   (owner only)
 * Body: the PDF itself, name in X-File-Name. Uploads or REPLACES the project's one kickoff pack (sent as an attachment
 * with the kickoff email). Kept on the "Kickoff pack sent" card, owner-only; never an AI planner document and never a
 * signed document, so it starts no plan draft.
 */
export async function POST(req: NextRequest, c: Ctx) {
  const { id } = await c.params;
  const o = await ownerProject(req, id, 'upload');
  if (o instanceof NextResponse) return o;
  try {
    const declared = Number(req.headers.get('content-length') || 0);
    if (declared > CP_LIMITS.fileBytes) return fail(413, `The file is larger than ${Math.floor(CP_LIMITS.fileBytes / 1024 / 1024)} MB.`);
    const bytes = await readCapped(req, CP_LIMITS.fileBytes);
    if (!bytes) return fail(413, `The file is larger than ${Math.floor(CP_LIMITS.fileBytes / 1024 / 1024)} MB.`);
    let name = 'Kickoff pack.pdf';
    try {
      name = decodeURIComponent(req.headers.get('x-file-name') || '') || name;
    } catch {
      /* keep the default name */
    }
    const file = await setKickoffPack(o.project, name, bytes, o.ctx);
    return json({ success: true, file });
  } catch (err) {
    return cpFail(err, 'kickoff pack upload');
  }
}
