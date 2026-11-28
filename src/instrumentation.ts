/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Demo deployment (DEMO_MODE=1): before anything else, remove provider keys and refuse every outbound
    // connection; then seed the demo workspace. Nothing below that could call out (AI bridge, workers) runs.
    const { isDemoMode, demoBuildMismatch } = await import('./lib/demoDeployment');
    const mismatch = demoBuildMismatch();
    if (mismatch) console.error(`[demo] ${mismatch} Every request is refused (503) until this is fixed.`);
    if (isDemoMode()) {
      const { installDemoGuard } = await import('./lib/server/demoGuard');
      await installDemoGuard();
      try {
        const { ensureDemoSeed } = await import('./demo/server/seed');
        await ensureDemoSeed();
      } catch (err) {
        console.error('[demo] seeding failed', err);
      }
      return;
    }
    // Boot guard: say loudly when the demo-login flag is set (ignored in production unless allowed).
    const { demoLoginWarning } = await import('./lib/demoMode');
    const demoWarning = demoLoginWarning();
    if (demoWarning) console.warn(demoWarning);
    // One warn line for any API request over 2 s (route pattern and duration only). Never blocks start-up.
    try {
      const { installSlowRequestLog } = await import('./lib/server/slowRequestLog');
      installSlowRequestLog();
    } catch (err) {
      console.error('[instrumentation] slow-request log not installed', err);
    }
    const { installAnthropicBridge } = await import('./lib/server/anthropicBridge');
    installAnthropicBridge();
    // Webhook/CRM delivery worker (off with RUN_DELIVERY_WORKER=0). Never blocks or fails start-up.
    try {
      const { startDeliveryWorker } = await import('./lib/server/integrations/worker');
      startDeliveryWorker();
    } catch (err) {
      console.error('[instrumentation] delivery worker did not start', err);
    }
    // Support step 2: SLA updates, stuck AI triage and release-linked resolution replies (off with RUN_SUPPORT_WORKER=0).
    try {
      const { startSupportWorker } = await import('./lib/server/supportAutomation');
      startSupportWorker();
    } catch (err) {
      console.error('[instrumentation] support worker did not start', err);
    }
  }
}
