import type { NextRequest } from 'next/server';
import { demoDialerScript, demoSparringScript, DEMO_SPARRING_IDS } from '@/demo/content';
import { demoJson, notInDemo } from '@/demo/server/http';

/**
 * GET /api/demo/script?kind=sparring&id=<personaId> | ?kind=dialer (demo only): one scripted call, loaded per call
 * so scripts never ship in the page bundle. audioBase is where its pre-recorded buyer lines live:
 * <audioBase>/<USA|UK|Australia>/<turnIndex>.mp3.
 */
export async function GET(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const kind = req.nextUrl.searchParams.get('kind');
  if (kind === 'dialer') return demoJson({ script: demoDialerScript(), audioBase: '/demo/audio/dialer' }, 200, { 'Cache-Control': 'private, max-age=300' });
  const id = req.nextUrl.searchParams.get('id') || '';
  const personaId = DEMO_SPARRING_IDS.includes(id) ? id : DEMO_SPARRING_IDS[0];
  return demoJson({ script: demoSparringScript(personaId), audioBase: `/demo/audio/sparring/${personaId}` }, 200, { 'Cache-Control': 'private, max-age=300' });
}
