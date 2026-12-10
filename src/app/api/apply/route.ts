import { NextRequest, NextResponse } from 'next/server';

const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_CV_EXTENSIONS = ['.pdf', '.doc', '.docx'];
const ALLOWED_CV_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream', // some browsers send this for .doc/.docx
]);

const ELIGIBLE_REGIONS = new Set(['Pampanga', 'Metro Manila']);

// Common Pampanga and Metro Manila cities/municipalities for address sanity-checking
const ELIGIBLE_LOCATION_KEYWORDS = [
  'pampanga',
  'angeles',
  'san fernando',
  'mabalacat',
  'clark',
  'porac',
  'guagua',
  'lubao',
  'mexico',
  'apalit',
  'arayat',
  'bacolor',
  'candaba',
  'floridablanca',
  'macabebe',
  'magalang',
  'masantol',
  'minalin',
  'san luis',
  'san simon',
  'santa ana',
  'santa rita',
  'santo tomas',
  'sasmuan',
  'manila',
  'ncr',
  'metro manila',
  'makati',
  'bgc',
  'taguig',
  'quezon city',
  'qc',
  'pasig',
  'ortigas',
  'mandaluyong',
  'pasay',
  'paranaque',
  'parañaque',
  'alabang',
  'muntinlupa',
  'las pinas',
  'las piñas',
  'marikina',
  'san juan',
  'caloocan',
  'malabon',
  'navotas',
  'valenzuela',
  'pateros',
];

function hasEligibleLocation(region: string, address: string): boolean {
  if (!ELIGIBLE_REGIONS.has(region)) return false;
  const normalized = address.toLowerCase().trim();
  if (!normalized) return false;
  return ELIGIBLE_LOCATION_KEYWORDS.some((kw) => normalized.includes(kw));
}

function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const fullName = String(formData.get('fullName') || '').trim();
    const email = String(formData.get('email') || '').trim();
    const phone = String(formData.get('phone') || '').trim();
    const locationRegion = String(formData.get('locationRegion') || '').trim();
    const address = String(formData.get('address') || '').trim();
    const linkedinUrl = String(formData.get('linkedinUrl') || '').trim();
    const yearsExperience = String(formData.get('yearsExperience') || '').trim();
    const nightShiftReady = String(formData.get('nightShiftReady') || '').trim();
    const expectedRate = String(formData.get('expectedRate') || '').trim();
    const availability = String(formData.get('availability') || '').trim();
    const resumeLink = String(formData.get('resumeLink') || '').trim();
    const voiceIntroLink = String(formData.get('voiceIntroLink') || '').trim();
    const pitchNote = String(formData.get('pitchNote') || '').trim();
    const role = String(formData.get('role') || 'US Real Estate SDR (100% Remote)').trim();

    if (!fullName || !email || !phone || !locationRegion || !address || !linkedinUrl || !yearsExperience || !expectedRate || !availability) {
      return NextResponse.json(
        { success: false, error: 'Please complete all required fields before submitting.' },
        { status: 400 }
      );
    }

    // Server-side Pampanga / Metro Manila location gate
    if (!ELIGIBLE_REGIONS.has(locationRegion) || !hasEligibleLocation(locationRegion, address)) {
      return NextResponse.json(
        {
          success: false,
          code: 'LOCATION_INELIGIBLE',
          error:
            'Thank you so much for your interest! Right now, we are currently hiring for Metro Manila and Pampanga-based applicants only.',
        },
        { status: 422 }
      );
    }

    const cvEntry = formData.get('cvFile');
    let cvFilePayload: { name: string; mimeType: string; base64: string; sizeBytes: number } | null = null;

    if (cvEntry && typeof cvEntry !== 'string' && cvEntry.size > 0) {
      const ext = getFileExtension(cvEntry.name);
      if (!ALLOWED_CV_EXTENSIONS.includes(ext) || (cvEntry.type && !ALLOWED_CV_MIME_TYPES.has(cvEntry.type))) {
        return NextResponse.json(
          { success: false, error: 'Please upload your CV as a PDF, DOC, or DOCX file.' },
          { status: 400 }
        );
      }
      if (cvEntry.size > MAX_CV_BYTES) {
        return NextResponse.json(
          { success: false, error: 'CV file must be 5 MB or smaller.' },
          { status: 400 }
        );
      }

      const arrayBuffer = await cvEntry.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      cvFilePayload = {
        name: cvEntry.name,
        mimeType: cvEntry.type || (ext === '.pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        base64,
        sizeBytes: cvEntry.size,
      };
    }

    if (!cvFilePayload && !resumeLink) {
      return NextResponse.json(
        { success: false, error: 'Please upload your CV file (PDF/DOC/DOCX) or provide a Resume/CV link.' },
        { status: 400 }
      );
    }

    const payload = {
      submittedAt: new Date().toISOString(),
      source: 'careers.appointmentlyy.com',
      role,
      fullName,
      email,
      phone,
      locationRegion,
      address,
      linkedinUrl,
      yearsExperience,
      nightShiftReady: nightShiftReady || 'Yes',
      expectedRate,
      availability,
      resumeLink,
      voiceIntroLink,
      pitchNote,
      cvFile: cvFilePayload,
    };

    const webhookUrl = process.env.GOOGLE_SHEETS_CAREERS_WEBHOOK_URL?.trim();

    if (!webhookUrl) {
      console.warn('[careers/apply] GOOGLE_SHEETS_CAREERS_WEBHOOK_URL is not configured. Application received in dry-run mode:', {
        fullName,
        email,
        locationRegion,
        hasCvFile: Boolean(cvFilePayload),
      });
      return NextResponse.json({
        success: true,
        syncedToSheet: false,
        message: 'Application received! (Note: connect GOOGLE_SHEETS_CAREERS_WEBHOOK_URL to sync live rows to Google Sheets.)',
      });
    }

    const sheetRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    if (!sheetRes.ok) {
      const detail = await sheetRes.text().catch(() => '');
      console.error('[careers/apply] Google Sheets webhook failed:', sheetRes.status, detail.slice(0, 300));
      return NextResponse.json(
        { success: false, error: 'We hit a temporary snag saving your application. Please try again in a moment.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      syncedToSheet: true,
      message: 'Application received and synced! We move fast — expect to hear from us soon.',
    });
  } catch (err) {
    console.error('[careers/apply] Unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Something went wrong processing your application. Please try again.' },
      { status: 500 }
    );
  }
}
